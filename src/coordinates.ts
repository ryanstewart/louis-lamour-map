// Reads latitude and longitude from however people paste them, and turns them into decimal degrees.

export interface LatLng { lat: number; lng: number }

const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";
/** Links from Google Maps, OpenStreetMap, Apple Maps and this map. A dropped pin beats the map's center. */
const LINKS = [
  new RegExp(`!3d${NUM}!4d${NUM}`),
  new RegExp(`[?&](?:q|query|ll|sll|center|destination|daddr)=(?:loc:)?${NUM},\\s*${NUM}`),
  new RegExp(`[?&]mlat=${NUM}&mlon=${NUM}`),
  new RegExp(`/(?:search|place)/${NUM},\\s*${NUM}`),
  new RegExp(`@${NUM},${NUM}`),
  new RegExp(`#map=[\\d.]+/${NUM}/${NUM}`),
];

const inRange = (lat: number, lng: number) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** One side, such as `35 41 13` or `-105.938`, as decimal degrees. */
function toDegrees(text: string): number | undefined {
  // Commas between numbers here would mean decimal commas or a stray list, so don't guess.
  const match = text.trim().match(/^([-+]?)\s*(\d+(?:\.\d+)?)(?:\s*[°\s]\s*(\d+(?:\.\d+)?)(?:\s*['\s]\s*(\d+(?:\.\d+)?))?)?\s*[°'"]*\s*$/);
  if (!match) return undefined;
  const [, sign, d, m, s] = match;
  if ((m && d.includes(".")) || (s && m.includes("."))) return undefined; // only the last part can have decimals
  if (+(m ?? 0) >= 60 || +(s ?? 0) >= 60) return undefined;
  const value = +d + +(m ?? 0) / 60 + +(s ?? 0) / 3600;
  return sign === "-" ? -value : value;
}

/**
 * Returns the point, "invalid" if the text is clearly meant as coordinates but can't be right, or
 * undefined if it isn't coordinates at all (so it should be searched as a name).
 */
export function parseCoordinates(input: string): LatLng | "invalid" | undefined {
  let text = input.trim();
  if (/^(https?|geo):/i.test(text)) {
    try { text = decodeURIComponent(text.replace(/\+/g, " ")); } catch { /* use it as it is */ }
    const geo = text.match(new RegExp(`^geo:${NUM},${NUM}`, "i"));
    const match = geo ?? LINKS.map((l) => text.match(l)).find(Boolean);
    if (!match) return "invalid";
    const lat = +match[1], lng = +match[2];
    return inRange(lat, lng) ? { lat, lng } : "invalid";
  }

  text = text.toUpperCase()
    .replace(/[\u2212\u2012-\u2015]/g, "-").replace(/[º˚]/g, "°")
    .replace(/''|[″“”‟]/g, '"').replace(/[′‘’ʹ`´]/g, "'")
    .replace(/\b(LATITUDE|LONGITUDE|LAT|LONG|LNG|LON)\b/g, " ")
    .replace(/\bNORTH\b/g, "N").replace(/\bSOUTH\b/g, "S").replace(/\bEAST\b/g, "E").replace(/\bWEST\b/g, "W")
    .replace(/(\d)\s*(DEGREES?|DEG)\b/g, "$1°").replace(/(\d)\s*(MINUTES?|MIN)\b/g, "$1'").replace(/(\d)\s*(SECONDS?|SEC)\b/g, '$1"')
    .replace(/[()[\]{}:=]/g, " ").replace(/\s+/g, " ").trim();
  if (!/^[-+\d.\s,;/°'"NSEW]+$/.test(text) || (text.match(/\d+(\.\d+)?/g) ?? []).length < 2) return undefined;

  const letters = text.match(/[NSEW]/g) ?? [];
  let sides: string[], signs = [1, 1], swapped = false;
  if (letters.length) {
    if (letters.length !== 2 || /[NS]/.test(letters[0]) === /[NS]/.test(letters[1])) return "invalid";
    text = text.replace(/(\d)-(?=\d)/g, "$1 "); // 35-41-13N
    const parts = text.split(/[NSEW]/);
    sides = /^[NSEW]/.test(text) ? [parts[1], parts[2]] : [parts[0], parts[1]];
    if ((/^[NSEW]/.test(text) ? parts[0] : parts[2]).trim()) return "invalid";
    sides = sides.map((s) => s.replace(/^[\s,;/]+|[\s,;/]+$/g, ""));
    signs = letters.map((l) => (/[SW]/.test(l) ? -1 : 1));
    swapped = /[EW]/.test(letters[0]);
  } else {
    const separated = text.split(/\s*[,;/]\s*/).filter(Boolean);
    if (separated.length === 2) sides = separated;
    else if (separated.length === 1) {
      const parts = text.match(/[-+]?\s?\d+(?:\.\d+)?[°'"]*/g)!;
      if (parts.length % 2 || parts.length > 6) return "invalid";
      sides = [parts.slice(0, parts.length / 2).join(" "), parts.slice(parts.length / 2).join(" ")];
    } else return "invalid";
  }
  const values = sides.map(toDegrees);
  if (values[0] === undefined || values[1] === undefined) return "invalid";
  // With a letter, the letter decides: "-105.9 W" is still west.
  let [first, second] = letters.length ? [Math.abs(values[0]) * signs[0], Math.abs(values[1]) * signs[1]] : (values as number[]);
  if (swapped || (!letters.length && Math.abs(first) > 90 && Math.abs(second) <= 90)) [first, second] = [second, first];
  return inRange(first, second) ? { lat: first, lng: second } : "invalid";
}

/** A US location typed without its minus sign lands in Asia. If that looks likely, the western one. */
export function westernTwin(input: string, { lat, lng }: LatLng): LatLng | undefined {
  const saysWhich = /[+]|\d\s*["'°]*\s*E\b|\bE(ast)?\b/i.test(input) || /^(https?|geo):/i.test(input.trim());
  return !saysWhich && lat > 18 && lat < 72 && lng > 66 && lng < 180 ? { lat, lng: -lng } : undefined;
}

export const formatLatLng = ({ lat, lng }: LatLng) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
