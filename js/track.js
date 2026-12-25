// Anonymous counting for the owner's page. Sends only which step happened and a random number
// that stands for this browser: never names, photos, places or routes.
const KEY = 'pothchitro-id', sent = new Set();

function visitor() {
  try {
    let id = localStorage.getItem(KEY);
    if (!/^[0-9a-f]{16}$/.test(id ?? '')) {
      id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(KEY, id);
    }
    return localStorage.getItem('pothchitro-skip') ? null : id; // the owner can leave a device out
  } catch { return null; }
}

/** once: count a step at most once per page load. */
export function track(type, once = false) {
  if ((once && sent.has(type)) || new URLSearchParams(location.search).has('preview')) return;
  sent.add(type);
  const id = visitor();
  if (id) try { navigator.sendBeacon('/api/hit', JSON.stringify({ type, id })); } catch { /* counting must never get in the way */ }
}
