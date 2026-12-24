import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { feature } from "topojson-client";
import { geoCentroid } from "d3-geo";
import statesTopo from "us-atlas/states-10m.json";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "./style.css";
import { loadData, visibleMentions, type Book, type Mention } from "./data";
import { blank, themes } from "./themes";

// Below STATE_MAX: state counts. Above it: places. Above COVERS_MIN: covers.
const STATE_MAX = 5.5;
const COVERS_MIN = 8;

maplibregl.setWorkerUrl(workerUrl);
maplibregl.addProtocol("pmtiles", new Protocol().tile);

const states = feature(statesTopo as any, (statesTopo as any).objects.states) as any;
const data = await loadData();
const books = new Map(data.books.map((b) => [b.book_id, b]));
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const select = $<HTMLSelectElement>("theme");
const passing = $<HTMLInputElement>("passing");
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

const map = new maplibregl.Map({
  container: "map",
  style: (await loadTheme("frontier")) ?? blank,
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

function showPanel(title: string, list: Book[]) {
  const heading = document.createElement("h2");
  heading.textContent = `${title} (${list.length})`;
  panel.replaceChildren(heading, ...list.map((b) => {
    const row = document.createElement("div");
    row.className = "book";
    const name = document.createElement("span");
    name.textContent = b.title;
    row.append(cover(b), name);
    return row;
  }));
  panel.hidden = false;
}

const inState = (name: string) => {
  const ids = new Set(data.places.filter((p) => p.state === name).map((p) => p.place_id));
  return unique(mentions.filter((m) => ids.has(m.place_id)));
};

function placeFeatures() {
  const used = new Set(mentions.map((m) => m.place_id));
  return {
    type: "FeatureCollection" as const,
    features: data.places.filter((p) => used.has(p.place_id)).map((p) => ({
      type: "Feature" as const,
      properties: { place_id: p.place_id, name: p.name },
      geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
    })),
  };
}

/** Re-added after every theme change, because setStyle drops custom layers. */
function addOverlays() {
  if (map.getSource("states")) return;
  map.addSource("states", { type: "geojson", data: states });
  map.addSource("places", { type: "geojson", data: placeFeatures(), cluster: true, clusterRadius: 45, clusterMaxZoom: COVERS_MIN - 1 });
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
      "text-field": ["case", ["has", "point_count"], ["to-string", ["get", "point_count"]], ["get", "name"]],
      "text-font": ["Noto Sans Regular"], "text-size": 12,
      "text-offset": ["case", ["has", "point_count"], ["literal", [0, 0]], ["literal", [0, 1.4]]],
    },
    paint: { "text-color": ["case", ["has", "point_count"], "#ffffff", "#2b2118"],
             "text-halo-color": "#fffdf7", "text-halo-width": ["case", ["has", "point_count"], 0, 1.5] } });
  render();
}

function render() {
  mentions = visibleMentions(data, passing.checked, search.value);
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
    el.onclick = () => showPanel(name, list);
    markers.push(new maplibregl.Marker({ element: el }).setLngLat(geoCentroid(f)).addTo(map));
  }
  if (map.getLayer("state-fill")) {
    map.setPaintProperty("state-fill", "fill-opacity", (opacity.length > 2 ? [...opacity, 0] : 0) as any);
  }

  if (zoom < COVERS_MIN) return;
  for (const p of data.places) {
    const list = unique(mentions.filter((m) => m.place_id === p.place_id));
    if (!list.length || !map.getBounds().contains([p.lon, p.lat])) continue;
    const el = document.createElement("div");
    el.className = "stack";
    el.append(...list.slice(0, 3).map(cover));
    el.onclick = () => showPanel(p.name, list);
    markers.push(new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -10] }).setLngLat([p.lon, p.lat]).addTo(map));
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
  showPanel(f.properties.name, unique(mentions.filter((m) => m.place_id === f.properties.place_id)));
});

select.onchange = async () => {
  const id = select.value;
  const style = await loadTheme(id);
  // Skip if another theme was picked while this one was loading.
  if (style && select.value === id) map.setStyle(style, { diff: false });
};
passing.onchange = render;
search.oninput = render;
if (map.isStyleLoaded()) addOverlays();
