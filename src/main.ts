import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { feature } from "topojson-client";
import { geoCentroid } from "d3-geo";
import statesTopo from "us-atlas/states-10m.json";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "./style.css";
import { loadData, visibleMentions, type Book, type Mention, type MentionType, type Place } from "./data";
import { blank, themes } from "./themes";

// Below STATE_MAX: state counts. Above it: places. Above COVERS_MIN: covers.
const STATE_MAX = 5.5;
const COVERS_MIN = 8;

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

for (const [id, t] of Object.entries(themes)) {
  const option = new Option(t.label, id);
  option.disabled = !!t.disabled;
  select.add(option);
}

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

// The URL looks like #map=6.5/37.3/-5.5&theme=road. MapLibre keeps the "map" part up to date.
const hashParams = () => new URLSearchParams(location.hash.slice(1));
function themeFromUrl(): string {
  const id = hashParams().get("theme") ?? "";
  return Object.hasOwn(themes, id) && !themes[id].disabled ? id : "frontier";
}
function saveTheme(id: string) {
  const parts = location.hash.slice(1).split("&").filter((p) => p && !p.startsWith("theme="));
  history.replaceState(history.state, "", `#${[...parts, `theme=${id}`].join("&")}`);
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

let mentions: Mention[] = [];
let markers: maplibregl.Marker[] = [];

const unique = (ms: Mention[]): Book[] =>
  [...new Set(ms.map((m) => m.book_id))].map((id) => books.get(id)!).filter(Boolean);

function cover(book: Book): HTMLElement {
  if (book.cover) {
    const img = document.createElement("img");
    img.className = "cover";
    img.src = book.cover;
    img.alt = book.title;
    return img;
  }
  const div = document.createElement("div");
  div.className = "cover";
  div.textContent = book.title.split(" ").pop()!.slice(0, 2);
  div.title = book.title;
  return div;
}

// Strongest first: this is also the sort order in the panel.
const TYPE_LABELS: Record<MentionType, string> = {
  main: "Main setting", scene: "Scene", backstory: "Backstory", passing: "Passing mention",
};
const TYPE_ORDER = Object.keys(TYPE_LABELS) as MentionType[];
const byStrength = (a: Mention, b: Mention) =>
  TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || b.n_primary - a.n_primary || b.n_scene - a.n_scene;
const hasPoint = (p?: Place): p is Place & { lat: number; lng: number } => p?.lat != null && p.lng != null;

function el(tag: string, className: string, ...children: (Node | string)[]): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

function mentionRow(m: Mention, showPlace: boolean): HTMLElement {
  const row = el("div", "mention", el("span", `tag ${m.type}`, TYPE_LABELS[m.type]));
  const place = places.get(m.place_key);
  const more = m.chapters.length > 5 ? ` +${m.chapters.length - 5}` : "";
  const where = el("span", "where", [
    showPlace && place?.name, m.chapters.length && `Ch. ${m.chapters.slice(0, 5).join(", ")}${more}`,
    showPlace && !hasPoint(place) && "no map point",
  ].filter(Boolean).join(" · "));
  if (place) where.title = place.canonical;
  row.append(where);
  if (m.quote) row.append(el("blockquote", "", m.quote));
  return row;
}

/** What the panel is showing, so it can be redrawn when the filters change. */
let selection: { title: string; showPlace: boolean; matches: (m: Mention) => boolean } | undefined;

function renderPanel() {
  if (!selection) return;
  const { title, showPlace, matches } = selection;
  const shown = mentions.filter(matches).sort(byStrength);
  const list = unique(shown); // keeps the order, so main settings come first
  panel.replaceChildren(el("h2", "", `${title} (${list.length})`), ...list.map((b) =>
    el("div", "book", cover(b), el("div", "details", el("strong", "", b.title),
      ...shown.filter((m) => m.book_id === b.book_id).map((m) => mentionRow(m, showPlace))))));
  if (!list.length) panel.append("No books match the current filters.");
  panel.hidden = false;
}

function showState(name: string) {
  selection = { title: name, showPlace: true, matches: (m) => !!places.get(m.place_key)?.states.includes(name) };
  renderPanel();
}

function showPlace(id: string) {
  selection = { title: places.get(id)!.name, showPlace: false, matches: (m) => m.place_key === id };
  renderPanel();
}

const inState = (name: string) => {
  return unique(mentions.filter((m) => places.get(m.place_key)?.states.includes(name)));
};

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
    features: data.places.filter(hasPoint).filter((p) => used.has(p.place_key)).map((p) => ({
      type: "Feature" as const,
      properties: { place_key: p.place_key, name: p.name, ...used.get(p.place_key) },
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
    })),
  };
}

/** Re-added after every theme change, because setStyle drops custom layers. */
function addOverlays() {
  if (map.getSource("states")) return;
  map.addSource("states", { type: "geojson", data: states });
  map.addSource("places", { type: "geojson", data: placeFeatures(), cluster: true, clusterRadius: 45, clusterMaxZoom: COVERS_MIN - 1,
    clusterProperties: clusterBooks });
  map.addLayer({ id: "state-fill", type: "fill", source: "states", maxzoom: STATE_MAX,
    paint: { "fill-color": "#7a3b1d", "fill-opacity": 0 } });
  map.addLayer({ id: "state-line", type: "line", source: "states",
    paint: { "line-color": "#7a3b1d", "line-width": 1, "line-opacity": 0.5 } });
  map.addLayer({ id: "places", type: "circle", source: "places", minzoom: STATE_MAX,
    paint: { "circle-color": "#7a3b1d", "circle-radius": ["case", ["has", "point_count"], 16, 7],
             "circle-stroke-color": "#fffdf7", "circle-stroke-width": 2 } });
  // Invisible text on each dot. MapLibre places labels from the top layer down and drops any
  // that collide, so this hides the base map's own label for the same town.
  map.addLayer({ id: "place-label-mask", type: "symbol", source: "places", minzoom: STATE_MAX,
    filter: ["!", ["has", "point_count"]],
    layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 14,
              "text-padding": 6, "text-allow-overlap": true },
    paint: { "text-opacity": 0 } });
  map.addLayer({ id: "place-labels", type: "symbol", source: "places", minzoom: STATE_MAX,
    layout: {
      "text-field": ["case", ["has", "point_count"], ["to-string", clusterBookCount as any], ["get", "name"]],
      "text-font": ["Noto Sans Regular"], "text-size": 12,
      "text-offset": ["case", ["has", "point_count"], ["literal", [0, 0]], ["literal", [0, 1.4]]],
    },
    paint: { "text-color": ["case", ["has", "point_count"], "#ffffff", "#2b2118"],
             "text-halo-color": "#fffdf7", "text-halo-width": ["case", ["has", "point_count"], 0, 1.5] } });
  render();
}

function render() {
  mentions = visibleMentions(data, { passing: passing.checked, backstory: backstory.checked, query: search.value });
  const missing = new Set(mentions.map((m) => m.place_key).filter((k) => !hasPoint(places.get(k))));
  unplaced.textContent = `Places with no map point (${missing.size})`;
  (map.getSource("places") as GeoJSONSource | undefined)?.setData(placeFeatures());

  markers.forEach((m) => m.remove());
  markers = [];
  const zoom = map.getZoom();
  const opacity: any[] = ["match", ["get", "name"]];

  for (const f of states.features) {
    const name: string = f.properties.name;
    const list = inState(name);
    if (!list.length) continue;
    opacity.push(name, Math.min(0.15 + list.length * 0.1, 0.6));
    if (zoom >= STATE_MAX) continue;
    const el = document.createElement("div");
    el.className = "count";
    el.textContent = String(list.length);
    el.onclick = () => showState(name);
    markers.push(new maplibregl.Marker({ element: el }).setLngLat(geoCentroid(f)).addTo(map));
  }
  if (map.getLayer("state-fill")) {
    map.setPaintProperty("state-fill", "fill-opacity", (opacity.length > 2 ? [...opacity, 0] : 0) as any);
  }

  if (zoom < COVERS_MIN) return;
  for (const p of data.places.filter(hasPoint)) {
    const list = unique(mentions.filter((m) => m.place_key === p.place_key));
    if (!list.length || !map.getBounds().contains([p.lng, p.lat])) continue;
    const el = document.createElement("div");
    el.className = "stack";
    el.append(...list.slice(0, 3).map(cover));
    el.onclick = () => showPlace(p.place_key);
    markers.push(new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -10] }).setLngLat([p.lng, p.lat]).addTo(map));
  }
}

map.on("style.load", addOverlays);
map.on("moveend", render);
map.on("click", "places", async (e) => {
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
  saveTheme(id);
}
select.onchange = switchTheme;
// Back, forward, or a link pasted into this tab.
window.addEventListener("hashchange", () => {
  if (themeFromUrl() === select.value) return;
  select.value = themeFromUrl();
  switchTheme();
});
unplaced.onclick = () => {
  selection = { title: "No map point", showPlace: true, matches: (m) => !hasPoint(places.get(m.place_key)) };
  renderPanel();
};
passing.onchange = backstory.onchange = search.oninput = () => { render(); renderPanel(); };
if (map.isStyleLoaded()) addOverlays();
