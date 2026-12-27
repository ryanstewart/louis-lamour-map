import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { feature } from "topojson-client";
import { geoCentroid, geoContains } from "d3-geo";
import statesTopo from "us-atlas/states-10m.json";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "./style.css";
import { loadData, visibleMentions, type Book, type Mention, type MentionType, type Place } from "./data";
import { blank, themes } from "./themes";
import { showFeatureNames } from "./topographic";
import { INK, PAPER, isInk, setupInk } from "./ink";
import { setupRoutes } from "./trails";
import { el } from "./dom";
import { isReporting, openReport } from "./report";

// Below STATE_MAX: state counts. Above it: places. Above COVERS_MIN: covers.
const STATE_MAX = 5.5;
const COVERS_MIN = 8;
const BIG_COVERS_MIN = 10;

maplibregl.setWorkerUrl(workerUrl);
maplibregl.addProtocol("pmtiles", new Protocol().tile);

const states = feature(statesTopo as any, (statesTopo as any).objects.states) as any;
const data = await loadData();
const books = new Map(data.books.map((b) => [b.book_id, b]));
const places = new Map(data.places.map((p) => [p.place_key, p]));
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const select = $<HTMLSelectElement>("theme");
const passing = $<HTMLInputElement>("passing");
const backstory = $<HTMLInputElement>("backstory");
const unplaced = $<HTMLButtonElement>("unplaced");
const search = $<HTMLInputElement>("search");
const panel = $("panel");
const options = $<HTMLDetailsElement>("options");

// Phones start with the options folded away; wider screens always show them.
const phone = window.matchMedia("(max-width: 640px)");
const foldOptions = () => { options.open = !phone.matches; };
foldOptions();
phone.addEventListener("change", foldOptions);

for (const [id, t] of Object.entries(themes)) select.add(new Option(t.label, id));

const status = $("status");
/** Loads a theme's style, or reports the failure and returns undefined. */
async function loadTheme(id: string) {
  try {
    const style = await themes[id].load();
    status.hidden = true;
    return style;
  } catch (err) {
    console.error(err);
    status.textContent = `Could not load the ${themes[id].label} map. Check your connection, or try again.`;
    status.hidden = false;
  }
}

// The URL looks like #map=6.5/37.3/-5.5&theme=road&book=hondo. MapLibre keeps the "map" part up to date.
const hashParams = () => new URLSearchParams(location.hash.slice(1));
function themeFromUrl(): string {
  const id = hashParams().get("theme") ?? "";
  return Object.hasOwn(themes, id) ? id : "frontier";
}
function bookFromUrl(): string | undefined {
  const id = hashParams().get("book") ?? "";
  return books.has(id) ? id : undefined;
}
function saveToUrl(key: "theme" | "book", value?: string) {
  const parts = location.hash.slice(1).split("&").filter((p) => p && !p.startsWith(`${key}=`));
  if (value) parts.push(`${key}=${value}`);
  history.replaceState(history.state, "", `#${parts.join("&")}`);
}
select.value = themeFromUrl();

const map = new maplibregl.Map({
  container: "map",
  style: (await loadTheme(select.value)) ?? blank,
  hash: "map",
  center: [-105, 38],
  zoom: 3.8,
});
map.addControl(new maplibregl.NavigationControl(), "bottom-left");

/** The one book being shown, if any. */
let onlyBook = bookFromUrl();
let searchBefore = "";

let mentions: Mention[] = [];
let byPlace = new Map<string, Mention[]>();
let markers: maplibregl.Marker[] = [];

const unique = (ms: Mention[]): Book[] =>
  [...new Set(ms.map((m) => m.book_id))].map((id) => books.get(id)!).filter(Boolean);

const coverUrl = (id: number) => `https://covers.openlibrary.org/b/id/${id}-M.jpg`;
// Loaded covers are kept, so the ones on the map don't blink when it redraws after a move.
const loadedCovers = new Map<number, HTMLImageElement>();
const failedCovers = new Set<number>();

/** The cover image over a rectangle with initials, which shows while it loads or if there isn't one. */
function cover(book: Book): HTMLElement {
  const box = el("div", "cover", book.title.split(" ").pop()!.slice(0, 2));
  box.title = book.title;
  const id = book.cover;
  if (!id || failedCovers.has(id)) return box;
  const img = document.createElement("img");
  img.alt = "";
  img.decoding = loadedCovers.has(id) ? "sync" : "async";
  img.loading = loadedCovers.has(id) ? "eager" : "lazy"; // a state's panel can list 100 books
  img.onload = () => { img.classList.add("loaded"); loadedCovers.set(id, img); };
  img.onerror = () => { failedCovers.add(id); img.remove(); };
  img.src = coverUrl(id);
  if (img.complete && img.naturalWidth) img.classList.add("loaded");
  box.append(img);
  return box;
}

// Strongest first: this is also the sort order in the panel.
const TYPE_LABELS: Record<MentionType, string> = {
  main: "Main setting", scene: "Scene", backstory: "Backstory", passing: "Passing mention",
};
const TYPE_ORDER = Object.keys(TYPE_LABELS) as MentionType[];
const byStrength = (a: Mention, b: Mention) =>
  TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || b.n_primary - a.n_primary || b.n_scene - a.n_scene;
const hasPoint = (p?: Place): p is Place & { lat: number; lng: number } => p?.lat != null && p.lng != null;
/** Drawn as a dot. Whole states and countries are only counted, in the badges. */
const isDot = (p?: Place): p is Place & { lat: number; lng: number } => hasPoint(p) && !p.whole;

function mentionRow(m: Mention, showPlace: boolean): HTMLElement {
  const row = el("div", "mention", el("span", `tag ${m.type}`, TYPE_LABELS[m.type]));
  const place = places.get(m.place_key);
  const more = m.chapters.length > 5 ? ` +${m.chapters.length - 5}` : "";
  // A place with a point is a button that flies there; the rest are plain text.
  const jump = showPlace && hasPoint(place) ? el("button", "jump", place.name) : undefined;
  if (jump && hasPoint(place)) {
    jump.title = `Show ${place.name} on the map`;
    jump.onclick = () => jumpTo(place);
  }
  const where = el("span", "where", [
    showPlace && !jump && place?.name, showPlace && place?.modern_name && `now ${place.modern_name}`, m.chapters.length && `Ch. ${m.chapters.slice(0, 5).join(", ")}${more}`,
    showPlace && !hasPoint(place) && "no map point",
    place?.matched && "matched by name", place?.approx && "approximate location",
  ].filter(Boolean).join(" · "));
  if (jump) row.append(jump);
  row.append(where);
  if (place) {
    where.title = place.canonical;
    const fix = el("button", "fix", "Fix");
    fix.title = `Report a problem with ${place.name}`;
    fix.setAttribute("aria-label", fix.title);
    fix.onclick = () => openReport(map, panel, place, books.get(m.book_id), () => { panel.hidden = true; renderPanel(); });
    row.append(fix);
  }
  if (m.quote) row.append(el("blockquote", "", m.quote));
  return row;
}

const MENTIONS_SHOWN = 3;

/** What the panel is showing, so it can be redrawn when the filters change. */
let selection: { title: string; subtitle?: string; showPlace: boolean; book?: string; matches: (m: Mention) => boolean } | undefined;

function renderPanel() {
  ring?.remove(); // it marks a place in the old list
  ring = undefined;
  if (!selection || isReporting()) return;
  const { title, subtitle, showPlace, book, matches } = selection;
  const rowsShown = book ? Infinity : MENTIONS_SHOWN;
  const shown = mentions.filter(matches).sort(byStrength);
  const list = unique(shown); // keeps the order, so main settings come first
  const byBook = Map.groupBy(shown, (m) => m.book_id);
  const close = el("button", "close", "×");
  close.setAttribute("aria-label", "Close");
  close.onclick = () => { selection = undefined; panel.hidden = true; ring?.remove(); };
  panel.replaceChildren(close, el("h2", "", book ? title : `${title} (${list.length})`), ...(subtitle ? [el("p", "subtitle", subtitle)] : []), ...list.map((b) => {
    const rows = byBook.get(b.book_id)!;
    const series = b.series ? [el("div", "series", `${b.series}${b.series_no ? ` #${b.series_no}` : ""}`)] : [];
    const name = book ? [] : [el("button", "book-title", b.title)];
    const image = cover(b);
    if (!book) {
      for (const n of [...name, image]) { n.title = `Show only ${b.title}`; n.onclick = () => showBook(b.book_id); }
      image.classList.add("clickable");
    }
    const details = el("div", "details", ...name, ...series,
      ...rows.slice(0, rowsShown).map((m) => mentionRow(m, showPlace)));
    const rest = rows.slice(rowsShown);
    if (rest.length) {
      const more = el("details", "more", el("summary", "", `${rest.length} more`));
      // Built on first open: a state can have hundreds of these.
      more.addEventListener("toggle", () => more.append(...rest.map((m) => mentionRow(m, showPlace))), { once: true });
      details.append(more);
    }
    return el("div", "book", image, details);
  }));
  if (!list.length) panel.append(book ? "No places match the current filters. Try including passing mentions or backstory." : "No books match the current filters.");
  panel.hidden = false;
}

function showState(name: string) {
  selection = { title: name, showPlace: true, matches: (m) => !!places.get(m.place_key)?.states.includes(name) };
  renderPanel();
}

function showCountry(name: string) {
  selection = { title: name, showPlace: true, matches: (m) => places.get(m.place_key)?.country === name };
  renderPanel();
}

function showPlace(id: string) {
  const { name, modern_name } = places.get(id)!;
  selection = { title: name, subtitle: modern_name && `Known today as ${modern_name}`, showPlace: false, matches: (m) => m.place_key === id };
  renderPanel();
}

/** Shows one book's places and hides everything else. */
function showBook(id: string) {
  if (!onlyBook) searchBefore = search.value;
  onlyBook = id;
  search.value = "";
  selectBook(id);
  saveToUrl("book", id);
  applyFilters();
  renderPanel();
  panel.scrollTop = 0;
}
function selectBook(id: string) {
  selection = { title: books.get(id)!.title, showPlace: true, book: id, matches: (m) => m.book_id === id };
}
function showAllBooks(query = searchBefore) {
  onlyBook = undefined;
  search.value = query;
  saveToUrl("book");
  if (selection?.book) { selection = undefined; ring?.remove(); if (!isReporting()) panel.hidden = true; }
  applyFilters();
  renderPanel();
}

/** How much of the map the controls and the panel cover, in pixels. */
function covered() {
  const controls = $("controls"), open = !panel.hidden;
  return phone.matches
    ? { top: controls.offsetHeight + 8, bottom: open ? panel.offsetHeight : 0, left: 0, right: 0 }
    : { top: 0, bottom: 0, left: controls.offsetWidth + 10, right: open ? panel.offsetWidth + 10 : 0 };
}

let ring: maplibregl.Marker | undefined;
/** Flies to a place and rings it, leaving the list open. */
function jumpTo(place: Place & { lat: number; lng: number }) {
  const c = covered();
  ring?.remove();
  ring = undefined;
  if (!place.whole) {
    ring = new maplibregl.Marker({ element: el("div", "ring") }).setLngLat([place.lng, place.lat]).addTo(map);
  }
  map.flyTo({
    center: [place.lng, place.lat],
    zoom: place.whole ? 5 : Math.max(map.getZoom(), 9),
    offset: [(c.left - c.right) / 2, (c.top - c.bottom) / 2], // the middle of the part you can see
    maxDuration: 3000,
  });
}

/** Moves the map to hold all of the book's dots, clear of the panels. */
function fitBook() {
  const bounds = new maplibregl.LngLatBounds();
  for (const key of byPlace.keys()) { const p = places.get(key); if (isDot(p)) bounds.extend([p.lng, p.lat]); }
  if (bounds.isEmpty()) return;
  const c = covered();
  const padding = { top: c.top + 40, bottom: c.bottom + 45, left: c.left + 40, right: c.right + 40 };
  map.fitBounds(bounds, { padding, maxZoom: 10 });
}

// Each place carries a 1 for every book that uses it. A cluster keeps the max per book, so a
// book found at several of its places counts once, and the sum is the number of different books.
const bookFlag = (id: string) => `book:${id}`;
const clusterBooks = Object.fromEntries(data.books.map((b) =>
  [bookFlag(b.book_id), ["max", ["coalesce", ["get", bookFlag(b.book_id)], 0]]]));
const clusterBookCount = ["+", 0, ...data.books.map((b) => ["get", bookFlag(b.book_id)])];

function placeFeatures() {
  const used = new Map<string, Record<string, number>>();
  for (const m of mentions) used.set(m.place_key, { ...used.get(m.place_key), [bookFlag(m.book_id)]: 1 });
  return {
    type: "FeatureCollection" as const,
    features: data.places.filter(isDot).filter((p) => used.has(p.place_key)).map((p) => ({
      type: "Feature" as const,
      properties: { place_key: p.place_key, name: p.name, now: p.modern_name ? `\n(now ${p.modern_name})` : "", approx: !!p.approx, ...used.get(p.place_key) },
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
    })),
  };
}

/** Re-added after every theme change, because setStyle drops custom layers. */
function addOverlays() {
  if (map.getSource("states")) return;
  // The Minimal theme is drawn in ink: exact places are circled dots, approximate ones open circles.
  const inked = isInk(map), brown = inked ? INK : "#7a3b1d", light = inked ? PAPER : "#c79a72", paper = inked ? PAPER : "#fffdf7";
  const font = [inked ? "Arimo" : "Noto Sans Regular"], cluster: any = ["has", "point_count"], approx: any = ["==", ["get", "approx"], true];
  map.addSource("states", { type: "geojson", data: states });
  map.addSource("places", { type: "geojson", data: placeFeatures(), cluster: true, clusterRadius: 45, clusterMaxZoom: COVERS_MIN - 1,
    clusterProperties: clusterBooks });
  map.addLayer({ id: "state-fill", type: "fill", source: "states", maxzoom: STATE_MAX,
    paint: { "fill-color": brown, "fill-opacity": 0 } }, map.getLayer("trail-halo") && "trail-halo"); // shading goes under the trails
  map.addLayer({ id: "state-line", type: "line", source: "states",
    paint: { "line-color": brown, "line-width": 1, "line-opacity": inked ? 0 : 0.5 } });
  map.addLayer({ id: "places", type: "circle", source: "places", minzoom: STATE_MAX,
    paint: { "circle-color": ["case", approx, light, inked ? ["case", cluster, INK, PAPER] : brown] as any, "circle-radius": ["case", cluster, 16, 7],
             // Lighter dot with a dark ring: the location is approximate.
             "circle-stroke-color": ["case", approx, brown, inked ? ["case", cluster, PAPER, INK] : paper] as any, "circle-stroke-width": 2 } });
  if (inked) map.addLayer({ id: "place-centers", type: "circle", source: "places", minzoom: STATE_MAX, filter: ["all", ["!", cluster], ["!", approx]],
    paint: { "circle-color": INK, "circle-radius": 3.5 } });
  // Invisible text on each dot. MapLibre places labels from the top layer down and drops any
  // that collide, so this hides the base map's own label for the same town.
  map.addLayer({ id: "place-label-mask", type: "symbol", source: "places", minzoom: STATE_MAX,
    filter: ["!", ["has", "point_count"]],
    layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 14,
              "text-padding": 6, "text-allow-overlap": true },
    paint: { "text-opacity": 0 } });
  map.addLayer({ id: "place-labels", type: "symbol", source: "places", minzoom: STATE_MAX,
    layout: {
      "text-field": ["case", ["has", "point_count"], ["format", ["to-string", clusterBookCount as any], {}],
        ["format", ["get", "name"], {}, ["get", "now"], { "font-scale": 0.85 }]],
      "text-font": font, "text-size": inked ? 13 : 12,
      "text-offset": ["case", ["has", "point_count"], ["literal", [0, 0]], ["literal", [0, 1.4]]],
    },
    paint: { "text-color": ["case", ["has", "point_count"], inked ? PAPER : "#ffffff", inked ? INK : "#2b2118"],
             "text-halo-color": paper, "text-halo-width": ["case", ["has", "point_count"], 0, 1.5] } });
  applyFilters();
}

/** Where each country's badge goes: the country's own point, or the middle of its places. */
const countryPoints = new Map<string, [number, number]>();
for (const [country, list] of Map.groupBy(data.places.filter(hasPoint).filter((p) => p.country), (p) => p.country!)) {
  const own = list.filter((p) => p.whole && p.name === country);
  const from = own.length ? own : list;
  const mean = (get: (p: (typeof list)[number]) => number) => from.reduce((sum, p) => sum + get(p), 0) / from.length;
  countryPoints.set(country, [mean((p) => p.lng), mean((p) => p.lat)]);
}

let stateBooks = new Map<string, Set<string>>();
let countryBooks = new Map<string, Set<string>>();

/** Recounts everything. Runs when a filter or the theme changes. */
function applyFilters() {
  mentions = visibleMentions(data, { passing: passing.checked, backstory: backstory.checked, query: search.value, book: onlyBook });
  byPlace = Map.groupBy(mentions, (m) => m.place_key);
  stateBooks = new Map();
  countryBooks = new Map();
  const add = (map: Map<string, Set<string>>, key: string, book: string) =>
    map.set(key, (map.get(key) ?? new Set()).add(book));
  for (const m of mentions) {
    const p = places.get(m.place_key);
    p?.states.forEach((state) => add(stateBooks, state, m.book_id));
    if (p?.country) add(countryBooks, p.country, m.book_id);
  }
  const missing = [...byPlace.keys()].filter((k) => !hasPoint(places.get(k))).length;
  unplaced.textContent = `Places with no map point (${missing.toLocaleString()})`;

  $("only-book").hidden = !onlyBook;
  if (onlyBook) {
    const dots = [...byPlace.keys()].filter((k) => isDot(places.get(k))).length;
    $("only-title").textContent = `Only ${books.get(onlyBook)!.title}`;
    $("only-count").textContent = `${dots} ${dots === 1 ? "place" : "places"} on the map`;
    $<HTMLButtonElement>("only-fit").disabled = !dots;
  }

  const source = map.getSource("places") as GeoJSONSource | undefined;
  if (source) {
    // For one book, draw every place at every zoom: a cluster could only ever say "1".
    source.setClusterOptions({ cluster: !onlyBook, clusterRadius: 45, clusterMaxZoom: COVERS_MIN - 1 });
    source.setData(placeFeatures());
    for (const id of ["places", "place-centers", "place-label-mask", "place-labels"]) if (map.getLayer(id)) map.setLayerZoomRange(id, onlyBook ? 0 : STATE_MAX, 24);
  }
  if (map.getLayer("state-fill")) {
    // Shade relative to the busiest state, so the differences stay visible at any count.
    const most = Math.max(1, ...[...stateBooks.values()].map((b) => b.size));
    const steps = [...stateBooks].flatMap(([name, b]) => [name, isInk(map) ? (onlyBook ? 0.06 : 0) : onlyBook ? 0.2 : 0.1 + 0.5 * (b.size / most)]);
    map.setPaintProperty("state-fill", "fill-opacity", (steps.length ? ["match", ["get", "name"], ...steps, 0] : 0) as any);
  }
  drawMarkers();
  drawTitle();
}

function addMarker(element: HTMLElement, at: [number, number], onclick: () => void, options = {}) {
  element.onclick = onclick;
  markers.push(new maplibregl.Marker({ element, ...options }).setLngLat(at).addTo(map));
}

/** Badges when zoomed out, covers when zoomed in. Runs after every move. */
function drawMarkers() {
  markers.forEach((m) => m.remove());
  markers = [];
  const zoom = map.getZoom();
  map.getContainer().classList.toggle("close-up", zoom >= BIG_COVERS_MIN);
  if (onlyBook) return; // the dots say it all: every badge would be 1 and every cover the same
  if (zoom < STATE_MAX) {
    for (const [country, b] of countryBooks) {
      addMarker(el("div", "count abroad", String(b.size)), countryPoints.get(country)!, () => showCountry(country));
    }
    for (const f of states.features) {
      const b = stateBooks.get(f.properties.name);
      if (b) addMarker(el("div", "count", String(b.size)), geoCentroid(f), () => showState(f.properties.name));
    }
  }
  if (zoom < COVERS_MIN) return;
  const bounds = map.getBounds();
  for (const [key, list] of byPlace) {
    const p = places.get(key);
    if (!isDot(p) || !bounds.contains([p.lng, p.lat])) continue;
    const covers = unique(list).slice(0, 3).map((b) => {
      const c = cover(b);
      c.title = `Show only ${b.title}`;
      c.onclick = (e) => { e.stopPropagation(); showBook(b.book_id); };
      return c;
    });
    addMarker(el("div", "stack", ...covers), [p.lng, p.lat], () => showPlace(key),
      { anchor: "bottom", offset: [0, -10] });
  }
}

/** The Minimal theme's title: the book being shown, or the state in the middle of the map. */
const drawTitle = setupInk(map, () => {
  if (onlyBook) return books.get(onlyBook)!.title;
  const { lng, lat } = map.getCenter();
  return (map.getZoom() >= STATE_MAX && states.features.find((f: any) => geoContains(f, [lng, lat]))?.properties.name) || "Louis L'Amour Country";
});
map.on("style.load", addOverlays);
showFeatureNames(map);
setupRoutes(map, $<HTMLDetailsElement>("trail-legend"), isReporting);
map.on("moveend", drawMarkers);
map.on("click", "places", async (e) => {
  if (isReporting()) return; // the click is choosing a spot
  const f = e.features![0] as any;
  if (f.properties.cluster) {
    const zoom = await (map.getSource("places") as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id);
    map.easeTo({ center: f.geometry.coordinates, zoom });
    return;
  }
  showPlace(f.properties.place_key);
});

async function switchTheme() {
  const id = select.value;
  const style = await loadTheme(id);
  // Skip if another theme was picked while this one was loading.
  if (!style || select.value !== id) return;
  map.setStyle(style, { diff: false });
  saveToUrl("theme", id);
}
select.onchange = switchTheme;
// Back, forward, or a link pasted into this tab.
window.addEventListener("hashchange", () => {
  const book = bookFromUrl();
  if (book !== onlyBook) book ? showBook(book) : showAllBooks();
  if (themeFromUrl() === select.value) return;
  select.value = themeFromUrl();
  switchTheme();
});
unplaced.onclick = () => {
  foldOptions();
  selection = { title: "No map point", showPlace: true, matches: (m) => !hasPoint(places.get(m.place_key)) };
  renderPanel();
};
passing.onchange = backstory.onchange = () => { applyFilters(); renderPanel(); };
search.oninput = () => {
  if (onlyBook) return showAllBooks(search.value); // a new search is over all books
  applyFilters();
  renderPanel();
};
$("only-clear").onclick = () => showAllBooks();
$("only-fit").onclick = fitBook;
if (map.isStyleLoaded()) addOverlays();
if (onlyBook) { selectBook(onlyBook); applyFilters(); renderPanel(); }
