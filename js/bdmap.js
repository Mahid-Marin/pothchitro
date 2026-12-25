// Flat map of Bangladesh in a 600 x 850 box, shared by the picking map and the admin page.
import { DISTRICTS } from './geo.js';

const mercY = (la) => (Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)) * 180) / Math.PI;
const SC = 122, MX = 87.92, MY = mercY(26.72);
export const px = (lon, lat) => [(lon - MX) * SC, (MY - mercY(lat)) * SC];
export const unpx = (x, y) => [x / SC + MX, (Math.atan(Math.exp(((MY - y / SC) * Math.PI) / 180)) * 360) / Math.PI - 90];
export const outline = (d) => d.p.map((r) => 'M' + r.map(([x, y]) => px(x, y).map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z').join('');

/** The district at a point, or null outside the country. */
export function inside(lon, lat) {
  for (const d of DISTRICTS) for (const r of d.p) {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > lat !== r[j][1] > lat && lon < ((r[j][0] - r[i][0]) * (lat - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    if (c) return d;
  }
  return null;
}
