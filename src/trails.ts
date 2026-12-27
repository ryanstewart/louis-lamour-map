// The Historic Trails and Exploration themes: the Terrain map with routes drawn over it.
// scripts/build-trails.mjs and build-expeditions.mjs make the route files. Each loads only when its theme is opened.
import * as maplibregl from "maplibre-gl";
import type { FilterSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import { el } from "./dom";
import { EXPEDITIONS } from "./expeditions";

export interface Route {
  id: string; name: string; years: string; color: string; about: string;
  /** Sideways shift in line widths, for trails that share a road. The Platte River road carried four of these. */
  shift?: number;
  /** Heading in the legend. */
  group?: string;
}
const TRAILS: Route[] = [
  { id: "oregon", name: "Oregon Trail", years: "1840s–1860s", color: "#1f7a3d", about: "Wagon road from Missouri to Oregon's Willamette Valley." },
  { id: "california", name: "California Trail", years: "1840s–1860s", color: "#d98200", shift: 1, about: "Split from the Oregon Trail toward the California gold fields, with many cutoffs." },
  { id: "mormon", name: "Mormon Trail", years: "1846–1869", color: "#3667c9", shift: -1, about: "From Nauvoo, Illinois, to the Salt Lake Valley." },
  { id: "pony-express", name: "Pony Express", years: "1860–1861", color: "#c2272d", shift: 2, about: "Mail by relay riders from St. Joseph, Missouri, to Sacramento, California." },
  { id: "santa-fe", name: "Santa Fe Trail", years: "1821–1880", color: "#8e2f8f", about: "Trade road from Missouri to Santa Fe. One branch crossed Raton Pass, the other the Cimarron desert." },
  { id: "old-spanish", name: "Old Spanish Trail", years: "1829–1848", color: "#b0531c", about: "Pack-mule route from Santa Fe to Los Angeles." },
  { id: "butterfield", name: "Butterfield Overland Mail", years: "1858–1861", color: "#0b7f86", about: "Stagecoach mail from St. Louis and Memphis to San Francisco, by way of Texas and Arizona." },
  { id: "chisholm", name: "Chisholm Trail", years: "1867–1880s", color: "#7a1f2b", about: "Cattle trail from Texas to the Kansas railheads." },
  { id: "western", name: "Great Western Trail", years: "1874–1890s", color: "#5b4bb5", about: "Cattle trail from Texas past Dodge City to Nebraska and beyond." },
  { id: "goodnight-loving", name: "Goodnight-Loving Trail", years: "from 1866", color: "#a03a00", about: "Cattle trail up the Pecos River to Fort Sumner, Colorado and Wyoming." },
  { id: "bozeman", name: "Bozeman Trail", years: "1863–1868", color: "#12577a", about: "Shortcut to the Montana gold fields through Lakota, Cheyenne and Crow country." },
  { id: "lewis-clark", name: "Lewis and Clark", years: "1803–1806", color: "#2c8a77", about: "The Corps of Discovery's route to the Pacific and back." },
  { id: "camino-adentro", name: "Camino Real de Tierra Adentro", years: "1598–1880s", color: "#a8780a", about: "Royal road from Mexico City to Santa Fe. Only the part in the US is shown." },
  { id: "camino-tejas", name: "Camino Real de los Tejas", years: "1680s–1840s", color: "#a34a78", about: "Spanish roads across Texas to Louisiana." },
  { id: "anza", name: "Anza Expedition", years: "1775–1776", color: "#6c7a14", about: "Colonists led by Juan Bautista de Anza from Sonora to San Francisco Bay." },
  { id: "trail-of-tears", name: "Trail of Tears", years: "1838–1839", color: "#4d4d4d", about: "The forced removal of the Cherokee to Indian Territory, now Oklahoma." },
  { id: "alternates", name: "Cutoffs and side trails", years: "1840s–1860s", color: "#7d6a4f", about: "A branch or alternate route of the Oregon, California, Mormon and Pony Express trails." },
];
interface RouteSet { title: string; file: string; routes: Route[]; dashed: (id: string) => boolean; note: string; credit: string; hidden: Set<string> }
const SETS: Record<string, RouteSet> = {
  trails: { title: "Trails", file: "trails.json", routes: TRAILS, dashed: (id) => id === "goodnight-loving" || id === "bozeman", hidden: new Set(),
    note: "Dashed: approximate, drawn through known forts and crossings.", credit: "Trail routes: National Park Service" },
  exploration: { title: "Expeditions", file: "expeditions.json", routes: EXPEDITIONS, dashed: (id) => id !== "lewis-clark" && id !== "anza", hidden: new Set(),
    note: "Dashed: approximate, drawn between known or likely stops.", credit: "Lewis and Clark, Anza routes: National Park Service" },
};

/** Picks a value for each route, for use in a style expression. */
const each = (set: RouteSet, get: (t: Route) => string | number, other: string | number) => ["match", ["get", "trail"], ...set.routes.flatMap((t) => [t.id, get(t)]), other] as any;
const visible = (set: RouteSet, extra?: FilterSpecification): FilterSpecification =>
  ["all", ["!", ["in", ["get", "trail"], ["literal", [...set.hidden]]]], ...(extra ? [extra] : [])] as any;

const APPROX: FilterSpecification = ["==", ["get", "approx"], true];
const MAPPED: FilterSpecification = ["!=", ["get", "approx"], true];
const FILTERS: Record<string, FilterSpecification | undefined> = { "trail-halo": undefined, "trail-lines": MAPPED, "trail-lines-approx": APPROX, "trail-names": undefined, "trail-names-far": undefined, "trail-hit": undefined };

/** Line width at each zoom. Cutoffs are thinner than the main trails. */
const widths = (scale: number, extra = 0) => ["interpolate", ["linear"], ["zoom"],
  ...[[3, 1.6], [6, 2.4], [10, 3.6], [14, 5]].flatMap(([zoom, w]) => [zoom, ["*", scale, ["case", ["==", ["get", "trail"], "alternates"], w * 0.6 + extra, w + extra]]])] as any;
const shifts = (set: RouteSet) => ["interpolate", ["linear"], ["zoom"], ...[[3, 1.6], [6, 2.6], [10, 4], [14, 5.5]].flatMap(([zoom, w]) => [zoom, ["*", w, each(set, (t) => t.shift ?? 0, 0)]])] as any;

/** Adds one set of routes to a map style. The style remembers which, so the legend can match. */
export function withRoutes(id: "trails" | "exploration", style: StyleSpecification): StyleSpecification {
  const set = SETS[id];
  const line = (layer: string, paint: object): LayerSpecification => ({ id: layer, type: "line", source: "trails", filter: visible(set, FILTERS[layer]),
    layout: { "line-join": "round", "line-cap": layer === "trail-lines-approx" ? "butt" : "round" }, paint: { "line-offset": shifts(set), ...paint } }) as LayerSpecification;
  const lines = [
    line("trail-halo", { "line-color": "#fffaf0", "line-width": widths(1, 1.8), "line-opacity": 0.7 }),
    line("trail-lines", { "line-color": each(set, (t) => t.color, "#333333"), "line-width": widths(1) }),
    line("trail-lines-approx", { "line-color": each(set, (t) => t.color, "#333333"), "line-width": widths(1), "line-dasharray": [2.5, 1.5] }),
    line("trail-hit", { "line-width": 14, "line-opacity": 0 }), // a wide invisible line, so a trail is easy to click
  ];
  // Trails that share a road get their names on different sides of it.
  const besides = ["match", ["get", "trail"], "pony-express", ["literal", [0, -1.2]], "california", ["literal", [0, -2.4]], "mormon", ["literal", [0, 2.4]], ["literal", [0, 1.2]]] as any;
  const names: LayerSpecification = { id: "trail-names", type: "symbol", source: "trails", minzoom: 7, filter: visible(set),
    layout: {
      "symbol-placement": "line", "symbol-spacing": 320, "text-max-angle": 120, "text-padding": 4,
      "text-field": ["coalesce", ["get", "name"], each(set, (t) => t.name, "")], "text-font": ["Noto Sans Bold"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 5, 10.5, 12, 13], "text-offset": besides,
    },
    paint: { "text-color": each(set, (t) => t.color, "#333333"), "text-halo-color": "#fffaf0", "text-halo-width": 1.6 } };

  // Zoomed out, trails are too crooked to write along, so names sit level on them. Cutoffs wait until zoom 7.
  const far = structuredClone(names) as any;
  Object.assign(far, { id: "trail-names-far", minzoom: 3, maxzoom: 7 });
  Object.assign(far.layout, { "text-rotation-alignment": "viewport", "text-max-angle": 100000, "symbol-spacing": 400, "text-offset": [0, 0], "text-max-width": 9,
    "text-size": 10.5, "text-field": each(set, (t) => (t.id === "alternates" ? "" : t.name), "") });

  const layers = [...style.layers];
  const firstLabel = layers.findIndex((l) => l.type === "symbol");
  layers.splice(firstLabel < 0 ? layers.length : firstLabel, 0, ...lines);
  layers.push(names, far); // on top, so trail names win when labels collide
  return { ...style, metadata: { ...(style.metadata as object), routes: id }, layers, sources: { ...style.sources,
    trails: { type: "geojson", data: new URL(`${import.meta.env.BASE_URL}data/${set.file}`, location.href).href, tolerance: 0.2, attribution: set.credit } } };
}

/** The legend, with a checkbox for each route, and a popup when a route is clicked. */
export function setupRoutes(map: maplibregl.Map, legend: HTMLDetailsElement, isBusy: () => boolean) {
  let set: RouteSet | undefined;
  const problem = el("p", "trail-problem", "The routes didn't load. Refresh the page to try again.");

  function drawLegend(set: RouteSet) {
    const { hidden } = set;
    const apply = () => { for (const [id, extra] of Object.entries(FILTERS)) if (map.getLayer(id)) map.setFilter(id, visible(set, extra)); };
    const rows: HTMLElement[] = [];
    const boxes: { id: string; box: HTMLInputElement; heading?: HTMLInputElement }[] = [];
    const headings = new Map<string, HTMLInputElement>();
    /** Ticks each box to match what's shown. A heading is half-ticked when only some of its routes are. */
    const sync = () => {
      for (const { id, box } of boxes) box.checked = !hidden.has(id);
      for (const heading of headings.values()) {
        const mine = boxes.filter((b) => b.heading === heading), shown = mine.filter((b) => b.box.checked).length;
        heading.checked = shown === mine.length;
        heading.indeterminate = shown > 0 && shown < mine.length;
      }
    };
    const show = (ids: string[], on: boolean) => { for (const id of ids) on ? hidden.delete(id) : hidden.add(id); sync(); apply(); };
    const checkbox = (onchange: (on: boolean) => void) => {
      const box = el("input", "");
      box.type = "checkbox";
      box.onchange = () => onchange(box.checked);
      return box;
    };
    for (const t of set.routes) {
      if (t.group && !headings.has(t.group)) {
        const heading = checkbox((on) => show(set.routes.filter((r) => r.group === t.group).map((r) => r.id), on));
        headings.set(t.group, heading);
        rows.push(el("label", "trail-row trail-group", heading, t.group));
      }
      const swatch = el("span", set.dashed(t.id) ? "swatch dashed" : "swatch");
      swatch.style.setProperty("--trail", t.color);
      const box = checkbox((on) => show([t.id], on));
      boxes.push({ id: t.id, box, heading: t.group ? headings.get(t.group) : undefined });
      rows.push(el("label", "trail-row", box, swatch, t.name));
    }
    const all = el("button", "", "Show all"), none = el("button", "", "Hide all");
    all.type = none.type = "button";
    all.onclick = () => show(set.routes.map((t) => t.id), true);
    none.onclick = () => show(set.routes.map((t) => t.id), false);
    legend.replaceChildren(el("summary", "", set.title), problem, el("div", "trail-buttons", all, none), el("div", "trail-list", ...rows), el("p", "credit", set.note));
    sync();
  }

  const refresh = () => {
    set = SETS[(map.getStyle()?.metadata as { routes?: string } | undefined)?.routes ?? ""];
    legend.hidden = !set;
    problem.hidden = true;
    if (set) drawLegend(set);
  };
  map.on("style.load", refresh);
  if (map.isStyleLoaded()) refresh(); else legend.hidden = true;
  map.on("error", (e) => {
    if ((e as { sourceId?: string }).sourceId !== "trails") return;
    problem.hidden = false;
    legend.open = true;
  });
  map.on("sourcedata", (e) => { if (e.sourceId === "trails" && e.isSourceLoaded) problem.hidden = true; });

  let popup: maplibregl.Popup | undefined;
  map.on("style.load", () => popup?.remove());
  map.on("click", "trail-hit", (e) => {
    if (isBusy() || (map.getLayer("places") && map.queryRenderedFeatures(e.point, { layers: ["places"] }).length)) return; // a book's place wins
    const seen = new Map(e.features!.map((f) => [f.properties.name ?? f.properties.trail, f.properties]));
    const rows = [...seen.values()].flatMap((p) => {
      const t = set?.routes.find((r) => r.id === p.trail);
      if (!t) return [];
      const title = el("strong", "", p.name ?? t.name);
      title.style.color = t.color;
      return [el("div", "trail-info", title, el("span", "where", t.years), el("p", "", t.about), ...(p.approx ? [el("p", "hint", "Approximate route.")] : []))];
    });
    popup?.remove();
    // Next to the controls, open to the right so they don't cover it. (On phones they're along the top instead.)
    const controls = document.getElementById("controls")!.getBoundingClientRect();
    const beside = window.innerWidth > 640 && e.point.x < controls.right + 140 && e.point.x > controls.right - 20;
    popup = new maplibregl.Popup({ maxWidth: "260px", ...(beside && { anchor: "left" as const }) }).setLngLat(e.lngLat).setDOMContent(el("div", "trail-popup", ...rows)).addTo(map);
  });
  const pointer = (cursor: string) => () => { if (!isBusy()) map.getCanvas().style.cursor = cursor; };
  map.on("mouseenter", "trail-hit", pointer("pointer"));
  map.on("mouseleave", "trail-hit", pointer(""));
}
