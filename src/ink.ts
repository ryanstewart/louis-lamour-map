// The Minimal theme: black ink on cream paper, after the maps Alan and William McKnight drew for L'Amour's books.
// Nothing is filled with color. Shape comes from line alone:
//
//   Zoomed out    mountains brushed in with ink (hill shading, with the paper as its light side)
//   Zoom 7 on     contour lines all of one weight, every 2,000 ft at first and every 40 ft by zoom 14
//   Always        rivers drawn heavier than contours, dash-dot borders, and names in the maps' own way:
//                 spaced serif capitals for states, slanted capitals for ranges, circled dots for towns
//
// Modern roads are left out, as they are in the books. The frame and title box are ordinary HTML over the map.
import type * as maplibregl from "maplibre-gl";
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import sans from "@fontsource/arimo/files/arimo-latin-400-normal.woff2?url";
import sansMore from "@fontsource/arimo/files/arimo-latin-ext-400-normal.woff2?url";
import italic from "@fontsource/arimo/files/arimo-latin-400-italic.woff2?url";
import italicMore from "@fontsource/arimo/files/arimo-latin-ext-400-italic.woff2?url";
import serif from "@fontsource/tinos/files/tinos-latin-700-normal.woff2?url";
import serifMore from "@fontsource/tinos/files/tinos-latin-ext-700-normal.woff2?url";
import "@fontsource/tinos/latin-700.css"; // the same serif for the title box
import { DEM_CREDIT, DEM_MAX, DEM_TILES, FEET, contourSource } from "./topographic";
import { el } from "./dom";

export const INK = "#1c1a17", PAPER = "#f6f1e4";
const SANS = "Arimo", ITALIC = "Arimo Italic", SERIF = "Tinos Bold";

/** Feet between contour lines at each zoom. */
const INTERVALS: Record<number, number> = { 7: 2000, 8: 1000, 9: 500, 10: 500, 11: 200, 12: 200, 13: 100, 14: 40 };
const FIRST = 7, LAST = 14;

const absolute = (url: string) => new URL(url, location.href).href;
// A font file covers only some letters, so each name lists two.
const LATIN = ["U+0-FF", "U+131", "U+152-153", "U+2000-206F", "U+2122"], MORE = ["U+100-130", "U+132-151", "U+154-2BA", "U+1E00-1EFF"];
const font = (main: string, more: string) => [{ url: absolute(main), "unicode-range": LATIN }, { url: absolute(more), "unicode-range": MORE }];

const name: ExpressionSpecification = ["coalesce", ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
const caps: ExpressionSpecification = ["upcase", name];
const byZoom = (...stops: number[]) => ["interpolate", ["linear"], ["zoom"], ...stops] as any;
const PEN = { "text-color": INK, "text-halo-color": PAPER, "text-halo-width": 1.6 };

export async function ink(): Promise<StyleSpecification> {
  const contours = await contourSource().catch((err) => { console.error(err); return undefined; });
  const tiles = (id: string, type: "line" | "fill" | "symbol", layer: string, rest: object) =>
    ({ id, type, source: "openmaptiles", "source-layer": layer, ...rest }) as LayerSpecification;
  const place = (cls: string): any => ["==", ["get", "class"], cls];
  const town = (id: string, filter: any, minzoom: number, size: any) => tiles(id, "symbol", "place", { minzoom, filter,
    layout: { "text-field": name, "text-font": [SANS], "text-size": size, "icon-image": "ink-town", "text-anchor": "left", "text-offset": [0.7, 0], "text-max-width": 9,
      "text-padding": 4, "symbol-sort-key": ["coalesce", ["get", "rank"], 99] }, paint: PEN });

  const layers: LayerSpecification[] = [
    { id: "background", type: "background", paint: { "background-color": PAPER } },
    { id: "brush", type: "hillshade", source: "dem", maxzoom: 8.5,
      paint: { "hillshade-shadow-color": INK, "hillshade-highlight-color": PAPER, "hillshade-accent-color": INK, "hillshade-exaggeration": byZoom(3, 0.5, 6, 0.65, 7.2, 0.5, 8.5, 0) } },
    ...(contours ? [{ id: "contours", type: "line", source: "contours", "source-layer": "contours", minzoom: FIRST,
      paint: { "line-color": INK, "line-width": byZoom(7, 0.45, 10, 0.6, 14, 0.75), "line-opacity": byZoom(7, 0.3, 8.5, 0.75, 14, 0.75) } } as LayerSpecification] : []),
    tiles("water", "fill", "water", { filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "fill-color": "#e6e0d0" } }),
    tiles("shore", "line", "water", { filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "line-color": INK, "line-width": byZoom(3, 0.5, 8, 0.8, 14, 1.2) } }),
    tiles("creeks", "line", "waterway", { minzoom: 8, filter: ["!=", ["get", "class"], "river"],
      layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": INK, "line-width": byZoom(10, 0.7, 12, 1.1, 15, 2) } }),
    tiles("rivers", "line", "waterway", { filter: ["==", ["get", "class"], "river"],
      layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": INK, "line-width": byZoom(3, 0.5, 6, 0.9, 9, 1.8, 12, 3, 15, 4.5) } }),
    tiles("footpaths", "line", "transportation", { minzoom: 13, filter: ["match", ["get", "class"], ["path", "track"], true, false],
      paint: { "line-color": INK, "line-width": 0.8, "line-dasharray": [3, 2.5] } }),
    tiles("state-borders", "line", "boundary", { filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": INK, "line-width": byZoom(3, 0.7, 8, 1.2, 12, 1.6), "line-dasharray": [9, 2.5, 1.5, 2.5] } }),
    tiles("borders", "line", "boundary", { filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": INK, "line-width": byZoom(3, 1.2, 8, 2), "line-dasharray": [9, 2, 1.5, 2, 1.5, 2] } }),

    // Names, least important first: the later ones win where they collide.
    { id: "feature-names", type: "symbol", source: "feature-names", minzoom: 11, filter: ["all", [">=", ["zoom"], ["get", "from"]], ["<", ["zoom"], ["get", "until"]],
        ["!", ["in", "Reservoir", ["get", "name"]]]], // too modern for this map
      layout: { "text-field": ["get", "name"], "text-font": [ITALIC], "text-size": byZoom(11, 11, 15, 13.5), "text-max-width": 6, "text-padding": 6, "symbol-sort-key": ["get", "from"] }, paint: PEN },
    tiles("river-names", "symbol", "waterway", { minzoom: 9,
      layout: { "symbol-placement": "line", "symbol-spacing": 200, "text-field": name, "text-font": [ITALIC], "text-size": byZoom(9, 11, 14, 13.5), "text-max-angle": 180, "text-letter-spacing": 0.03,
        "text-offset": [0, -0.7], "text-padding": 0 }, paint: PEN }),
    // Zoomed out, a river is too crooked to write along.
    tiles("river-names-far", "symbol", "waterway", { minzoom: 6, maxzoom: 9, filter: ["==", ["get", "class"], "river"],
      layout: { "symbol-placement": "line", "symbol-spacing": 400, "text-field": name, "text-font": [ITALIC], "text-size": 11.5, "text-max-angle": 100000, "text-rotation-alignment": "viewport",
        "text-max-width": 8, "text-padding": 14 }, paint: PEN }),
    tiles("lake-names", "symbol", "water_name", { layout: { "text-field": name, "text-font": [ITALIC], "text-size": byZoom(3, 11, 10, 13), "text-max-width": 6, "text-letter-spacing": 0.05 }, paint: PEN }),
    tiles("peaks", "symbol", "mountain_peak", { minzoom: 8,
      filter: ["all", ["has", "name"], ["match", ["get", "class"], ["peak", "volcano"], true, false], ["<=", ["get", "rank"], ["step", ["zoom"], 1, 9, 2, 10, 4, 11, 100]]],
      layout: { "symbol-sort-key": ["get", "rank"], "text-field": ["step", ["zoom"], name, 10, ["case", ["has", "ele_ft"], ["concat", name, "\n", ["to-string", ["get", "ele_ft"]]], name]],
        "text-font": [ITALIC], "text-size": byZoom(8, 11, 13, 13), "icon-image": "ink-peak", "text-anchor": "left", "text-justify": "left", "text-offset": [0.5, 0], "text-max-width": 8, "text-padding": 4 }, paint: PEN }),
    town("villages", ["match", ["get", "class"], ["village", "hamlet"], true, false], 10, byZoom(10, 11.5, 14, 14)),
    town("towns", place("town"), 7, byZoom(7, 11.5, 12, 15)),
    { id: "ranges", type: "symbol", source: "ranges", filter: ["all", [">=", ["zoom"], ["get", "from"]], ["<", ["zoom"], ["get", "to"]]],
      layout: { "symbol-sort-key": ["get", "from"], "text-field": ["upcase", ["get", "name"]], "text-font": [ITALIC], "text-size": byZoom(3, 10.5, 7, 12.5, 10, 14), "text-letter-spacing": 0.14,
        "text-rotate": ["get", "angle"], "text-rotation-alignment": "map", "text-max-width": 40, "text-padding": 0,
        "text-variable-anchor": ["center", "bottom", "top", "bottom-left", "top-right"], "text-radial-offset": 1.6 }, paint: PEN },
    town("cities", place("city"), 4.5, byZoom(5, 12, 10, 16)),
    tiles("states", "symbol", "place", { minzoom: 4, maxzoom: 9.5, filter: place("state"),
      layout: { "text-field": caps, "text-font": [SERIF], "text-size": byZoom(4, 11, 6, 17, 9, 30), "text-letter-spacing": byZoom(4, 0.12, 6, 0.35, 9, 0.9), "text-max-width": 30,
        // Below the badge with the book count, while there is one.
        "text-offset": ["step", ["zoom"], ["literal", [0, 2.5]], 5.5, ["literal", [0, 0]]], "text-padding": 6 }, paint: PEN }),
    tiles("countries", "symbol", "place", { maxzoom: 6, filter: place("country"),
      layout: { "text-field": caps, "text-font": [SERIF], "text-size": byZoom(2, 12, 5, 22), "text-letter-spacing": 0.4, "text-max-width": 12, "symbol-sort-key": ["get", "rank"] }, paint: PEN }),
  ];
  return {
    version: 8,
    metadata: { look: "ink" },
    // Letters the fonts lack come from here. The style must name a font stack, but the address stays the same for all of them.
    glyphs: "https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/{range}.pbf?for={fontstack}",
    "font-faces": { [SANS]: font(sans, sansMore), [ITALIC]: font(italic, italicMore), [SERIF]: font(serif, serifMore) },
    sources: {
      openmaptiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      dem: { type: "raster-dem", tiles: [DEM_TILES], encoding: "terrarium", tileSize: 512, maxzoom: DEM_MAX, attribution: DEM_CREDIT },
      "feature-names": { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Feature names: USGS" },
      ranges: { type: "geojson", data: absolute(`${import.meta.env.BASE_URL}data/ranges.json`), attribution: "Range names: Natural Earth, USGS" },
      ...(contours && { contours: { type: "vector" as const, minzoom: FIRST, maxzoom: LAST,
        tiles: [contours.contourProtocolUrl({ multiplier: FEET, thresholds: Object.fromEntries(Object.entries(INTERVALS).map(([z, ft]) => [z, [ft]])), contourLayer: "contours", elevationKey: "ele", levelKey: "level" })] } }),
    },
    layers,
  };
}

export const isInk = (map: maplibregl.Map) => (map.getStyle()?.metadata as { look?: string } | undefined)?.look === "ink";

/** The circled dot for towns and the small cross for peaks, drawn at twice their size to stay sharp. */
function drawIcon(id: string): ImageData {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = c.height = 22;
  g.strokeStyle = g.fillStyle = INK;
  if (id === "ink-town") {
    g.fillStyle = PAPER; g.lineWidth = 2;
    g.beginPath(); g.arc(11, 11, 7, 0, 7); g.fill(); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.arc(11, 11, 3, 0, 7); g.fill();
  } else {
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(11, 6); g.lineTo(11, 16); g.moveTo(6, 11); g.lineTo(16, 11); g.stroke();
  }
  return g.getImageData(0, 0, 22, 22);
}

const NICE = [0.1, 0.2, 0.5, 1, 2, 4, 10, 20, 40, 100, 200, 400, 1000];

/** The frame and title box. `title` names what's on screen. */
export function setupInk(map: maplibregl.Map, title: () => string) {
  const heading = el("strong", ""), interval = el("span", ""), bar = el("div", "scale-bar", el("i", ""), el("i", ""), el("i", ""), el("i", "")), marks = el("div", "scale-marks");
  const frame = el("div", "ink-frame"), box = el("div", "ink-title", heading, interval, el("span", "", "Scale of Miles"), bar, marks);
  frame.setAttribute("aria-hidden", "true");
  map.getContainer().after(frame, box);

  const draw = () => {
    if (box.hidden) return;
    const zoom = map.getZoom(), every = zoom < FIRST ? 0 : INTERVALS[Math.min(LAST, Math.floor(zoom))];
    heading.textContent = title();
    interval.textContent = every ? `Contour interval ${every.toLocaleString()} feet` : "";
    const milesPerPixel = (24901 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / (512 * 2 ** zoom);
    const long = NICE.findLast((n) => n / milesPerPixel <= 130) ?? NICE[0];
    bar.style.width = marks.style.width = `${long / milesPerPixel}px`;
    marks.replaceChildren(...[0, long / 2, long].map((n) => el("span", "", (+n.toPrecision(3)).toLocaleString())));
  };
  const restyle = () => {
    const on = isInk(map);
    // Before any tile is drawn, or the first towns would come without their dots.
    if (on) for (const id of ["ink-town", "ink-peak"]) if (!map.hasImage(id)) map.addImage(id, drawIcon(id), { pixelRatio: 2 });
    document.body.classList.toggle("ink", on);
    frame.hidden = box.hidden = !on;
    draw();
  };
  map.on("style.load", restyle);
  map.on("move", draw);
  restyle();
  return draw;
}
