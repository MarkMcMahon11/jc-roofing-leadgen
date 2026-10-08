// Approximate town centres in Dumfries & Galloway, for "how far is the supplier" (straight-line miles).
const TOWNS: Record<string, [number, number]> = {
  Dumfries: [55.0709, -3.6051], Annan: [54.9884, -3.2615], Lockerbie: [55.1206, -3.3545], Moffat: [55.3333, -3.4417],
  "Castle Douglas": [54.9407, -3.9283], Dalbeattie: [54.9312, -3.8205], Kirkcudbright: [54.8376, -4.0479], Stranraer: [54.9035, -5.0247],
  "Newton Stewart": [54.9575, -4.4831], Thornhill: [55.2405, -3.7704], Sanquhar: [55.3667, -3.9244], Langholm: [55.1514, -2.9998],
  Gretna: [55.0013, -3.0634], Wigtown: [54.8693, -4.4434], "New Galloway": [55.0747, -4.1426], "Gatehouse of Fleet": [54.8831, -4.1823],
  "New Abbey": [54.9805, -3.6205], Glencaple: [55.0098, -3.5786], Penpont: [55.2341, -3.8144],
};

export function milesBetween(a: string, b: string): number | null {
  const p = TOWNS[a], q = TOWNS[b];
  if (!p || !q) return null;
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (q[0] - p[0]) * rad, dLng = (q[1] - p[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p[0] * rad) * Math.cos(q[0] * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
export const milesLabel = (m: number | null) => (m === null ? "" : m <= 1 ? "same town" : `${m} mi`);

/** All towns we have coordinates for (D&G). */
export const TOWN_NAMES = Object.keys(TOWNS);

/** Latitude/longitude of a D&G town (case and spacing forgiving), or null if we don't know it. */
export function townCoords(town: string): [number, number] | null {
  const t = String(town ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!t) return null;
  const hit = TOWN_NAMES.find((n) => n.toLowerCase() === t) ?? TOWN_NAMES.find((n) => t.includes(n.toLowerCase()));
  return hit ? TOWNS[hit] : null;
}
