// Encodes the film on the visitor's own device with WebCodecs. Nothing is uploaded.
import {
  Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource,
  getFirstEncodableVideoCodec, getFirstEncodableAudioCodec,
} from '../vendor/mediabunny.min.mjs';

export const canExport = () => typeof VideoEncoder !== 'undefined';

export async function exportMp4({ film, globe, audio, fps, onProgress, signal }) {
  const { W, H, duration } = film;
  const bitrate = Math.round(W * H * fps * (fps > 30 ? 0.09 : 0.13));
  const vcodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width: W, height: H, bitrate });
  if (!vcodec) throw new Error('no-codec');

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: vcodec, bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });

  let sound = null, silent = !audio;
  if (audio) {
    const acodec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: audio.sampleRate, bitrate: 160000 });
    if (acodec) { sound = new AudioBufferSource({ codec: acodec, bitrate: 160000 }); output.addAudioTrack(sound); } else silent = true;
  }
  await output.start();
  const soundDone = sound ? sound.add(audio).then(() => sound.close()) : null;
  soundDone?.catch(() => {}); // surfaced by the await below

  const n = Math.round(duration * fps);
  let last = performance.now();
  for (let i = 0; i < n; i++) {
    if (signal?.aborted) { await output.cancel(); throw new DOMException('cancelled', 'AbortError'); }
    film.draw(ctx, globe, i / fps);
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
  onProgress?.(1, canvas);
  return { blob: new Blob([output.target.buffer], { type: 'video/mp4' }), vcodec, silent: silent && !!audio };
}
