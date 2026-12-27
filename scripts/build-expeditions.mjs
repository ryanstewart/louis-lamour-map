// Builds public/data/expeditions.json for the Exploration theme.
// Lewis and Clark and Anza are the National Park Service routes already in trails.json, so run `npm run trails` first.
// Everything else is drawn through the stops in expeditions.mjs.
import { readFileSync, writeFileSync } from "node:fs";
import { EXPEDITIONS } from "./expeditions.mjs";

const file = (name) => new URL(`../public/data/${name}`, import.meta.url);
const mapped = JSON.parse(readFileSync(file("trails.json"), "utf8")).features.filter((f) => ["lewis-clark", "anza"].includes(f.properties.trail));
if (new Set(mapped.map((f) => f.properties.trail)).size !== 2) throw new Error("trails.json is missing Lewis and Clark or Anza. Run npm run trails.");
const drawn = Object.entries(EXPEDITIONS).map(([trail, coordinates]) => ({ type: "Feature", properties: { trail, approx: true }, geometry: { type: "MultiLineString", coordinates } }));
writeFileSync(file("expeditions.json"), JSON.stringify({ type: "FeatureCollection", features: [...drawn, ...mapped] }));
console.log(`${drawn.length} drawn expeditions and ${mapped.length} Park Service features written`);
