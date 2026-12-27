import type { StyleSpecification, LayerSpecification } from "maplibre-gl";
import { peakNames, topographic } from "./topographic";
import { ink } from "./ink";
import { withRoutes } from "./trails";

const OFM = "https://tiles.openfreemap.org";
const DEM = "pmtiles://https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/mapterhorn/mapterhorn/planet.pmtiles";

async function ofm(name: string): Promise<StyleSpecification> {
  const res = await fetch(`${OFM}/styles/${name}`);
  if (!res.ok) throw new Error(`Style ${name} failed: ${res.status}`);
  return res.json();
}

/** Recolors a base style into a parchment "frontier survey" look. */
function frontier(style: StyleSpecification): StyleSpecification {
  const paper = "#d9c7a0", ink = "#3d2b1a", water = "#8f9c92", wood = "#b9ac7e";
  const layers: LayerSpecification[] = [];
  for (const layer of style.layers) {
    if (layer.type === "raster" || layer.type === "fill-extrusion") continue;
    if (/poi|shield|housenumber|aeroway/.test(layer.id)) continue;
    const l = structuredClone(layer) as any;
    const paint = (l.paint ??= {});
    const isWater = /water|river|stream/.test(l.id);
    delete paint["fill-pattern"];
    delete paint["fill-outline-color"]; // otherwise parks keep the base style's green edge
    if (l.type === "background") paint["background-color"] = paper;
    if (l.type === "fill") {
      paint["fill-color"] = isWater ? water : /wood|forest|park|grass/.test(l.id) ? wood : "#cfbb91";
      paint["fill-opacity"] = isWater ? 1 : 0.6;
    }
    if (l.type === "line") {
      paint["line-color"] = isWater ? water : /boundary|admin/.test(l.id) ? "#7a3b1d" : "#8a6f4d";
    }
    if (l.type === "symbol") {
      delete l.layout?.["icon-image"];
      paint["text-color"] = ink;
      paint["text-halo-color"] = paper;
    }
    layers.push(l);
  }
  // Below the town names, which win when labels collide.
  const towns = layers.findIndex((l) => l.id.startsWith("label_"));
  layers.splice(towns < 0 ? layers.length : towns, 0, peakNames({ text: ink, halo: "#e6d8b8" }));
  return { ...style, layers };
}

function withHillshade(style: StyleSpecification, exaggeration: number): StyleSpecification {
  const layers = [...style.layers];
  const firstLabel = layers.findIndex((l) => l.type === "symbol");
  layers.splice(firstLabel < 0 ? layers.length : firstLabel, 0, {
    id: "hillshade", type: "hillshade", source: "dem",
    paint: { "hillshade-exaggeration": exaggeration },
  });
  return {
    ...style,
    sources: {
      ...style.sources,
      dem: { type: "raster-dem", url: DEM, encoding: "terrarium", tileSize: 512,
             attribution: '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>' },
    },
    layers,
  };
}

/** Plain background, so the books still show when a base map can't be loaded. */
export const blank: StyleSpecification = {
  version: 8,
  glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": "#e9e2d0" } }],
};

export const themes: Record<string, { label: string; load: () => Promise<StyleSpecification> }> = {
  frontier: { label: "Frontier (RDR2-inspired)", load: async () => withHillshade(frontier(await ofm("liberty")), 0.35) },
  minimal: { label: "Minimal", load: ink },
  road: { label: "Road", load: () => ofm("liberty") },
  terrain: { label: "Terrain", load: async () => topographic(await ofm("liberty")) },
  trails: { label: "Historic Trails", load: async () => withRoutes("trails", await topographic(await ofm("liberty"))) },
  exploration: { label: "Exploration", load: async () => withRoutes("exploration", await topographic(await ofm("liberty"))) },
};
