// Matching book places to USGS place names (GNIS). No files are written here: see match-gnis.mjs.
//
// Each candidate is judged on its name, its kind of feature, the state the book gives (if any), and how close
// it is to the other places named in the same chunk, chapter and book.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { createRequire } from "node:module";
import { geoContains } from "d3-geo";
import { feature } from "topojson-client";

export const norm = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\(historical\)/g, "")
  .replace(/['’‘`]/g, "").replace(/[^a-z0-9]+/g, " ").replace(/^the /, "").replace(/\bmt\b/g, "mount").replace(/\bft\b/g, "fort").replace(/\b(st|saint)\b/g, "saint").trim();

const RAD = Math.PI / 180;
export const km = (a, b) => {
  const x = (b[0] - a[0]) * RAD * Math.cos(((a[1] + b[1]) / 2) * RAD), y = (b[1] - a[1]) * RAD;
  return 6371 * Math.hypot(x, y);
};

// ---- What kind of feature a place should be ----
// The last word of a name says more than the extraction's place_type does.
const WATERCOURSE = ["Stream", "Arroyo", "Canal", "Gut", "Channel"], LOW = ["Valley", "Basin", "Arroyo", "Gap", "Flat"];
const UP = ["Summit", "Range", "Ridge", "Cliff", "Pillar", "Bench", "Slope", "Cape", "Lava", "Crater", "Arch"];
const SETTLED = ["Populated Place"], SITE = ["Locale", "Populated Place", "Military", "Park", "Area", "Mine"];
const WORDS = [
  [/ (river|creek|fork|branch|run|brook|bayou|prong)$/, WATERCOURSE], [/ (wash|arroyo|draw|slough|gulch|gully|ravine|coulee)$/, [...WATERCOURSE, ...LOW]],
  [/ (canyon|valley|hollow|gorge|basin|hole|park|bottoms?|sink|cove|glen|dell)$/, [...LOW, "Bend", "Bay", "Plain", "Area"]],
  [/ (pass|gap|notch|saddle|divide)$/, ["Gap", "Ridge"]], [/ springs?$/, ["Spring"]], [/ (well|wells|tanks?|tinajas?)$/, ["Spring", "Well", "Reservoir", "Lake"]],
  [/ (lake|lakes|pond|tarn|lagoon|reservoir)$/, ["Lake", "Reservoir", "Bay"]], [/ falls$/, ["Falls"]],
  [/ (mountains?|mount|peaks?|buttes?|mesas?|hills?|range|ridge|rim|rock|rocks|cliffs?|knob|dome|point|needles?|bluffs?|tower|spires?|cone|rincon|cuesta|bench)$/, UP],
  [/^(mount|cerro|sierra|picacho) /, UP], [/ (flats?|plains?|desert|prairie|meadows?|playa)$/, ["Flat", "Plain", "Basin", "Area", "Lake"]],
  [/ (ranch|station|camp|post|store|ferry|crossing|ford|landing)$/, [...SITE, "Crossing"]], [/ (mine|mines|diggings)$/, ["Mine", "Locale"]],
  [/ (trail|road|cutoff)$/, ["Trail"]], [/^fort /, ["Military", "Locale", "Park", "Populated Place", "Area", "Building"]], [/ (island|islands)$/, ["Island"]], [/ county$/, ["Civil"]],
];
const TYPES = {
  river: WATERCOURSE, mountain: UP, pass_or_canyon: ["Gap", "Valley"], town: SETTLED, city: SETTLED, water: ["Lake", "Spring", "Reservoir", "Bay", "Falls", "Swamp", "Stream"],
  fort: ["Military", "Locale", "Park", "Populated Place", "Area", "Building"], ranch_or_site: SITE, region: ["Range", "Valley", "Basin", "Flat", "Plain", "Area", "Ridge"],
  trail_or_road: ["Trail"], other: [...SETTLED, ...UP, ...LOW, "Stream", "Spring", "Lake", "Locale"], state_or_country: [],
};
/** "good", "weak" (right words, less likely kind) or null. */
export function fit(name, placeType, cls) {
  const word = WORDS.find(([re]) => re.test(name))?.[1], type = TYPES[placeType] ?? [];
  // A town named Blue Hill isn't the hill, so a town needs a settlement. An old mine or station will do for a weak match.
  if (placeType === "town" || placeType === "city") return SETTLED.includes(cls) ? "good" : word?.includes(cls) || cls === "Locale" || cls === "Mine" ? "weak" : null;
  if (word?.includes(cls)) return "good";
  if (word) return type.includes(cls) && placeType !== "other" ? "weak" : cls === "Populated Place" || cls === "Locale" ? "weak" : null;
  if (placeType === "other") return type.includes(cls) ? "weak" : null;
  return type.includes(cls) ? "good" : [...SITE, "Valley", "Summit", "Stream", "Spring"].includes(cls) ? "weak" : null;
}

// ---- Names to look up ----
// 0 as written, 1 with the kind of feature added, 2 a small change. An official name found through a listed variant also counts as 1.
const ADD = { river: ["river", "creek"], mountain: ["mountain", "mountains", "peak", "mesa", "butte"], pass_or_canyon: ["canyon", "pass"], water: ["lake", "spring", "springs"] };
const unpossessive = (n) => n.replace(/(\w{3,})s (?=\w)/g, "$1 ");
export function lookups(place) {
  const base = norm(place.name), out = new Map();
  const add = (n, step) => { if (n.length >= 3 && !(out.get(n) <= step)) out.set(n, step); };
  add(base, 0);
  if (!WORDS.some(([re]) => re.test(base))) for (const w of ADD[place.place_type] ?? []) add(`${base} ${w}`, 1);
  if (unpossessive(base) !== base) add(unpossessive(base), 1);
  const first = base.match(/^(\w{4,}[^s]) (creek|canyon|pass|spring|springs|peak|ranch|ferry|well|wells|gulch|draw|mesa|hole)$/);
  if (first) add(`${first[1]}s ${first[2]}`, 1);
  const less = base.replace(/ (region|country|area|territory|district|settlement|town|village|range)$/, "");
  if (less !== base && less.length > 4) { add(less, 2); add(`${less} river`, 2); }
  for (const [a, b] of [["mountain", "mountains"], ["spring", "springs"], ["hill", "hills"], ["river", "creek"], ["mountain", "peak"], ["wells", "well"], ["butte", "buttes"], ["draw", "canyon"], ["gulch", "canyon"]]) {
    for (const [from, to] of [[a, b], [b, a]]) if (base.endsWith(` ${from}`)) add(base.slice(0, -from.length) + to, 2);
  }
  return out;
}

// ---- Reading GNIS ----
async function rows(zip, file, each) {
  const unzip = spawn("unzip", ["-p", zip, file], { stdio: ["ignore", "pipe", "inherit"] });
  const done = new Promise((ok, no) => unzip.on("close", (code) => (code ? no(new Error(`unzip ${zip} failed`)) : ok())).on("error", no));
  let first = true;
  for await (const line of createInterface({ input: unzip.stdout })) { if (first) first = false; else each(line.split("|")); }
  await done;
}
const STATE_CODES = Object.fromEntries("Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,District of Columbia DC,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY".split(",").map((s) => [s.slice(-2), s.slice(0, -3)]));
const STATES = new Set(Object.values(STATE_CODES));
// The archive also holds churches, schools, dams and so on, which would only add coincidences.
const FROM_ARCHIVE = new Set(["Locale", "Mine", "Trail", "Park", "Military", "Area", "Populated Place", "Spring", "Well"]);

/** Reads only the features whose name, or listed variant, is in `wanted`. Returns Map(name -> features). */
export async function readGnis(dir, wanted) {
  const byName = new Map(), byId = new Map();
  const list = (name, f, variant) => {
    const at = byName.get(name) ?? byName.set(name, []).get(name);
    if (!at.some((x) => x.f === f)) at.push({ f, variant });
  };
  // A variant can point to a feature we'd otherwise skip, so variants are read first.
  const variants = new Map();
  await rows(`${dir}/AllNames_National_Text.zip`, "Text/AllNames_National.txt", (r) => {
    if (r[2] === "Official") return;
    const n = norm(r[1]);
    if (wanted.has(n)) variants.set(r[0], (variants.get(r[0]) ?? new Set()).add(n));
  });
  const take = (id, name, cls, state, county, lat, lng, sLat, sLng) => {
    if (byId.has(id) || !STATES.has(state) || !+lat) return;
    const n = norm(name), alt = variants.get(id);
    if (!wanted.has(n) && !alt) return;
    const f = { id, name: name.replace(/ \(historical\)$/, ""), cls, state, county, at: [+lng, +lat], ...(+sLat && { from: [+sLng, +sLat] }) };
    byId.set(id, f);
    if (wanted.has(n)) list(n, f, false);
    for (const v of alt ?? []) if (v !== n) list(v, f, true);
  };
  const current = (r) => take(r[0], r[1], r[2], r[3], r[5], r[15], r[16], r[19], r[20]);
  await rows(`${dir}/DomesticNames_National_Text.zip`, "Text/DomesticNames_National.txt", current);
  await rows(`${dir}/HistoricalFeatures_National_Text.zip`, "Text/HistoricalFeatures_National.txt", current);
  await rows(`${dir}/NationalFile.zip`, "NationalFile_20210825.txt", (r) => {
    if (FROM_ARCHIVE.has(r[2])) take(r[0], r[1], r[2], STATE_CODES[r[3]], r[5], r[9], r[10], r[13], r[14]);
  });
  return byName;
}

// ---- Geography ----
/** Distance from a point to a feature. A stream counts as the straight line from its source to its mouth. */
export function distance(p, f) {
  if (!f.from) return km(p, f.at);
  const c = Math.cos(p[1] * RAD), v = ([x, y]) => [(x - p[0]) * c, y - p[1]];
  const a = v(f.at), b = v(f.from), d = [b[0] - a[0], b[1] - a[1]], len = d[0] ** 2 + d[1] ** 2;
  const t = len ? Math.max(0, Math.min(1, -(a[0] * d[0] + a[1] * d[1]) / len)) : 0;
  return 6371 * RAD * Math.hypot(a[0] + t * d[0], a[1] + t * d[1]);
}
/** 0 to 1: how much of what's named around a place is near a feature. */
export function closeness(f, anchors) {
  let sum = 0, total = 0;
  for (const { at, weight } of anchors) { sum += weight * Math.exp(-distance(at, f) / 80); total += weight; }
  return total ? sum / total : 0;
}

// GNIS files a stream only under the state at its mouth, so a long one's other states come from its line.
const atlas = createRequire(import.meta.url)("us-atlas/states-10m.json");
const shapes = feature(atlas, atlas.objects.states).features;
export const stateAt = (p) => shapes.find((s) => geoContains(s, p))?.properties.name;
function statesOf(f) {
  if (!f.states) {
    f.states = new Set([f.state]);
    if (f.from && km(f.at, f.from) > 25) for (let t = 0.2; t <= 1; t += 0.2) f.states.add(stateAt([0, 1].map((i) => f.at[i] + (f.from[i] - f.at[i]) * t)));
  }
  return f.states;
}

// ---- Judging ----
/**
 * place: { name, place_type, states }. anchors: [{ at, weight, near }], `near` meaning named in the same chunk.
 * parent: where the town it's in is, for "Little Chicago, Leadville, Colorado". null if it's in one we can't place.
 * hints: Map(state -> 0..1), the share of nearby mentions in or naming that state.
 * Returns the candidates, best first, with a confidence for the top one: high, medium or low.
 */
export function judge(place, { anchors, hints, parent }, byName) {
  const found = new Map();
  for (const [n, step] of lookups(place)) {
    for (const { f, variant } of byName.get(n) ?? []) {
      const kind = fit(norm(place.name), place.place_type, f.cls);
      if (!kind) continue;
      const loose = step + (variant ? 1 : 0), old = found.get(f.id);
      if (!old || loose < old.loose) found.set(f.id, { f, loose, kind, variant });
    }
  }
  const near = anchors.filter((a) => a.near);
  const all = [...found.values()].map((c) => {
    const inState = place.states.length ? place.states.some((s) => statesOf(c.f).has(s)) : null;
    const close = closeness(c.f, anchors), hint = Math.max(...[...statesOf(c.f)].map((s) => hints.get(s) ?? 0));
    const nearest = near.length ? Math.min(...near.map((a) => distance(a.at, c.f))) : null;
    const nearestAny = anchors.length ? Math.min(...anchors.map((a) => distance(a.at, c.f))) : null;
    const fromParent = parent ? distance(parent, c.f) : null;
    const score = (fromParent === null ? 0 : fromParent < 30 ? 2 : -2) + [3, 2, 0.5, 0][Math.min(c.loose, 3)] + (c.kind === "good" ? 1.5 : 0) + (inState === true ? 3 : inState === false ? -3 : 0) + 4 * close + 1.5 * hint;
    return { ...c, fromParent, inState, close, hint, nearest, nearestAny, score };
  }).sort((a, b) => b.score - a.score);
  // GNIS often lists one place several times, say a town, its census area and its creek. Keep the best of each spot.
  const spots = [];
  for (const c of all) if (!spots.some((s) => distance(c.f.at, s.f) < 12 && s.loose <= c.loose)) spots.push(c);
  const [top, next] = spots;
  if (!top) return null;
  const rivals = spots.filter((s) => s !== top && s.loose <= top.loose && s.inState !== false && (s.kind === "good" || top.kind !== "good"));
  return { top, spots, rivals: rivals.length, margin: next ? top.score - next.score : 9, confidence: grade(place, top, next, rivals, { parent, abroad: hints.get("abroad") ?? 0 }) };
}
/** How many same-named features you'd expect this close to a random spot. Rare names are strong evidence, common ones aren't. */
export const coincidence = (rivals, nearest) => ((rivals + 1) * Math.PI * Math.max(nearest, 10) ** 2) / 5e6;

/** The state is given and nothing else there fits, but is that enough? A one-off well or trail far from the story isn't. */
function sureOf(place, { f, loose, close, nearest }) {
  const near = nearest ?? 999;
  if (/fictional/.test(place.canonical) && !/unknown/.test(place.canonical)) return false;
  if (f.cls !== "Populated Place" && f.cls !== "Military" && !(f.from && km(f.at, f.from) > 60)) return close >= 0.12 && near < 60;
  if (f.cls === "Military" || place.place_type === "fort") return close >= 0.03;
  // A listed old name that looks nothing like today's: Dry Diggings for Placerville.
  if (loose && norm(f.name).slice(0, 4) !== norm(place.name).slice(0, 4)) return near < 40;
  return loose === 0 || close >= 0.05;
}

function grade(place, top, next, rivals, { parent, abroad }) {
  const margin = next ? top.score - next.score : 9;
  const parentOk = parent === undefined || (parent && top.fromParent < 30);
  if (top.kind === "good" && parentOk && abroad < 0.5) {
    if (top.inState && top.loose <= 1 && (!rivals.length ? sureOf(place, top) : margin >= 1.2 && top.close >= 0.2)) return "high";
    if (top.inState === null && top.loose === 0 && margin >= 1 && top.close >= 0.25 && top.nearest !== null && coincidence(rivals.length, top.nearest) < 0.008) return "high";
  }
  if (top.inState && top.loose <= 1) return "medium";
  if (top.inState === null && top.loose <= 1 && margin >= 0.7 && top.close >= 0.12 && coincidence(rivals.length, top.nearestAny ?? 999) < 0.1) return "medium";
  // Nothing but the name to go on.
  return top.inState === null && top.close < 0.1 ? "long shot" : "low";
}
