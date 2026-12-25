// Encodes the film on the visitor's own device with WebCodecs. Nothing is uploaded.
import {
  Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource,
  getFirstEncodableVideoCodec, getFirstEncodableAudioCodec, Input, BlobSource, MP4, EncodedPacketSink, EncodedAudioPacketSource, EncodedVideoPacketSource,
} from '../vendor/mediabunny.min.mjs';

export const canExport = () => typeof VideoEncoder !== 'undefined';

// iPhones before iOS 26 can encode video but not sound with WebCodecs. Their recorder can, at playing speed, while the video is made.
const REC = 'audio/mp4', LEAD = 0.25;
export const needsRecorder = () => typeof AudioEncoder === 'undefined' && typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(REC);

async function recordAudio(ac, buffer, signal) {
  if (ac.state !== 'running') await Promise.race([ac.resume(), new Promise((r) => setTimeout(r, 1500))]);
  if (ac.state !== 'running') throw new Error('audio blocked');
  const dest = ac.createMediaStreamDestination(), node = ac.createBufferSource(), rec = new MediaRecorder(dest.stream, { mimeType: REC, audioBitsPerSecond: 160000 }), parts = [];
  node.buffer = buffer; node.connect(dest);
  const stop = () => { if (rec.state !== 'inactive') rec.stop(); };
  try {
    return await new Promise((ok, no) => {
      const guard = setTimeout(() => no(new Error('recorder stalled')), (buffer.duration + 10) * 1000);
      rec.ondataavailable = (e) => parts.push(e.data);
      rec.onerror = () => { clearTimeout(guard); no(new Error('recorder failed')); };
      rec.onstop = () => { clearTimeout(guard); ok(new Blob(parts, { type: REC })); };
      rec.onstart = () => node.start(ac.currentTime + LEAD);
      node.onended = () => setTimeout(stop, 150);
      signal?.addEventListener('abort', stop);
      rec.start();
    });
  } finally { try { node.stop(); } catch { /* never started */ } node.disconnect(); }
}

export async function exportMp4({ film, globe, audio, fps, onProgress, signal, recorder, maxBytes }) {
  const { W, H, duration } = film;
  let bitrate = Math.round(W * H * fps * (fps > 30 ? 0.09 : 0.13));
  if (maxBytes) bitrate = Math.min(bitrate, Math.round((maxBytes * 8) / duration - 170000)); // a long film still has to fit in the share menu
  const vcodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width: W, height: H, bitrate });
  if (!vcodec) throw new Error('no-codec');

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: vcodec, bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });

  let sound = null, silent = !audio, taped = null;
  if (audio) {
    const acodec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: audio.sampleRate, bitrate: 160000 });
    if (acodec) { sound = new AudioBufferSource({ codec: acodec, bitrate: 160000 }); output.addAudioTrack(sound); } else if (recorder) { taped = recordAudio(recorder, audio, signal).catch((e) => { console.warn('no sound', e); return null; }); }
    else silent = true;
  }
  await output.start();
  const soundDone = sound ? sound.add(audio).then(() => sound.close()) : null;
  soundDone?.catch(() => {}); // surfaced by the await below

  const n = Math.round(duration * fps);
  let last = performance.now();
  for (let i = 0; i < n; i++) {
    if (signal?.aborted) { await output.cancel(); throw new DOMException('cancelled', 'AbortError'); }
    film.draw(ctx, globe, i / fps);
    while (globe.lost) { await globe.recover(); film.draw(ctx, globe, i / fps); } // never let a black frame into the video
    await video.add(i / fps, 1 / fps); // resolves when the encoder is ready for more
    if (performance.now() - last > 60) {
      onProgress?.((i + 1) / n, canvas);
      await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); // not throttled in background tabs
      last = performance.now();
    }
  }
  video.close();
  await soundDone;
  await output.finalize();
  let blob = new Blob([output.target.buffer], { type: 'video/mp4' });
  if (taped) {
    onProgress?.(1, canvas, true);
    const tape = await taped;
    if (signal?.aborted) throw new DOMException('cancelled', 'AbortError');
    const joined = tape && await join(blob, tape, fps).catch((e) => { console.warn('no sound', e); return null; });
    if (joined) blob = joined; else silent = true;
  }
  onProgress?.(1, canvas);
  return { blob, vcodec, silent: silent && !!audio };
}

/** Puts the recorded sound under the finished video, without encoding either of them again. */
async function join(video, tape, fps) {
  const open = (b) => new Input({ source: new BlobSource(b), formats: [MP4] });
  const v = await open(video).getPrimaryVideoTrack(), a = await open(tape).getPrimaryAudioTrack();
  if (!v || !a) return null;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const vs = new EncodedVideoPacketSource(v.codec), as = new EncodedAudioPacketSource(a.codec);
  output.addVideoTrack(vs, { frameRate: fps }); output.addAudioTrack(as);
  await output.start();
  const copy = async (track, to, shift) => {
    const meta = { decoderConfig: await track.getDecoderConfig() };
    for await (const p of new EncodedPacketSink(track).packets()) { const t = p.timestamp - shift; if (t >= 0) await to.add(shift ? p.clone({ timestamp: t }) : p, meta); }
    to.close();
  };
  await Promise.all([copy(v, vs, 0), copy(a, as, (await a.getFirstTimestamp()) + LEAD)]);
  await output.finalize();
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}
