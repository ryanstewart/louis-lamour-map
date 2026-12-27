// The Terrain theme: a topographic map that adds detail as you zoom in.
//
//   Always   elevation colors and hill shading
//   Zoom 6   names of the main rivers, then smaller rivers and creeks
//   Zoom 7   the main peaks, then every named peak and hill that fits, with heights in feet, from zoom 9
//   Zoom 10  contour lines, every 1,000 ft at first and every 20 ft by zoom 15
//   Zoom 11  names of canyons, ridges, basins, gaps, springs and small lakes (US only, from USGS)
//
// Elevation comes as map tiles whose colors encode the height of each pixel. MapLibre turns those into
// shading and tints on the graphics card. maplibre-contour traces the contour lines from the same tiles,
// in a web worker, and hands them to MapLibre as if they were ordinary vector tiles.
import * as maplibregl from "maplibre-gl";
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import type contourLibrary from "maplibre-contour";

type DemSource = InstanceType<typeof contourLibrary.DemSource>;

export const DEM_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
export const DEM_CREDIT = '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>';
export const DEM_MAX = 14; // the US has this much detail; the contours fall back where a region doesn't
export const FEET = 3.28084;

/** Feet between contour lines at each zoom: [every line, the heavier labeled lines]. */
export const CONTOURS: Record<number, [number, number]> = {
  10: [1000, 5000],
  11: [500, 2500],
  12: [200, 1000],
  13: [100, 500],
  14: [40, 200], // the same as a USGS 7.5-minute map
  15: [20, 100],
};

/** Height in feet, and its color: sage lowlands, tan desert, brown high country, pale summits. */
const TINTS: [number, string][] = [
  [-300, "#a9c3a0"], [0, "#b9cfa6"], [1000, "#cddab0"], [2500, "#e6e2b8"], [4000, "#ecd9a8"], [5500, "#e2c493"],
  [7000, "#d3ac7f"], [9000, "#bd9273"], [11000, "#b39a8c"], [12500, "#d5cbc6"], [14000, "#f7f5f3"],
];

let demSource: Promise<DemSource> | undefined;
/** Loaded only when a theme with contours is first used. */
export function contourSource() {
  demSource ??= import("maplibre-contour").then(({ default: contour }) => {
    const source = new contour.DemSource({ url: DEM_TILES, encoding: "terrarium", maxzoom: DEM_MAX, sparse: true, worker: true });
    source.setupMaplibre(maplibregl);
    return source;
  });
  demSource.catch(() => { demSource = undefined; }); // try again next time
  return demSource;
}

const englishName: ExpressionSpecification = ["coalesce", ["get", "name_en"], ["get", "name"]];

/** Peaks, hills, buttes and mesas by name, with heights from zoom 9. Collisions thin them out, important ones first. */
export function peakNames(colors: { text: string; halo: string }): LayerSpecification {
  const mark = ["▲\n", { "font-scale": 0.8 }], name = [englishName, {}];
  return { id: "peaks", type: "symbol", source: "openmaptiles", "source-layer": "mountain_peak", minzoom: 7,
    // Rank 1 is the most important in its part of the tile. Showing all of them zoomed out would crowd out the towns.
    filter: ["all", ["has", "name"], ["match", ["get", "class"], ["peak", "volcano"], true, false],
      ["<=", ["get", "rank"], ["step", ["zoom"], 2, 8, 3, 9, 100]]],
    layout: {
      "symbol-sort-key": ["get", "rank"],
      "text-field": ["step", ["zoom"], ["format", ...mark, ...name], 9, ["case", ["has", "ele_ft"],
        ["format", ...mark, ...name, ["concat", "\n", ["number-format", ["get", "ele_ft"], {}], " ft"], { "font-scale": 0.85 }],
        ["format", ...mark, ...name]]],
      "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 7, 10.5, 10, 11.5, 13, 13],
      "text-anchor": "top", "text-offset": [0, -0.5], "text-max-width": 8, "text-padding": 2,
    } as any,
    paint: { "text-color": colors.text, "text-halo-color": colors.halo, "text-halo-width": 1.5 } };
}

export async function topographic(base: StyleSpecification): Promise<StyleSpecification> {
  // Without the contour library the shading and peaks still work.
  const contours = await contourSource().catch((err) => { console.error(err); return undefined; });
  const relief: LayerSpecification[] = [
    { id: "elevation-tint", type: "color-relief", source: "dem",
      paint: {
        "color-relief-color": ["interpolate", ["linear"], ["elevation"], ...TINTS.flatMap(([ft, color]) => [ft / FEET, color])] as any,
        // Fades as you zoom in, so the contours and land cover take over.
        "color-relief-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.9, 11, 0.7, 14, 0.45],
      } },
    { id: "hillshade", type: "hillshade", source: "dem",
      paint: { "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], 4, 0.35, 9, 0.5, 14, 0.35], "hillshade-shadow-color": "#4a3a2c" } },
    ...(contours ? [{ id: "contours", type: "line", source: "contours", "source-layer": "contours", minzoom: 10,
      paint: {
        "line-color": "#8a5a32",
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 10, 0.35, 12, 0.55, 15, 0.65],
        "line-width": ["match", ["get", "level"], 1, 1.2, 0.5],
      } } as LayerSpecification] : []),
  ];
  const labels: LayerSpecification[] = [
    ...(contours ? [{ id: "contour-labels", type: "symbol", source: "contours", "source-layer": "contours", minzoom: 11,
      filter: [">", ["get", "level"], 0],
      layout: { "symbol-placement": "line", "symbol-spacing": 300, "text-max-angle": 90, "text-size": 10, "text-font": ["Noto Sans Regular"],
        "text-field": ["concat", ["number-format", ["get", "ele"], {}], " ft"] },
      paint: { "text-color": "#6e4522", "text-halo-color": "#f6ecd6", "text-halo-width": 1.2 } } as LayerSpecification] : []),
    { id: "feature-names", type: "symbol", source: "feature-names", minzoom: NAMES_MIN,
      filter: ["all", [">=", ["zoom"], ["get", "from"]], ["<", ["zoom"], ["get", "until"]]],
      layout: {
        "symbol-sort-key": ["get", "from"],
        "text-field": ["case", ["get", "dot"], ["format", "●\n", { "font-scale": 0.6 }, ["get", "name"], {}], ["get", "name"]],
        "text-font": ["Noto Sans Italic"], "text-size": ["interpolate", ["linear"], ["zoom"], 11, 10.5, 15, 13],
        "text-max-width": 7, "text-padding": 5, "text-letter-spacing": 0.04,
      },
      paint: { "text-color": ["case", ["get", "water"], "#33688f", "#6b4a2b"], "text-halo-color": "#fbf5e6", "text-halo-width": 1.2 } },
    peakNames({ text: "#3f2714", halo: "#fbf5e6" }),
  ];

  const layers: LayerSpecification[] = [], waterNames: LayerSpecification[] = [];
  let placed = false;
  for (const layer of base.layers) {
    if (layer.type === "raster" || layer.id === "building-3d") continue; // the elevation colors replace the raster
    if (!placed && /^(waterway|water)/.test(layer.id)) { layers.push(...relief); placed = true; } // under rivers and roads
    const l = structuredClone(layer) as any;
    // Stronger creeks: they matter more here than on a road map.
    if (/^waterway_(river|other)$/.test(l.id)) l.paint["line-color"] = "#5f93b8";
    if (l.id === "waterway_other") l.paint["line-width"] = ["interpolate", ["exponential", 1.3], ["zoom"], 10, 0.4, 13, 1, 20, 6];
    if (l.id === "waterway_river") l.paint["line-width"] = ["interpolate", ["exponential", 1.2], ["zoom"], 5, 0.7, 9, 1.3, 13, 2, 20, 6];
    if (l.id === "waterway_line_label") {
      l.minzoom = 9;
      Object.assign(l.paint, { "text-color": "#24587f", "text-halo-color": "#f4f1e4" });
      Object.assign(l.layout, {
        "text-size": ["interpolate", ["linear"], ["zoom"], 7, 10, 14, 12.5], "text-letter-spacing": 0.04, "symbol-spacing": 220,
        "text-max-angle": 110, "text-padding": 1, // creeks have many small bends, and the usual limit of 45 would drop most names
      });
      // Zoomed out, a river is too crooked to write along, so its name sits level on top of it.
      const far = structuredClone(l);
      Object.assign(far, { id: "river-names-far", minzoom: 6, maxzoom: 9, filter: ["all", l.filter, ["==", ["get", "class"], "river"]] });
      Object.assign(far.layout, { "text-size": 10.5, "text-max-angle": 100000, "text-rotation-alignment": "viewport", "symbol-spacing": 350, "text-padding": 12, "text-max-width": 8 });
      waterNames.push(l, far); // lakes, canyons and peaks win where they collide: a river gets more chances
      continue;
    }
    if (l.id === "water") l.paint["fill-color"] = "#a5c6da";
    if (l.id === "landcover_sand") l.paint["fill-opacity"] = 0.3;
    if (/_casing$/.test(l.id) && l.type === "line") l.paint["line-opacity"] = 0.6;
    layers.push(l);
  }
  if (!placed) layers.push(...relief);
  const isContour = (l: LayerSpecification) => l.id === "contour-labels";
  // Before the base map's place names, which then win when labels collide.
  const firstPlace = layers.findIndex((l) => /^(label_|airport)/.test(l.id));
  layers.splice(firstPlace < 0 ? layers.length : firstPlace, 0, ...labels.filter(isContour), ...waterNames, ...labels.filter((l) => !isContour(l)));

  return {
    ...base,
    sources: {
      ...base.sources,
      dem: { type: "raster-dem", tiles: [DEM_TILES], encoding: "terrarium", tileSize: 512, maxzoom: DEM_MAX, attribution: DEM_CREDIT },
      "feature-names": { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Feature names: USGS" },
      ...(contours && { contours: { type: "vector" as const, minzoom: 10, maxzoom: 15,
        tiles: [contours.contourProtocolUrl({ multiplier: FEET, thresholds: CONTOURS, contourLayer: "contours", elevationKey: "ele", levelKey: "level" })] } }),
    },
    layers,
  };
}

// ---- Names of canyons, ridges, springs and so on ----
// The base map has peaks, rivers and lakes but not these, so they come from the USGS names service. It isn't a
// tile server, so this asks for the squares of a zoom 10 grid that are on screen, once each per visit.

const NAMES_MIN = 11, GRID = 10;
const USGS = "https://carto.nationalmap.gov/arcgis/rest/services/geonames/MapServer";
/** Zoom each kind appears at. Summits and streams are left out: the base map already names them. */
const KINDS: Record<string, number> = {
  Lake: 11, Reservoir: 11, Range: 11, Basin: 11, Valley: 11.5, Gap: 11.5, Plain: 11.5, Flat: 12, Ridge: 12, Spring: 12.5, Falls: 12.5, Bench: 13, Cliff: 13,
  Arch: 13, Pillar: 13, Crater: 13, Lava: 13, Slope: 13, Bend: 13, Bar: 13.5, Rapids: 13.5,
};
const LAKES_UNTIL = 14; // the base map names small lakes from here
const LAYERS = [5, 7]; // landforms, and water features
const isUS = (lng: number, lat: number) => lng > -180 && lng < -64 && lat > 17 && lat < 72;

type NameFeature = { type: "Feature"; properties: { name: string; from: number; until: number; water: boolean; dot: boolean }; geometry: { type: "Point"; coordinates: number[] } };
const squares = new Map<string, NameFeature[] | "loading">();

const toLng = (x: number) => (x / 2 ** GRID) * 360 - 180;
const toLat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** GRID))) * 180) / Math.PI;
const toX = (lng: number) => Math.floor(((lng + 180) / 360) * 2 ** GRID);
const toY = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** GRID);

async function loadSquare(x: number, y: number): Promise<NameFeature[]> {
  const box = [toLng(x), toLat(y + 1), toLng(x + 1), toLat(y)];
  const kinds = Object.keys(KINDS).map((k) => `'${k}'`).join(",");
  const answers = await Promise.all(LAYERS.map(async (layer) => {
    const query = new URLSearchParams({ f: "geojson", geometry: box.join(","), geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326",
      where: `gaz_featureclass IN (${kinds})`, outFields: "gaz_name,gaz_featureclass" });
    const res = await fetch(`${USGS}/${layer}/query?${query}`, { signal: AbortSignal.timeout(15_000) });
    const body = await res.json();
    if (!res.ok || body.error) throw new Error("USGS names didn't load");
    return body.features as any[];
  }));
  return answers.flat().flatMap((f) => {
    // Long features list several points, from the mouth or one end upward. The middle one suits a label.
    const points = f.geometry?.type === "MultiPoint" ? f.geometry.coordinates : [f.geometry?.coordinates];
    const at = points[Math.floor((points.length - 1) / 2)], kind = f.properties.gaz_featureclass;
    return at && KINDS[kind] ? [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: at },
      properties: { name: f.properties.gaz_name, from: KINDS[kind], until: /Lake|Reservoir/.test(kind) ? LAKES_UNTIL : 99,
        water: /Spring|Falls|Rapids|Lake|Reservoir/.test(kind), dot: /Spring|Falls/.test(kind) } }] : [];
  });
}

/** Keeps the names in step with the map. Does nothing in themes without a "feature-names" source. */
export function showFeatureNames(map: maplibregl.Map) {
  const draw = () => {
    const source = map.getSource("feature-names") as maplibregl.GeoJSONSource | undefined;
    source?.setData({ type: "FeatureCollection", features: [...squares.values()].flatMap((s) => (s === "loading" ? [] : s)) });
  };
  const update = () => {
    if (!map.getSource("feature-names") || map.getZoom() < NAMES_MIN) return;
    const b = map.getBounds();
    for (let x = toX(b.getWest()); x <= toX(b.getEast()); x++) {
      for (let y = toY(b.getNorth()); y <= toY(b.getSouth()); y++) {
        const key = `${x}/${y}`;
        if (squares.has(key) || !isUS(toLng(x + 0.5), toLat(y + 0.5))) continue;
        squares.set(key, "loading");
        loadSquare(x, y).then((found) => { squares.set(key, found); draw(); },
          () => squares.delete(key)); // asked again after the next move
      }
    }
  };
  map.on("moveend", update);
  map.on("style.load", () => { draw(); update(); });
}
