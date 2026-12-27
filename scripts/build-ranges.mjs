// Builds public/data/ranges.json: names of mountain ranges, deserts, plateaus and basins for the Minimal theme.  Usage: npm run ranges
//   Natural Earth (public domain)  the big ones, turned to follow the shape of each
//   LINES below                    ranges that matter in the West and aren't in it. [name, from lng, lat, to lng, lat], roughly along the crest
//   GNIS                           every other US range, level, from zoom 9. Needs the files `npm run gnis` downloads
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { km, norm } from "./gnis.mjs";

const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_geography_regions_polys.geojson";
const LINES = `San Juan Mountains|-108.0|37.95|-106.6|37.35
Sangre de Cristo Mountains|-105.9|38.4|-105.4|36.1
Wind River Range|-109.9|43.4|-108.8|42.5
Bighorn Mountains|-107.8|45.0|-106.9|43.9
Absaroka Range|-110.2|45.2|-109.3|43.8
Owl Creek Mountains|-109.1|43.65|-108.2|43.6
Teton Range|-110.85|43.55|-110.7|44.0
Uinta Mountains|-111.0|40.65|-109.4|40.85
Laramie Mountains|-106.2|42.7|-105.3|41.2
Medicine Bow Mountains|-106.5|41.5|-105.9|40.6
Sierra Madre|-107.1|41.4|-106.9|40.9
Sawatch Range|-106.55|39.5|-106.25|38.4
La Plata Mountains|-108.1|37.5|-108.0|37.35
La Sal Mountains|-109.27|38.58|-109.2|38.38
Abajo Mountains|-109.55|37.88|-109.4|37.8
Henry Mountains|-110.85|38.15|-110.65|37.8
Chuska Mountains|-109.2|36.6|-108.8|35.9
Jemez Mountains|-106.8|36.1|-106.4|35.7
Sacramento Mountains|-105.8|33.4|-105.6|32.4
Guadalupe Mountains|-105.1|32.4|-104.7|31.9
Mogollon Mountains|-108.8|33.5|-108.5|33.1
Black Range|-107.85|33.5|-107.75|32.7
White Mountains|-109.8|34.1|-109.3|33.8
Mazatzal Mountains|-111.55|34.2|-111.3|33.6
Superstition Mountains|-111.45|33.5|-111.1|33.4
Chiricahua Mountains|-109.4|32.1|-109.2|31.7
Dragoon Mountains|-110.0|32.1|-109.85|31.8
Santa Catalina Mountains|-110.95|32.35|-110.65|32.5
Bradshaw Mountains|-112.45|34.4|-112.2|34.0
Davis Mountains|-104.3|30.9|-103.8|30.5
Chisos Mountains|-103.35|29.3|-103.2|29.25
Ruby Mountains|-115.6|40.3|-115.2|40.9
Toiyabe Range|-117.4|38.7|-116.9|39.7
Humboldt Range|-118.2|40.3|-118.1|40.7
Panamint Range|-117.2|36.7|-116.95|35.9
Blue Mountains|-119.2|44.5|-117.9|45.6
Wallowa Mountains|-117.6|45.4|-117.1|45.1
Beartooth Mountains|-110.0|45.2|-109.4|45.0
Pryor Mountains|-108.6|45.2|-108.3|45.0
Rattlesnake Hills|-107.6|42.8|-107.0|42.7
Ozark Plateau|-93.8|36.0|-91.5|37.3
Cumberland Plateau|-85.6|35.4|-83.6|37.2`.split("\n").map((l) => { const [name, ...n] = l.split("|"); return { name, a: [+n[0], +n[1]], b: [+n[2], +n[3]] }; });

const features = [];
/** A name written along a line. It appears once the line is long enough on screen to hold the letters. */
function along(name, a, b) {
  if (a[0] > b[0]) [a, b] = [b, a]; // so it reads left to right
  const at = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], cos = Math.cos((at[1] * Math.PI) / 180);
  const kmPerPixel = 78.27 * cos; // at zoom 0; it halves with every zoom
  const from = Math.min(9, Math.max(3, Math.log2((name.length * 9.5 * kmPerPixel) / km(a, b))));
  const angle = (-Math.atan2(b[1] - a[1], (b[0] - a[0]) * cos) * 180) / Math.PI;
  add(name, at, { from: +from.toFixed(1), to: +Math.min(11, from + 3.6).toFixed(1), angle: Math.round(angle) });
}
const add = (name, at, properties) => features.push({ type: "Feature", properties: { name, ...properties }, geometry: { type: "Point", coordinates: at.map((x) => +x.toFixed(3)) } });

// ---- Natural Earth: the long axis of each shape ----
const KINDS = /^(Range\/mtn|Desert|Plain|Plateau|Basin|Valley|Gorge|Foothills|Lowland|Tundra)$/;
const lines = new Set(LINES.map((l) => norm(l.name)));
const shapes = (await (await fetch(NE)).json()).features.filter((f) => KINDS.test(f.properties.FEATURECLA));
for (const { properties: p, geometry: g } of shapes) {
  const name = p.NAME_EN || p.NAME;
  if (!name || lines.has(norm(name))) continue;
  const rings = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map((poly) => poly[0]).sort((a, b) => b.length - a.length);
  const ring = rings[0], n = ring.length, mean = [0, 1].map((i) => ring.reduce((s, q) => s + q[i], 0) / n), cos = Math.cos((mean[1] * Math.PI) / 180);
  let xx = 0, yy = 0, xy = 0;
  for (const q of ring) { const x = (q[0] - mean[0]) * cos, y = q[1] - mean[1]; xx += x * x; yy += y * y; xy += x * y; }
  const t = Math.atan2(2 * xy, xx - yy) / 2, reach = ring.map((q) => (q[0] - mean[0]) * cos * Math.cos(t) + (q[1] - mean[1]) * Math.sin(t));
  const end = (r) => [mean[0] + (r * Math.cos(t)) / cos, mean[1] + r * Math.sin(t)];
  along(name, end(Math.min(...reach) * 0.85), end(Math.max(...reach) * 0.85));
}
for (const l of LINES) along(l.name, l.a, l.b);

// ---- GNIS ----
const text = execFileSync("unzip", ["-p", fileURLToPath(new URL("../data/gnis/DomesticNames_National_Text.zip", import.meta.url)), "Text/DomesticNames_National.txt"], { maxBuffer: 2 ** 29, encoding: "utf8" });
const ranges = text.split("\n").map((l) => l.split("|")).filter((r) => r[2] === "Range" && +r[15]).map((r) => ({ name: r[1], at: [+r[16], +r[15]] }));
for (const l of LINES) {
  const near = ranges.filter((r) => norm(r.name).split(" ")[0] === norm(l.name).split(" ")[0]).map((r) => km(r.at, [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2]));
  const off = Math.min(...near);
  if (!(off < 45)) console.warn(`Check "${l.name}": GNIS has it ${near.length ? `${Math.round(off)} km from the middle of the line` : "under another name"}`);
}
const big = features.map((f) => ({ name: norm(f.properties.name).split(" ").slice(0, 2).join(" "), at: f.geometry.coordinates }));
for (const r of ranges) {
  const n = norm(r.name).split(" ").slice(0, 2).join(" ");
  if (!big.some((b) => b.name === n && km(b.at, r.at) < 200)) add(r.name, r.at, { from: 9, to: 14, angle: 0 });
}
writeFileSync(new URL("../public/data/ranges.json", import.meta.url), JSON.stringify({ type: "FeatureCollection", features }));
console.log(`${features.length} names`);
