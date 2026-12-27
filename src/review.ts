// The review page: go through places the GNIS matcher wasn't sure about, and pick the right spot.
// Only the dev server serves it. Decisions are saved by scripts/review-server.mjs.
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "./review.css";
import { formatLatLng, parseCoordinates } from "./coordinates";
import type { Correction } from "./corrections";
import { el } from "./dom";
import { describeSpot, searchPlaces } from "./geocode";
import { blank, themes } from "./themes";
import { showFeatureNames } from "./topographic";

interface Candidate { id: string; name: string; cls: string; county: string; state: string; lat: number; lng: number; old_name?: boolean; other_state?: boolean; near?: { name: string; km: number; scene: boolean } }
interface Item {
  keys: string[]; name: string; canonical: string; place_type: string; states: string[]; confidence: Tier; books: string[]; n_mentions: number;
  quotes: { book: string; chapter?: string; type: string; text: string }[];
  around: { name: string; lat: number; lng: number; scene: boolean }[];
  candidates: Candidate[]; n_candidates: number;
}
type Tier = "medium" | "low" | "long shot" | "high";
type Decision = "accept" | "none" | "not_real";
/** Something that can be chosen: a GNIS candidate, a search result, typed coordinates or a click on the map. */
interface Spot { title: string; detail: string; warn?: string; lat: number; lng: number; save: Partial<Correction> }

const TABS: [Tier, string][] = [["medium", "Medium"], ["low", "Low"], ["long shot", "Long shots"], ["high", "Set for you"]];
const HINTS: Record<Tier, string> = {
  medium: "The best match is probably right.",
  low: "Some evidence, but another place fits about as well, or something doesn't agree.",
  "long shot": "The name matches a real place, but nothing in the book points there. Many of these are made up.",
  high: "Already on the map. Press None of these to take one off.",
};
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const miles = (km: number) => `${Math.round(km * 0.621).toLocaleString()} mi`;

maplibregl.setWorkerUrl(workerUrl);
const map = new maplibregl.Map({ container: "map", style: blank, center: [-108, 38], zoom: 4.5 });
map.addControl(new maplibregl.NavigationControl(), "bottom-right");
map.addControl(new maplibregl.ScaleControl({ unit: "imperial" }), "bottom-left");
showFeatureNames(map);
themes.terrain.load().then((style) => map.setStyle(style), () => {}); // the pins still work without a base map

const loaded: { error?: string; items: Item[]; auto: Item[]; decided: Record<string, Decision> } = await (await fetch("/api/gnis-review")).json();
if (loaded.error) { $("progress").textContent = loaded.error; throw new Error(loaded.error); }
const items = [...loaded.items, ...loaded.auto];
const decisionOf = (i: Item) => loaded.decided[i.keys[0]];

let tier: Tier = "medium", current: Item | undefined, spots: Spot[] = [], chosen = -1, busy = false, message = "";
const skipped = new Set<Item>(), history: Item[] = [];
let markers: maplibregl.Marker[] = [], pins: HTMLElement[] = [];

const bookSelect = $<HTMLSelectElement>("book"), find = $<HTMLInputElement>("find");
bookSelect.add(new Option("All books", ""));
for (const title of [...new Set(items.flatMap((i) => i.books))].sort((a, b) => a.localeCompare(b))) bookSelect.add(new Option(title, title));

const inView = (i: Item) => i.confidence === tier && (!bookSelect.value || i.books.includes(bookSelect.value))
  && (!find.value.trim() || i.name.toLowerCase().includes(find.value.trim().toLowerCase()));
const waiting = () => { const all = items.filter((i) => inView(i) && !decisionOf(i)); return [...all.filter((i) => !skipped.has(i)), ...all.filter((i) => skipped.has(i))]; };

function drawTabs() {
  $("tabs").replaceChildren(...TABS.map(([id, label]) => {
    const left = items.filter((i) => i.confidence === id && !decisionOf(i)).length;
    const b = el("button", "", `${label} ${left}`);
    b.setAttribute("aria-pressed", String(id === tier));
    b.onclick = () => { tier = id; next(); };
    return b;
  }));
}

function next() {
  drawTabs();
  open(waiting()[0]);
}

const fromCandidate = (c: Candidate): Spot => ({
  title: c.name, lat: c.lat, lng: c.lng,
  detail: [`${c.cls}, ${c.county ? `${c.county} County, ` : ""}${c.state}`, c.old_name && "listed under an older or other name",
    c.near && `${miles(c.near.km)} from ${c.near.name}${c.near.scene ? ", named in the same scene" : ""}`].filter(Boolean).join(" · "),
  warn: c.other_state ? "Not in the state the book data gives" : undefined,
  save: { source: "usgs", source_id: c.id, found_name: c.name, admin1: c.state, country_code: "US" },
});

function open(item: Item | undefined) {
  current = item;
  spots = item?.candidates.map(fromCandidate) ?? [];
  chosen = spots.length ? 0 : -1;
  draw();
  $("review").scrollTop = 0;
  showOnMap();
}

/** The quote with the place's name marked. */
function quoted(text: string, name: string) {
  const at = text.toLowerCase().indexOf(name.toLowerCase());
  return at < 0 ? [text] : [text.slice(0, at), el("mark", "", text.slice(at, at + name.length)), text.slice(at + name.length)];
}

function draw() {
  const list = waiting(), done = items.filter((i) => inView(i) && decisionOf(i)).length;
  $("progress").textContent = `${HINTS[tier]} ${list.length} left${done ? `, ${done} done` : ""}.`;
  const undo = el("button", "", "Undo", el("kbd", "", "U"));
  undo.disabled = !history.length;
  undo.onclick = undoLast;
  if (!current) {
    $("item").replaceChildren(el("p", "", "Nothing left to review here."), el("div", "actions", undo));
    return;
  }
  const item = current;
  const buttons = spots.map((s, i) => {
    const b = el("button", "candidate", el("span", "pin", String(i + 1)),
      el("span", "", el("strong", "", s.title), el("span", "small", s.detail), ...(s.warn ? [el("span", "small warn", s.warn)] : [])));
    b.setAttribute("aria-pressed", String(i === chosen));
    b.onclick = () => choose(i);
    return b;
  });
  const more = item.n_candidates - item.candidates.length;
  const input = el("input", "");
  input.placeholder = "Search, or paste coordinates";
  input.setAttribute("aria-label", input.placeholder);
  const go = el("button", "", "Search");
  const form = el("form", "", input, go);
  form.onsubmit = (e) => { e.preventDefault(); search(input.value, go); };

  const accept = el("button", "primary", tier === "high" ? "Looks right" : chosen >= 0 ? `Use ${chosen + 1}: ${spots[chosen].title}` : "Choose a spot", el("kbd", "", "Enter"));
  accept.disabled = chosen < 0;
  accept.onclick = () => decide("accept");
  const none = el("button", "", "None of these", el("kbd", "", "N")), fake = el("button", "", "Fictional", el("kbd", "", "F")), skip = el("button", "", "Skip", el("kbd", "", "S"));
  none.title = "Leaves it off the map";
  fake.title = "Marks it as a made-up place";
  none.onclick = () => decide("none");
  fake.onclick = () => decide("not_real");
  skip.onclick = skipIt;
  const error = el("p", "", message);
  error.id = "error";
  error.setAttribute("role", "alert");

  $("item").replaceChildren(
    el("h2", "", item.name),
    el("p", "small", `${item.place_type.replaceAll("_", " ")} · ${item.states.length ? item.states.join(", ") : "state not given"} · ${item.n_mentions} mention${item.n_mentions === 1 ? "" : "s"}`),
    el("p", "small", `In ${item.books.join("; ")}${item.keys.length > 1 ? `. One answer covers all ${item.keys.length} copies.` : ""}`),
    ...(item.quotes.length ? [el("h3", "", "In the book"), ...item.quotes.map((q) => el("blockquote", "", ...quoted(q.text, item.name), el("span", "small", ` ${q.type === "primary" ? "main setting" : q.type}, ${q.book}`)))] : []),
    el("h3", "", "Which one is it?"), el("div", "candidates", ...buttons),
    ...(more > 0 ? [el("p", "small", `${more.toLocaleString()} more places have this name. These are the closest to the story.`)] : []),
    form, el("p", "small", "Or click the right spot on the map."),
    el("div", "actions", error, accept, none, fake, skip, undo));
  if (!message) error.remove();
}

function showOnMap() {
  for (const m of markers) m.remove();
  markers = [];
  pins = [];
  if (!current) return;
  for (const a of current.around) {
    const dot = el("div", a.scene ? "dot scene" : "dot", el("span", "dot-name", a.name));
    dot.title = `${a.name}: named in the same ${a.scene ? "scene" : "book"}`;
    markers.push(new maplibregl.Marker({ element: dot }).setLngLat([a.lng, a.lat]).addTo(map));
  }
  spots.forEach((s, i) => {
    const pin = el("button", "pin", String(i + 1));
    pin.title = s.title;
    pin.onclick = (e) => { e.stopPropagation(); choose(i); };
    pins.push(pin);
    markers.push(new maplibregl.Marker({ element: pin }).setLngLat([s.lng, s.lat]).addTo(map));
  });
  look();
}

/** Frames the chosen spot with whatever the book names nearby. */
function look() {
  pins.forEach((p, i) => { p.classList.toggle("chosen", i === chosen); p.parentElement?.append(p); });
  if (chosen >= 0) pins[chosen].parentElement?.append(pins[chosen]); // on top
  const s = spots[chosen];
  if (!s || !current) return;
  const box = new maplibregl.LngLatBounds([s.lng, s.lat], [s.lng, s.lat]);
  const far = (a: { lat: number; lng: number }) => new maplibregl.LngLat(a.lng, a.lat).distanceTo(new maplibregl.LngLat(s.lng, s.lat));
  current.around.filter((a) => far(a) < 250_000).sort((a, b) => far(a) - far(b)).slice(0, 4).forEach((a) => box.extend([a.lng, a.lat]));
  map.fitBounds(box, { padding: 90, maxZoom: 11, duration: 700 });
}

function choose(i: number) {
  if (!spots[i]) return;
  chosen = i;
  draw();
  look();
}

function addSpots(found: Spot[]) {
  if (!found.length) return;
  chosen = spots.length;
  spots = [...spots, ...found];
  message = "";
  draw();
  showOnMap();
}

async function search(text: string, button: HTMLButtonElement) {
  const item = current;
  if (!text.trim()) return;
  const at = parseCoordinates(text);
  if (at === "invalid") { message = "Those coordinates don't look right."; draw(); return; }
  if (at) { addSpots([{ title: formatLatLng(at), detail: "Typed coordinates", ...at, save: { source: "coordinates" } }]); return; }
  button.disabled = true;
  button.textContent = "Searching…";
  const { found, failed } = await searchPlaces(text);
  if (current !== item) return;
  if (!found.length) { message = failed ? "The search didn't answer. Try again." : `Nothing found for "${text}".`; draw(); return; }
  addSpots(found.slice(0, 6).map((f) => ({ title: f.name, detail: f.detail, lat: f.lat, lng: f.lng,
    save: { source: f.source, source_id: f.source_id, found_name: f.name, admin1: f.admin1, country_code: f.country_code } })));
}

map.on("click", async (e) => {
  if (!current) return;
  const item = current, { lng, lat } = e.lngLat.wrap();
  const spot: Spot = { title: "Spot on the map", detail: formatLatLng({ lat, lng }), lat, lng, save: { source: "map" } };
  spots = spots.filter((s) => s.save.source !== "map");
  addSpots([spot]);
  const there = await describeSpot(lat, lng); // for the state and country
  if (!there || current !== item || !spots.includes(spot)) return;
  spot.detail = there.detail;
  Object.assign(spot.save, { admin1: there.admin1, country_code: there.country_code });
  draw();
});

async function send(body: object): Promise<boolean> {
  busy = true;
  try {
    const res = await fetch("/api/gnis-review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    message = res.ok ? "" : `Not saved. ${(await res.json()).error}`;
    return res.ok;
  } catch {
    message = "Not saved: the dev server isn't answering.";
    return false;
  } finally { busy = false; }
}

async function decide(decision: Decision) {
  const item = current, s = spots[chosen];
  if (busy || !item || (decision === "accept" && !s)) return;
  if (!await send({ keys: item.keys, decision, name: item.name, canonical: item.canonical, ...(decision === "accept" && { spot: { ...s.save, lat: s.lat, lng: s.lng } }) })) { draw(); return; }
  for (const k of item.keys) loaded.decided[k] = decision;
  history.push(item);
  next();
}

async function undoLast() {
  const item = history.at(-1);
  if (busy || !item) return;
  if (!await send({ keys: item.keys, decision: "undo" })) { draw(); return; }
  history.pop();
  for (const k of item.keys) delete loaded.decided[k];
  tier = item.confidence;
  drawTabs();
  open(item);
}

function skipIt() {
  if (!current) return;
  skipped.delete(current); // to the back of the line, even the second time around
  skipped.add(current);
  next();
}

bookSelect.onchange = next;
find.oninput = next;
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || /^(INPUT|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
  const key = e.key.toLowerCase();
  const act = ({ n: () => decide("none"), f: () => decide("not_real"), s: skipIt, u: undoLast, enter: () => decide("accept") } as Record<string, () => void>)[key];
  if (act) { e.preventDefault(); act(); } else if (/^[1-9]$/.test(key)) choose(+key - 1);
});
next();
