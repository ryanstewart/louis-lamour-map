// Turns extraction output into the app's public/data/books.json.
// Usage: npm run data [-- path/to/book_places.json]
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const root = new URL("../", import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const source = readJson(process.argv[2] ?? new URL("data/app_sample/book_places.json", root));
const points = new Map(readJson(new URL("data/places.json", root)).map((p) => [p.place_key, p]));

// Same state names as the map's shapes, so the two always line up.
const atlas = createRequire(import.meta.url)("us-atlas/states-10m.json");
const stateNames = new Set(atlas.objects.states.geometries.map((g) => g.properties.name));

/** US states named in e.g. "Broad River, South Carolina/North Carolina, USA". */
function statesIn(canonical) {
  const parts = canonical.split(/[,()/]/).map((s) => s.trim());
  return [...new Set(parts.filter((s) => stateNames.has(s) && (s !== "Georgia" || parts.includes("USA"))))];
}

const places = new Map();
const book_places = source.book_places.map((bp) => {
  if (!places.has(bp.place_key)) {
    const point = points.get(bp.place_key);
    places.set(bp.place_key, {
      place_key: bp.place_key, name: bp.place, canonical: bp.canonical, place_type: bp.place_type,
      states: statesIn(bp.canonical),
      fictional: /fictional/i.test(bp.canonical) || bp.place_key.startsWith("fictional:"),
      ...(point && { lat: point.lat, lng: point.lng, match_quality: point.match_quality }),
    });
  }
  const { book_id, place_key, n_primary, n_scene, n_passing, n_backstory, chapters, best_quote } = bp;
  return { book_id, place_key, n_primary, n_scene, n_passing, n_backstory, chapters, quote: best_quote?.quote ?? "" };
});

const out = { books: source.books, places: [...places.values()], book_places };
writeFileSync(new URL("public/data/books.json", root), JSON.stringify(out, null, 1) + "\n");

const all = out.places;
console.log(`${out.books.length} books, ${all.length} places, ${book_places.length} book/place pairs`);
console.log(`${all.filter((p) => p.lat != null).length} places have a point, ${all.filter((p) => p.states.length).length} have a US state`);
const unused = [...points.keys()].filter((k) => !places.has(k));
if (unused.length) console.warn(`In places.json but not in the books: ${unused.join(", ")}`);
