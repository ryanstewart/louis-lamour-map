// The surroundings of each place, from data/gnis/evidence.json: what else is named in the same chunk, chapter and book.
import { norm } from "./gnis.mjs";

export function readContext({ places, mentions }) {
  const placeOf = new Map(places.map((p) => [p.place_key, p]));
  const usable = (p) => p.lat != null && !p.whole && !p.approx && !p.country;
  const group = (at) => Map.groupBy(mentions, at);
  const byChunk = group((m) => m[2]), byChapter = group((m) => `${m[1]}|${m[3]}`), byBook = group((m) => m[1]), byPlace = group((m) => m[0]);
  const COMMON = /^(north|south|east|west|big|little|old|new|fort|san|santa|los|las|el|la|mount|saint|red|black|white|blue|green|rio)$/;
  const first = (n) => { const w = norm(n).split(" "); return COMMON.test(w[0]) ? w.slice(0, 2).join(" ") : w[0]; };
  const count = (rows, skip, name) => {
    const out = new Map();
    for (const m of rows ?? []) {
      const p = placeOf.get(m[0]);
      // Guadalupe Mountains says little about where Guadalupe Pass is: if one was matched wrongly, so would the other be.
      if (m[0] !== skip && norm(p.name) !== name && first(p.name) !== first(name)) out.set(m[0], (out.get(m[0]) ?? 0) + (m[5] === "passing" ? 0.4 : m[5] === "backstory" ? 0.6 : 1));
    }
    return out;
  };
  const towns = Map.groupBy(places.filter(usable), (p) => norm(p.name));
  const townAt = (name, states) => { const p = towns.get(norm(name))?.find((p) => states.includes(p.states[0])); return p && [p.lng, p.lat]; };
  /** `rows`: the mentions to look around, normally the place's own. */
  return { byPlace, byBook, placeOf, around(key, rows = byPlace.get(key)) {
    const self = norm(placeOf.get(key).name), weights = new Map(), hints = new Map(), near = new Set();
    const layers = [[new Set(rows.map((m) => m[2])), byChunk, 1], [new Set(rows.map((m) => `${m[1]}|${m[3]}`)), byChapter, 0.35], [new Set(rows.map((m) => m[1])), byBook, 0.25]];
    for (const [groups, index, share] of layers) {
      const total = new Map();
      for (const g of groups) for (const [k, n] of count(index.get(g), key, self)) total.set(k, (total.get(k) ?? 0) + n);
      const pts = [...total].filter(([k]) => usable(placeOf.get(k))), sum = pts.reduce((s, [, n]) => s + n, 0);
      for (const [k, n] of pts) {
        weights.set(k, (weights.get(k) ?? 0) + (share * n) / sum);
        if (index === byChunk) near.add(k);
      }
      const st = [...total].flatMap(([k, n]) => { const p = placeOf.get(k); return p.states.length === 1 ? [[p.states[0], n]] : p.country ? [["abroad", n]] : []; });
      const all = st.reduce((s, [, n]) => s + n, 0);
      for (const [s, n] of st) hints.set(s, (hints.get(s) ?? 0) + (share * n) / all / 1.6);
    }
    // "Little Chicago, Leadville, Colorado, USA" is in Leadville.
    const own = placeOf.get(key), parts = own.canonical.split(",").map((s) => s.trim());
    const inside = parts.slice(1).filter((s) => !/^(USA|United States)$|unknown|fictional|uncertain|unspecified|\//i.test(s) && !own.states.includes(s) && s.length > 2);
    const parent = !own.states.length || !inside.length ? undefined : townAt(inside[0], own.states) ?? null;
    return { hints, parent, anchors: [...weights].map(([k, weight]) => ({ key: k, at: [placeOf.get(k).lng, placeOf.get(k).lat], weight, near: near.has(k) })) };
  } };
}
