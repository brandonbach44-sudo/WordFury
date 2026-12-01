// "Which country is this lat/lng in", from assets/mapgame/country-id-map.bin
// (MAP_GAME_PLAN.md 4.9). Pure functions so they can be unit tested; the
// loading from the app bundle lives in src/mapgame/globe/countryMap.ts.
//
// Format (little endian): "WFCM", uint16 width, uint16 height, then for each
// row from lat 90 down to lat -90: uint16 run count, then runs of
// (uint8 country id, uint16 length in pixels).

export interface CountryMap {
  width: number;
  height: number;
  /** Per row: run start x positions (ascending) and their ids. */
  rowStarts: Uint16Array[];
  rowIds: Uint8Array[];
}

export function decodeCountryMap(bytes: Uint8Array): CountryMap {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== 'WFCM') throw new Error('country map: bad header');
  const width = view.getUint16(4, true);
  const height = view.getUint16(6, true);
  let off = 8;
  const rowStarts: Uint16Array[] = [];
  const rowIds: Uint8Array[] = [];
  for (let y = 0; y < height; y++) {
    const runs = view.getUint16(off, true);
    off += 2;
    const starts = new Uint16Array(runs);
    const ids = new Uint8Array(runs);
    let x = 0;
    for (let r = 0; r < runs; r++) {
      ids[r] = bytes[off];
      const len = view.getUint16(off + 1, true);
      off += 3;
      starts[r] = x;
      x += len;
    }
    if (x !== width) throw new Error(`country map: row ${y} covers ${x} of ${width} pixels`);
    rowStarts.push(starts);
    rowIds.push(ids);
  }
  return { width, height, rowStarts, rowIds };
}

function pixelFor(map: CountryMap, lat: number, lng: number): { x: number; y: number } {
  const lngW = (((lng + 180) % 360) + 360) % 360;
  let x = Math.floor((lngW / 360) * map.width);
  if (x >= map.width) x = map.width - 1;
  let y = Math.floor(((90 - lat) / 180) * map.height);
  y = Math.max(0, Math.min(map.height - 1, y));
  return { x, y };
}

/** Country id of one pixel (x wraps around the date line). */
export function idAtPixel(map: CountryMap, x: number, y: number): number {
  if (y < 0 || y >= map.height) return 0;
  const xx = ((x % map.width) + map.width) % map.width;
  const starts = map.rowStarts[y];
  // Binary search for the last run starting at or before xx.
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= xx) lo = mid;
    else hi = mid - 1;
  }
  return map.rowIds[y][lo];
}

/** Country id at a lat/lng (0 = ocean). */
export function countryAt(map: CountryMap, lat: number, lng: number): number {
  const { x, y } = pixelFor(map, lat, lng);
  return idAtPixel(map, x, y);
}

/**
 * True when the point is in country `id`, or within `radiusPx` pixels of it.
 * Coastal cities and coastal taps can miss land by a few pixels at 4K.
 */
export function isNearCountry(map: CountryMap, lat: number, lng: number, id: number, radiusPx = 3): boolean {
  const { x, y } = pixelFor(map, lat, lng);
  for (let dy = -radiusPx; dy <= radiusPx; dy++) {
    for (let dx = -radiusPx; dx <= radiusPx; dx++) {
      if (dx * dx + dy * dy > radiusPx * radiusPx) continue;
      if (idAtPixel(map, x + dx, y + dy) === id) return true;
    }
  }
  return false;
}
