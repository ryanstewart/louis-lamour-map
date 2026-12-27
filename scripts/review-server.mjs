// The dev server's side of the review page (/review.html). Not part of the public site.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkCorrection } from "../src/corrections.ts";
import { addCorrection, readCorrections, removeCorrections } from "./corrections.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const refusedFile = `${root}data/gnis_review.json`, reviewFile = `${root}data/gnis/review.json`;
const readRefused = () => (existsSync(refusedFile) ? JSON.parse(readFileSync(refusedFile, "utf8")) : {});
const writeRefused = (r) => writeFileSync(refusedFile, JSON.stringify(r, null, 1) + "\n");

/** Everything to review, and what's been decided so far. */
export function load() {
  if (!existsSync(reviewFile)) return { error: "Nothing to review yet. Run: npm run gnis" };
  const { items, auto } = JSON.parse(readFileSync(reviewFile, "utf8"));
  const decided = Object.fromEntries([...Object.keys(readRefused()).map((k) => [k, "none"]),
    ...readCorrections().filter((c) => c.status === "accepted" && c.kind !== "other").map((c) => [c.place_key, c.kind === "not_real" ? "not_real" : "accept"])]);
  return { items, auto, decided };
}

/** Saves one decision for a group of place keys. Returns an error message, or undefined. */
export function decide({ keys, decision, name, canonical, spot }) {
  if (!Array.isArray(keys) || !keys.length || keys.length > 100 || keys.some((k) => typeof k !== "string")) return "Which place?";
  if (decision === "undo") {
    // Only what this page saved. A fix made on the map stays.
    removeCorrections((c) => keys.includes(c.place_key) && c.note === NOTE);
    const refused = readRefused();
    for (const k of keys) delete refused[k];
    writeRefused(refused);
  } else if (decision === "none") {
    writeRefused({ ...readRefused(), ...Object.fromEntries(keys.map((k) => [k, "none"])) });
  } else if (decision === "accept" || decision === "not_real") {
    const checked = keys.map((place_key) => checkCorrection({ ...(decision === "accept" ? { ...spot, kind: "wrong_location" } : { kind: "not_real" }), place_key, place_name: name, canonical, note: NOTE }));
    const wrong = checked.find((c) => typeof c === "string");
    if (wrong) return wrong;
    for (const c of checked) addCorrection({ id: randomUUID(), created_at: new Date().toISOString(), from: "local", status: "accepted", ...c });
  } else return "Unknown decision.";
  rebuildSoon();
}
const NOTE = "GNIS review";

let timer, running = false, again = false;
/** Rebuilds the map data once decisions pause, rather than after each one. */
function rebuildSoon() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (running) { again = true; return; }
    running = true;
    execFile(process.execPath, [`${root}scripts/build-data.mjs`], { cwd: root }, (err, _out, stderr) => {
      running = false;
      if (err) console.error(`The map data couldn't be rebuilt: ${stderr || err}`);
      if (again) { again = false; rebuildSoon(); }
    });
  }, 1500);
}
