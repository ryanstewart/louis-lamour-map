// Downloads historic trail routes into public/data/trails.json (GeoJSON).  Usage: npm run trails
//
// Routes come from the National Park Service's public map services. The two the Park Service doesn't
// publish are drawn here through known forts, crossings and towns, and marked approximate.
import { writeFileSync } from "node:fs";

const NPS = "https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services";
const TOLERANCE = 0.0007; // degrees, about 70 m: the source maps are 1:100,000 at best

/** Each source layer, and which trail each of its features belongs to. */
const SOURCES = [
  ["OREG_NHT", "oregon"], ["CALI_NHT", "california"], ["MOPI_NHT", "mormon"], ["POEX_NHT", "pony-express"],
  ["SAFE_NHT", "santa-fe"], ["OLSP_NHT", "old-spanish"], ["ELCA_NHT", "camino-adentro"], ["ELTE_NHT", "camino-tejas"],
  ["TRTE_NHT", "trail-of-tears"], ["JUBA_HistoricTrail_ln", "anza"], ["Lewis_and_Clark_Trail_Historic_Route", "lewis-clark"],
  ["NTIR_OTHER_ButterfieldOverlandTrailSRS_ln", "butterfield"],
  ["NTIR_OTHER_ChisholmGreatWesternNHTFSEA_ln", (p) => [/Chisholm/.test(p.TRNAME) && "chisholm", /Western/.test(p.TRNAME) && "western"].filter(Boolean)],
  ["NTIR_OTHER_4TrailsFeasibilityStudy_ln", "alternates", (p) => p.TRLNAME.replace(/\s*\(.*\)$/, "").trim()],
];

const APPROXIMATE = {
  "goodnight-loving": [ // Fort Belknap, the Concho, Horsehead Crossing, up the Pecos to Fort Sumner, Raton Pass, Denver, Cheyenne
    [-98.741, 33.151], [-99.677, 32.644], [-99.83, 32.28], [-100.255, 31.975], [-101, 31.4], [-102.28, 31.3], [-102.481, 31.236], [-103.49, 31.42],
    [-103.98, 31.99], [-104.22, 32.42], [-104.4, 33.39], [-104.19, 34.4], [-105.2, 35.59], [-104.49, 36.99], [-104.5, 37.17], [-104.61, 38.25], [-104.99, 39.74], [-104.82, 41.14]],
  bozeman: [ // Fort Laramie, Fort Fetterman, Fort Reno, Fort Phil Kearny, Fort C.F. Smith, Livingston, Bozeman, Virginia City
    [-104.56, 42.2], [-105.48, 42.84], [-106.24, 43.82], [-106.7, 44.35], [-106.83, 44.53], [-107.16, 44.91], [-107.93, 45.315], [-108.83, 45.53],
    [-109.25, 45.64], [-109.95, 45.83], [-110.56, 45.66], [-111.04, 45.68], [-111.95, 45.29]],
};

async function layer(name) {
  const features = [];
  for (let offset = 0; ; ) {
    const query = new URLSearchParams({ f: "geojson", where: "1=1", outFields: "*", outSR: "4326", maxAllowableOffset: TOLERANCE, geometryPrecision: 4,
      resultOffset: offset, resultRecordCount: 1000 });
    const res = await fetch(`${NPS}/${name}/FeatureServer/0/query?${query}`);
    const page = await res.json();
    if (!res.ok || page.error) throw new Error(`${name}: ${page.error?.message ?? res.status}`);
    features.push(...page.features);
    if (!page.features.length || !(page.exceededTransferLimit ?? page.properties?.exceededTransferLimit)) return features;
    offset += page.features.length;
  }
}

const same = (a, b) => a[0] === b[0] && a[1] === b[1];
/** Joins pieces that meet end to end, so names have long lines to sit on. */
function join(lines) {
  const at = new Map(), key = (p) => p.join();
  const out = new Set(lines.filter((l) => l.length > 1).map((l) => [...l]));
  const link = (l) => { for (const p of [l[0], l.at(-1)]) at.set(key(p), (at.get(key(p)) ?? new Set()).add(l)); };
  const unlink = (l) => { for (const p of [l[0], l.at(-1)]) at.get(key(p))?.delete(l); };
  out.forEach(link);
  for (const line of [...out]) {
    if (!out.has(line)) continue;
    for (;;) {
      const next = [...(at.get(key(line.at(-1))) ?? [])].filter((l) => l !== line);
      if (next.length !== 1 || same(line[0], line.at(-1))) break; // a fork, a loop or the end
      unlink(line); unlink(next[0]); out.delete(next[0]);
      line.push(...(same(next[0][0], line.at(-1)) ? next[0] : next[0].reverse()).slice(1));
      link(line);
    }
  }
  // All running west, so trails sharing a road can be drawn side by side on the same sides.
  return [...out].map((l) => (l[0][0] < l.at(-1)[0] ? l.reverse() : l));
}

const groups = new Map(); // "trail|name" -> lines
for (const [name, trail, label] of SOURCES) {
  const features = await layer(name);
  if (!features.length) throw new Error(`${name}: no routes`);
  for (const f of features) {
    if (!f.geometry) continue;
    const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const id of typeof trail === "function" ? trail(f.properties) : [trail]) {
      const key = `${id}|${label?.(f.properties) ?? ""}`;
      groups.set(key, [...(groups.get(key) ?? []), ...lines]);
    }
  }
}
const features = [...groups].map(([key, lines]) => {
  const [trail, name] = key.split("|");
  return { type: "Feature", properties: { trail, ...(name && { name }) }, geometry: { type: "MultiLineString", coordinates: join(lines) } };
});
for (const [trail, line] of Object.entries(APPROXIMATE)) {
  features.push({ type: "Feature", properties: { trail, approx: true }, geometry: { type: "MultiLineString", coordinates: join([line]) } });
}
const json = JSON.stringify({ type: "FeatureCollection", features });
writeFileSync(new URL("../public/data/trails.json", import.meta.url), json + "\n");
for (const f of features) console.log(f.properties.trail.padEnd(18), String(f.geometry.coordinates.length).padStart(5), "lines", String(f.geometry.coordinates.flat().length).padStart(7), "points ", f.properties.name ?? "");
console.log(`${(json.length / 1e6).toFixed(1)} MB`);
