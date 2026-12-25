// Turns the extraction output into the app's public/data/books.json, plus data/quotes.json for local use.  Usage: npm run data
//   data/place_mentions.jsonl  one row per place per chunk (counts are rebuilt from this)
//   data/book_places.json      book list with chunk totals
//   data/places.json           gazetteer matches by place_key
//   data/book_fixes.json       hand edits: titles, and editions to leave out
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const rows = read("data/place_mentions.jsonl").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const bookList = JSON.parse(read("data/book_places.json")).books;
const matches = JSON.parse(read("data/places.json")).places;
const fixes = JSON.parse(read("data/book_fixes.json"));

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
const finalKey = (r) => { const k = target.get(r.place_key); return local.get(`${fileOf(r)}|${k}`) ?? k; };

// ---- Counts: each chunk counts once per place, under its strongest label ----
const STRENGTH = ["primary", "scene", "backstory", "passing"];
const CONFIDENCE = ["high", "medium", "low"];
const pairs = new Map();
for (const r of used) {
  const id = `${r.book_id}|${finalKey(r)}`;
  const pair = pairs.get(id) ?? { book_id: r.book_id, place_key: finalKey(r), chunks: new Map(), chapters: new Set(), best: r };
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
const places = [...new Set(book_places.map((bp) => bp.place_key))].map((key) => {
  const row = used.find((r) => r.place_key === key);
  const m = matches[key], ok = verdicts.get(key);
  let states = statesIn(row.canonical);
  if (!states.length && ok && stateNames.has(m.state)) states = [m.state];
  const name = parse(row.canonical).name;
  return {
    place_key: key, name: isVague(name) ? row.place : name, canonical: row.canonical, place_type: row.place_type, states,
    fictional: isVague(row.canonical) && !ok,
    ...(ok && { lat: m.lat, lng: m.lng, approx: ok.approx }),
    ...(ok && m.country && m.country !== "US" && { country: m.country_name }),
    // Whole states, countries and continents are counted, not drawn as a dot.
    ...(ok && (/^A\.(ADM1|PCL)/.test(m.feature) || /^(Africa|Asia|Europe|North America|South America|Central America)$/i.test(m.matched_name)) && { whole: true }),
  };
});
const totals = new Map(bookList.map((b) => [b.book_id, b.chunks_total]));
const books = [...kept].map((file) => {
  const { title, series, series_no } = describe(file);
  const { book_id } = rows.find((r) => fileOf(r) === file);
  return { book_id, title, series, series_no, chunks_total: totals.get(book_id), chunks_labeled: totals.get(book_id) };
}).sort((a, b) => a.title.localeCompare(b.title));
if (new Set(books.map((b) => b.book_id)).size !== books.length) throw new Error("Two kept files share a book_id");

const json = JSON.stringify({ books, places, book_places });
writeFileSync(new URL("public/data/books.json", root), json + "\n");
// Book text stays out of git and out of the public build. Only the local dev server reads this file.
writeFileSync(new URL("data/quotes.json", root), JSON.stringify(quotes) + "\n");
const pts = places.filter((p) => p.lat != null);
console.log(`${books.length} books (${files.length - kept.size} files skipped), ${places.length} places, ${book_places.length} book/place pairs, ${(json.length / 1e6).toFixed(1)} MB`);
console.log(`${pts.length} places have a point (${pts.filter((p) => p.approx).length} approximate); ${rows.filter((r) => kept.has(fileOf(r))).length - used.length} foreword/afterword rows dropped`);
if (process.argv.includes("--rejected")) {
  const count = new Map();
  for (const bp of book_places) if (matches[bp.place_key] && !verdicts.get(bp.place_key)) count.set(bp.place_key, (count.get(bp.place_key) ?? 0) + 1);
  const top = [...count].sort((a, b) => b[1] - a[1]);
  console.log(`\n${top.length} matches rejected. Most used:`);
  for (const [k, n] of top.slice(0, 45)) console.log(`  ${n}  ${canonicalOf.get(k)}  =>  ${matches[k].matched_name}, ${matches[k].state ?? matches[k].admin1 ?? ""} ${matches[k].country}`);
}
