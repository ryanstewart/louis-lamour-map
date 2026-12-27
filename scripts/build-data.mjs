// Turns the extraction output into the app's public/data/books.json, plus data/quotes.json for local use.  Usage: npm run data
//   data/place_mentions.jsonl  one row per place per chunk (counts are rebuilt from this)
//   data/book_places.json      book list with chunk totals
//   data/places.json           gazetteer matches by place_key
//   data/book_fixes.json       hand edits: titles, and editions to leave out
//   data/covers.json           Open Library cover number for each book
//   data/corrections.jsonl     place corrections; the accepted ones win over everything else
//   data/gnis_matches.json     points found in the USGS place names by npm run gnis, used where there's nothing better
// Also writes data/training/corrections.jsonl: every raw mention an accepted correction covers, before and after.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoContains } from "d3-geo";
import { feature } from "topojson-client";
import { readCorrections } from "./corrections.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const rows = read("data/place_mentions.jsonl").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const bookList = JSON.parse(read("data/book_places.json")).books;
const matches = JSON.parse(read("data/places.json")).places;
const fixes = JSON.parse(read("data/book_fixes.json"));
const covers = JSON.parse(read("data/covers.json"));
const optional = (path) => (existsSync(new URL(path, root)) ? JSON.parse(read(path)) : {});
const forMatching = process.argv.includes("--for-matching");
const refused = optional("data/gnis_review.json");
// Matching starts from what's known without it, so its own guesses never back each other up.
const gnis = forMatching ? new Map() : new Map(Object.entries(optional("data/gnis_matches.json")).filter(([k]) => !refused[k]));

// Same state names as the map's shapes, so the two always line up.
const atlas = createRequire(import.meta.url)("us-atlas/states-10m.json");
const stateNames = new Set(atlas.objects.states.geometries.map((g) => g.properties.name));

const norm = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").replace(/^the /, "").trim();
const isUS = (s) => /^(usa|us|united states|united states of america)$/.test(norm(s));
const isVague = (s) => /unknown|fictional|uncertain|unspecified/i.test(s);

/** "Cadiz, Spain (fictional)" -> name "Cadiz", context ["Spain"], vague true. */
function parse(canonical) {
  const parts = canonical.split(/[,()]/).map((s) => s.trim()).filter(Boolean);
  const context = parts.slice(1).filter((s) => !isVague(s));
  return { name: parts[0] ?? "", context, vague: isVague(canonical), us: context.some(isUS) };
}
function statesIn(canonical) {
  const parts = canonical.split(/[,()/]/).map((s) => s.trim());
  const georgiaUS = parts.some(isUS), dc = parts.some((s) => /^(D\.?C\.?|District of Columbia)$/i.test(s));
  return [...new Set(parts.filter((s) => stateNames.has(s) && (s !== "Georgia" || georgiaUS) && (s !== "Washington" || !dc)))];
}

// Too broad to confirm or rule out a match.
const BROAD = /^(country|region|earth|europe|asia|africa|(north|south|central|latin) america|americas|(central|south|southeast|east) asia|(north|west|east) africa|caribbean|oceania|(atlantic|pacific|indian) ocean)$/;

const ALIASES = { uk: "united kingdom", "great britain": "united kingdom", persia: "iran", burma: "myanmar", siam: "thailand", "soviet union": "russia", ussr: "russia" };
const same = (a, b) => { const f = (s) => ALIASES[norm(s)] ?? norm(s); return !!a && !!b && f(a) === f(b); };

/** Returns { approx } if a gazetteer match can be trusted enough to draw, otherwise null. */
function judge(m, canonical) {
  const { name, context, vague } = parse(canonical);
  if (m.source === "seed") return isVague(name) ? null : { approx: true };
  if (isVague(name) || m.flags.some((f) => f.startsWith("state_differs"))) return null;
  const far = m.flags.includes("far_from_book_region");
  const places = [m.state, m.admin1, m.country_name];
  const named = context.filter((c) => !isUS(c) && !BROAD.test(norm(c)));
  const isItself = places.some((p) => same(name, p)) && (m.country === "US" || !stateNames.has(name));
  if (isItself && !vague && /^A\./.test(m.feature)) return { approx: m.quality === "low" };
  const agrees = named.filter((c) => c.split("/").some((part) => places.some((p) => same(part, p))));
  if (vague && !agrees.length) {
    // Only the name to go on: need a rare US name, spelled the same, near the book's other places.
    const rare = m.n_candidates <= 3 && norm(m.matched_name) === norm(name);
    return m.country === "US" && m.score >= 4 && rare && !far ? { approx: true } : null;
  }
  if (!named.length) {
    const usOk = m.country === "US" && context.some(isUS);
    return isItself || (usOk ? m.score >= 5 && !(far && m.quality === "low") : m.score >= (m.quality === "high" ? 5 : 6))
      ? { approx: m.quality === "low" } : null;
  }
  if (!agrees.length) {
    return m.score >= 5 && m.n_candidates <= 2 && !far ? { approx: true } : null;
  }
  const partial = agrees.length < named.length;
  return partial && m.quality === "low" ? null : { approx: partial || m.quality === "low" };
}

// ---- Books ----
const fileOf = (row) => row.chunk_id.split("::")[0];
function describe(file) {
  const text = file.replace(/ -v\d+$/, "").replace(/ retail$/, "").replace(/^(Louis Lamour|Lamour Louis|Louis LAmour as Jim Mayo) - /, "")
    .replace(/^Collection \d{4} - /, "").replace(/ (19|20)\d\d$/, "");
  const series = text.match(/^(.+?) (\d\d) - (.+)$/);
  return { title: series ? series[3] : text, series: series?.[1] ?? null, series_no: series ? +series[2] : null, ...fixes[file] };
}
const files = [...new Set(rows.map(fileOf))];
for (const f of Object.keys(fixes)) if (f !== "_note" && !files.includes(f)) console.warn(`book_fixes.json: no such file "${f}"`);
const kept = new Set(files.filter((f) => !fixes[f]?.skip));

// Forewords, afterwords and so on describe the author's world, not the story's. Some ePUBs put a whole
// story under such a heading, so only short sections are dropped.
const EXTRA = /^(foreword|afterword|introduction|about (louis|the author)|author.s note|historical note|acknowledg|dedication|preface)/i;
const sectionKey = (r) => `${fileOf(r)}|${r.chapter_no}`;
const sectionChunks = new Map();
for (const r of rows) sectionChunks.set(sectionKey(r), (sectionChunks.get(sectionKey(r)) ?? new Set()).add(r.chunk_id));
const isExtra = (r) => EXTRA.test(r.chapter ?? "") && sectionChunks.get(sectionKey(r)).size <= 3;
const used = rows.filter((r) => kept.has(fileOf(r)) && !isExtra(r));

// ---- Places: merge variants, then attach points ----
const verdicts = new Map();
for (const r of used) {
  if (!verdicts.has(r.place_key)) {
    const m = matches[r.place_key];
    verdicts.set(r.place_key, m ? judge(m, m.canonical) : null);
  }
}
const baseName = (r) => norm(isVague(parse(r.canonical).name) ? r.place : parse(r.canonical).name);
// 1. Keys matched to the same gazetteer entry are the same place.
const target = new Map();
const byEntry = new Map();
for (const r of used) {
  if (target.has(r.place_key)) continue;
  const m = matches[r.place_key];
  const entry = verdicts.get(r.place_key) && `${m.source}:${m.source_id || m.matched_name}`;
  if (entry && !byEntry.has(entry)) byEntry.set(entry, r.place_key);
  target.set(r.place_key, entry ? byEntry.get(entry) : r.place_key);
}
// 2. Within a book, an unplaced key joins the one same-named key, unless their states disagree.
const canonicalOf = new Map(used.map((r) => [r.place_key, r.canonical]));
const groups = new Map();
for (const r of used) {
  const g = `${fileOf(r)}|${baseName(r)}`;
  groups.set(g, (groups.get(g) ?? new Map()).set(target.get(r.place_key), (groups.get(g)?.get(target.get(r.place_key)) ?? 0) + 1));
}
const local = new Map();
for (const [g, keys] of groups) {
  if (keys.size < 2 || g.endsWith("|")) continue;
  const ranked = [...keys].sort((a, b) => !!verdicts.get(b[0]) - !!verdicts.get(a[0]) || b[1] - a[1]).map(([k]) => k);
  if (ranked.filter((k) => verdicts.get(k)).length > 1) continue; // two real places share the name
  const home = statesIn(canonicalOf.get(ranked[0]));
  for (const k of ranked.slice(1)) {
    const st = statesIn(canonicalOf.get(k));
    if (!st.length || !home.length || st.some((s) => home.includes(s))) local.set(`${g.split("|")[0]}|${k}`, ranked[0]);
  }
}
const mergedKey = (r) => { const k = target.get(r.place_key); return local.get(`${fileOf(r)}|${k}`) ?? k; };

// ---- Corrections: the newest accepted one wins, and one for a single book beats one for every book ----
const fixFor = new Map();
for (const c of readCorrections()) {
  if (c.status === "accepted" && c.kind !== "other") {
    // A key with "@" was already split off for one book.
    fixFor.set(c.book_id && !c.place_key.includes("@") ? `${c.place_key}@${c.book_id}` : c.place_key, c);
  }
}
// A place fixed in only one book becomes a place of its own there.
const finalKey = (r) => { const k = mergedKey(r), own = `${k}@${r.book_id}`; return fixFor.has(own) ? own : k; };

// ---- Duplicates: a place that a fix or a GNIS match puts right beside another of the same name is the same place ----
const sameAs = new Map();
if (!forMatching) {
  const located = new Map(); // name -> [{ key, lat, lng, id }]
  const keys = new Map(used.map((r) => [finalKey(r), r]));
  const point = (key) => {
    const fix = fixFor.get(key);
    if (fix) return fix.lat == null ? null : { rank: 1, lat: fix.lat, lng: fix.lng, id: fix.source === "usgs" ? fix.source_id : null };
    const ok = verdicts.get(key), m = matches[key];
    if (ok) return /^A\./.test(m.feature) ? null : { rank: 0, lat: m.lat, lng: m.lng };
    return gnis.has(key) ? { rank: 2, ...gnis.get(key) } : null;
  };
  const found = [...keys].map(([key, r]) => ({ key, name: baseName(r), at: point(key) })).filter((x) => x.at).sort((a, b) => a.at.rank - b.at.rank);
  for (const { key, name, at } of found) {
    const twins = located.get(name) ?? located.set(name, []).get(name);
    const reach = / (river|creek|fork|wash)$/.test(name) ? 40 : 10; // sources put a stream's point at either end
    const twin = at.rank > 0 && !key.includes("@") && !fixFor.get(key)?.modern_name
      && twins.find((t) => (at.id && t.id === at.id) || Math.hypot((t.lat - at.lat) * 111, (t.lng - at.lng) * 111 * Math.cos((at.lat * Math.PI) / 180)) < reach);
    if (twin) sameAs.set(key, twin.key); else twins.push({ key, ...at });
  }
}
const shownKey = (r) => { const k = finalKey(r); return sameAs.get(k) ?? k; };

// ---- Counts: each chunk counts once per place, under its strongest label ----
const STRENGTH = ["primary", "scene", "backstory", "passing"];
const CONFIDENCE = ["high", "medium", "low"];
const pairs = new Map();
for (const r of used) {
  const id = `${r.book_id}|${shownKey(r)}`;
  const pair = pairs.get(id) ?? { book_id: r.book_id, place_key: shownKey(r), chunks: new Map(), chapters: new Set(), best: r };
  pairs.set(id, pair);
  const old = pair.chunks.get(r.chunk_id);
  if (!old || STRENGTH.indexOf(r.mention_type) < STRENGTH.indexOf(old)) pair.chunks.set(r.chunk_id, r.mention_type);
  pair.chapters.add(r.chapter_no);
  const score = (x) => STRENGTH.indexOf(x.mention_type) * 10 + CONFIDENCE.indexOf(x.confidence);
  if (score(r) < score(pair.best)) pair.best = r;
}
const quotes = {};
const book_places = [...pairs.values()].map(({ book_id, place_key, chunks, chapters, best }) => {
  const n = (type) => [...chunks.values()].filter((t) => t === type).length;
  if (best.quote) quotes[`${book_id}|${place_key}`] = best.quote;
  return { book_id, place_key, n_primary: n("primary"), n_scene: n("scene"), n_passing: n("passing"), n_backstory: n("backstory"),
    chapters: [...chapters].sort((a, b) => a - b) };
});

// ---- Output ----
const stateShapes = feature(atlas, atlas.objects.states).features;
const countryNames = new Map(Object.values(matches).filter((m) => m.country && m.country_name).map((m) => [m.country, m.country_name]));
const countryName = (code) => countryNames.get(code) ?? new Intl.DisplayNames(["en"], { type: "region" }).of(code);

/** Applies a correction to a place that's otherwise ready for the app. */
function correct(place, c) {
  const { lat, lng, approx, whole, country, ...rest } = place;
  if (c.kind === "not_real") return { ...rest, states: statesIn(place.canonical), fictional: true, corrected: true };
  const at = stateShapes.find((s) => geoContains(s, [c.lng, c.lat]))?.properties.name
    ?? (c.country_code === "US" && stateNames.has(c.admin1) ? c.admin1 : undefined);
  const abroad = !at && (c.country_code && c.country_code !== "US" ? countryName(c.country_code) : country);
  // Rewrite the full name only when it disagrees with where the place turned out to be.
  const agrees = !isVague(place.canonical) && (at ? statesIn(place.canonical).includes(at) : abroad && place.canonical.includes(abroad));
  const region = at ? [at, "USA"] : [c.admin1, abroad];
  const canonical = agrees ? place.canonical : [...new Set([place.name, ...region].filter(Boolean))].join(", ");
  return { ...rest, canonical, states: at ? [at] : [], fictional: false, lat: c.lat, lng: c.lng, approx: false, corrected: true,
    ...(abroad && { country: abroad }), ...(c.modern_name && { modern_name: c.modern_name }) };
}

const rowOf = new Map();
for (const r of used) if (!rowOf.has(r.place_key)) rowOf.set(r.place_key, r);
const places = [...new Set(book_places.map((bp) => bp.place_key))].map((key) => {
  const rawKey = key.replace(/@[^@]*$/, "");
  const row = rowOf.get(rawKey);
  const m = matches[rawKey], ok = verdicts.get(rawKey);
  let states = statesIn(row.canonical);
  if (!states.length && ok && stateNames.has(m.state)) states = [m.state];
  const name = parse(row.canonical).name;
  const place = {
    place_key: key, name: isVague(name) ? row.place : name, canonical: row.canonical, place_type: row.place_type, states,
    fictional: isVague(row.canonical) && !ok,
    ...(ok && { lat: m.lat, lng: m.lng, approx: ok.approx }),
    ...(ok && m.country && m.country !== "US" && { country: m.country_name }),
    // Whole states, countries and continents are counted, not drawn as a dot.
    ...(ok && (/^A\.(ADM1|PCL)/.test(m.feature) || /^(Africa|Asia|Europe|North America|South America|Central America)$/i.test(m.matched_name)) && { whole: true }),
  };
  if (fixFor.has(key)) return correct(place, fixFor.get(key));
  const found = place.lat == null && gnis.get(key);
  if (!found) return place;
  return { ...place, fictional: false, lat: found.lat, lng: found.lng, approx: !!found.approx, matched: true,
    ...(!states.length && { states: [found.state], canonical: `${place.name}, ${found.state}, USA` }) };
});
const totals = new Map(bookList.map((b) => [b.book_id, b.chunks_total]));
const books = [...kept].map((file) => {
  const { title, series, series_no } = describe(file);
  const { book_id } = rows.find((r) => fileOf(r) === file);
  if (covers[book_id] === undefined) console.warn(`covers.json: no entry for "${book_id}"`);
  return { book_id, title, series, series_no, ...(covers[book_id] && { cover: covers[book_id] }), chunks_total: totals.get(book_id), chunks_labeled: totals.get(book_id) };
}).sort((a, b) => a.title.localeCompare(b.title));
if (new Set(books.map((b) => b.book_id)).size !== books.length) throw new Error("Two kept files share a book_id");

// For scripts/match-gnis.mjs: the places as they stand, and every mention of each. Changes nothing else.
if (forMatching) {
  const mentions = used.map((r) => [finalKey(r), r.book_id, r.chunk_id, r.chapter_no, r.chapter, r.mention_type, r.place, r.quote]);
  mkdirSync(new URL("data/gnis/", root), { recursive: true });
  writeFileSync(new URL("data/gnis/evidence.json", root), JSON.stringify({ books, places, mentions }));
  process.exit(0);
}

const json = JSON.stringify({ books, places, book_places });
writeFileSync(new URL("public/data/books.json", root), json + "\n");
// Book text stays out of git and out of the public build. Only the local dev server reads this file.
writeFileSync(new URL("data/quotes.json", root), JSON.stringify(quotes) + "\n");

// ---- Training data: the extraction rows each correction covers, with the label they should have had ----
const placeOf = new Map(places.map((p) => [p.place_key, p]));
const examples = used.filter((r) => fixFor.has(finalKey(r))).map((r) => {
  const c = fixFor.get(finalKey(r)), p = placeOf.get(shownKey(r)), m = matches[r.place_key];
  const name = parse(p.canonical).name || r.place;
  const region = p.states[0] ? [p.states[0], "USA"] : [c.admin1, p.country].filter(Boolean);
  return {
    chunk_id: r.chunk_id, book_id: r.book_id, chapter_no: r.chapter_no, place: r.place, place_type: r.place_type, mention_type: r.mention_type, quote: r.quote,
    before: { place_key: r.place_key, canonical: r.canonical, lat: m?.lat ?? null, lng: m?.lng ?? null, source: m?.source ?? null, source_id: m?.source_id ?? null },
    after: c.kind === "not_real" ? { canonical: `${name}, unknown/fictional`, lat: null, lng: null, modern_name: null }
      : { canonical: [isVague(name) ? r.place : name, ...region].join(", "), lat: c.lat, lng: c.lng, modern_name: c.modern_name ?? null,
          source: c.source, source_id: c.source_id ?? null, matched_name: c.found_name ?? null },
    correction: { id: c.id, kind: c.kind, from: c.from, note: c.note ?? null }, human_verified: true,
  };
});
mkdirSync(new URL("data/training/", root), { recursive: true });
writeFileSync(new URL("data/training/corrections.jsonl", root), examples.map((x) => JSON.stringify(x) + "\n").join(""));
const usedFixes = new Set(used.map(finalKey));
for (const [key, c] of fixFor) if (!usedFixes.has(key)) console.warn(`Correction ${c.id.slice(0, 8)} has no matching place: ${key}`);
if (fixFor.size) console.log(`${fixFor.size} corrections applied, ${examples.length} training examples`);

const pts = places.filter((p) => p.lat != null);
console.log(`${books.length} books (${files.length - kept.size} files skipped), ${places.length} places, ${book_places.length} book/place pairs, ${(json.length / 1e6).toFixed(1)} MB`);
console.log(`${pts.length} places have a point (${pts.filter((p) => p.approx).length} approximate, ${places.filter((p) => p.matched).length} from GNIS, ${sameAs.size} duplicates joined); ${rows.filter((r) => kept.has(fileOf(r))).length - used.length} foreword/afterword rows dropped`);
if (process.argv.includes("--rejected")) {
  const count = new Map();
  for (const bp of book_places) if (matches[bp.place_key] && !verdicts.get(bp.place_key)) count.set(bp.place_key, (count.get(bp.place_key) ?? 0) + 1);
  const top = [...count].sort((a, b) => b[1] - a[1]);
  console.log(`\n${top.length} matches rejected. Most used:`);
  for (const [k, n] of top.slice(0, 45)) console.log(`  ${n}  ${canonicalOf.get(k)}  =>  ${matches[k].matched_name}, ${matches[k].state ?? matches[k].admin1 ?? ""} ${matches[k].country}`);
}
