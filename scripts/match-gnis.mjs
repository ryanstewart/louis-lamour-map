// Finds unmapped US places in the USGS place names (GNIS).  Usage: npm run gnis
//   data/gnis_matches.json   the ones sure enough to use without asking. npm run data puts them on the map
//   data/gnis/review.json    the rest, for the review page (npm run dev, then /review.html). Local only: it has quotes
//   data/gnis_review.json    places you've said no to, written by the review page
// The GNIS files (160 MB) are downloaded to data/gnis/ the first time.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { closeness, distance, judge, km, lookups, norm, readGnis, stateAt } from "./gnis.mjs";
import { readContext } from "./match-context.mjs";

const root = fileURLToPath(new URL("../", import.meta.url)), dir = `${root}data/gnis`;
const US = /\b(USA|United States)\b/;

/** Unmapped places that could be in the US. */
export function candidates({ places }, ctx) {
  return places.filter((p) => {
    if (p.lat != null || p.whole || p.country || p.corrected || p.place_type === "state_or_country" || norm(p.name).length < 3) return false;
    if (p.states.length || US.test(p.canonical)) return true;
    const rest = p.canonical.split(/[,()]/).slice(1).map((s) => s.trim()).filter((s) => s && !/unknown|fictional|uncertain|unspecified/i.test(s));
    return !rest.length && ctx.around(p.place_key).anchors.length > 0; // with anything else after the name, it's somewhere else
  });
}

/** Where to draw a feature. A stream has two points, its mouth and its source: use the one in the right state, nearest the story. */
export function pointOf(f, place, anchors) {
  if (!f.from) return { at: f.at, approx: false };
  const worth = (p) => (place.states.includes(stateAt(p)) ? 1 : 0) + closeness({ at: p }, anchors);
  return { at: worth(f.from) > worth(f.at) ? f.from : f.at, approx: km(f.at, f.from) > 40 };
}

async function download() {
  const base = "https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/";
  mkdirSync(dir, { recursive: true });
  for (const path of ["DomesticNames/DomesticNames_National_Text.zip", "Topical/AllNames_National_Text.zip", "Topical/HistoricalFeatures_National_Text.zip", "Archive/MainDomestic/NationalFile.zip"]) {
    const to = `${dir}/${path.split("/").at(-1)}`;
    if (existsSync(to)) continue;
    console.log(`Downloading ${path}`);
    const res = await fetch(base + path);
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    writeFileSync(`${to}.part`, Buffer.from(await res.arrayBuffer()));
    renameSync(`${to}.part`, to); // so a broken download isn't mistaken for a whole one
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await download();
  execFileSync(process.execPath, [`${root}scripts/build-data.mjs`, "--for-matching"], { cwd: root, stdio: "inherit" });
  const evidence = JSON.parse(readFileSync(`${dir}/evidence.json`, "utf8")), ctx = readContext(evidence);
  const refused = existsSync(`${root}data/gnis_review.json`) ? JSON.parse(readFileSync(`${root}data/gnis_review.json`, "utf8")) : {};
  const titles = new Map(evidence.books.map((b) => [b.book_id, b.title]));
  const todo = candidates(evidence, ctx), byName = await readGnis(dir, new Set(todo.flatMap((p) => [...lookups(p).keys()])));

  const matches = {}, groups = new Map(), auto = [], tally = {};
  let none = 0;
  for (const place of todo) {
    const around = ctx.around(place.place_key), r = judge(place, around, byName);
    if (!r) { none++; continue; }
    const show = (c) => {
      const { at: [lng, lat], approx } = pointOf(c.f, place, around.anchors);
      const close = around.anchors.map((a) => ({ a, d: distance(a.at, c.f) })).sort((x, y) => x.d - y.d)[0];
      return { id: c.f.id, name: c.f.name, cls: c.f.cls, county: c.f.county, state: c.f.state, lat, lng, ...(approx && { approx }),
        ...(c.variant && { old_name: true }), ...(c.inState === false && { other_state: true }),
        ...(close && { near: { name: ctx.placeOf.get(close.a.key).name, km: Math.round(close.d), scene: close.a.near } }) };
    };
    const rows = ctx.byPlace.get(place.place_key), seen = new Set();
    const STRENGTH = ["primary", "scene", "backstory", "passing"];
    const quotes = rows.filter((m) => m[7] && !seen.has(m[7]) && seen.add(m[7])).sort((a, b) => STRENGTH.indexOf(a[5]) - STRENGTH.indexOf(b[5])).slice(0, 6)
      .map((m) => ({ book: titles.get(m[1]), chapter: m[4], type: m[5], text: m[7] }));
    const item = { keys: [place.place_key], name: place.name, canonical: place.canonical, place_type: place.place_type, states: place.states,
      confidence: r.confidence, books: [...new Set(rows.map((m) => titles.get(m[1])))], n_mentions: rows.length, quotes,
      around: around.anchors.sort((a, b) => b.near - a.near || b.weight - a.weight).slice(0, 14).map((a) => ({ name: ctx.placeOf.get(a.key).name, lng: a.at[0], lat: a.at[1], scene: a.near })),
      candidates: r.spots.slice(0, 8).map(show), n_candidates: r.spots.length };
    if (r.confidence === "high" && !refused[place.place_key]) {
      const { near, old_name, other_state, ...match } = item.candidates[0];
      matches[place.place_key] = match;
      auto.push(item);
      tally.high = (tally.high ?? 0) + 1;
      continue;
    }
    if (r.confidence === "high") item.confidence = "medium";
    // The same story is often in several collections. One decision covers every copy: same name, and a sentence in common.
    const g = norm(place.name), texts = new Set(rows.map((m) => m[7]).filter(Boolean)), same = groups.get(g) ?? groups.set(g, []).get(g);
    const copy = same.find((x) => [...texts].some((t) => x.texts.has(t)));
    if (!copy) { same.push({ item, texts, score: r.top.score }); continue; }
    const first = copy.item;
    texts.forEach((t) => copy.texts.add(t));
    first.keys.push(place.place_key);
    first.books = [...new Set([...first.books, ...item.books])];
        first.quotes = [...first.quotes, ...item.quotes.filter((q) => !first.quotes.some((x) => x.text === q.text))].slice(0, 6);
    // Show the suggestions from the copy with the best clues.
    if (r.top.score > copy.score) {
      copy.score = r.top.score;
      for (const k of ["confidence", "around", "candidates", "n_candidates"]) first[k] = item[k];
    }
  }
  const items = [...groups.values()].flat().map((x) => x.item).sort((a, b) => b.keys.length - a.keys.length || b.n_mentions - a.n_mentions);
  for (const i of items) tally[i.confidence] = (tally[i.confidence] ?? 0) + 1;
  const sorted = Object.fromEntries(Object.entries(matches).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(`${root}data/gnis_matches.json`, JSON.stringify(sorted, null, 1) + "\n");
  writeFileSync(`${dir}/review.json`, JSON.stringify({ items, auto }));
  console.log(`${todo.length} unmapped places checked. ${tally.high ?? 0} matched. To review: ${tally.medium ?? 0} medium, ${tally.low ?? 0} low, ${tally["long shot"] ?? 0} long shots. ${none} have no match by name.`);
  console.log("Next: npm run data");
}
