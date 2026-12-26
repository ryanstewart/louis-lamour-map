// The "Fix this place" form. It takes over the side panel, so the map stays usable for picking a spot.
import * as maplibregl from "maplibre-gl";
import { checkCorrection, KINDS, needsPoint, type Correction, type Kind } from "./corrections";
import { describeSpot, lookUpGeoName, searchPlaces, type FoundPlace } from "./geocode";
import { formatLatLng, parseCoordinates, westernTwin, type LatLng } from "./coordinates";
import { isGeoNamesLink, parseGeoNamesId } from "./geonames";
import type { Book, Place } from "./data";
import { el } from "./dom";

type Spot = Pick<Correction, "lat" | "lng" | "source" | "source_id" | "found_name" | "admin1" | "country_code">;

let closeForm: (() => void) | undefined;
export const isReporting = () => !!closeForm;

const join = (...parts: string[]) => parts.filter(Boolean).join(" · ");
function field(label: string, control: HTMLElement): HTMLElement {
  return el("label", "field", el("span", "", label), control);
}
function radio(name: string, value: string, label: string, checked: boolean) {
  const input = el("input", "");
  Object.assign(input, { type: "radio", name, value, checked });
  return el("label", "choice", input, label);
}

export function openReport(map: maplibregl.Map, panel: HTMLElement, place: Place, book: Book | undefined, onClose: () => void) {
  closeForm?.();
  let spot: Spot | undefined;
  let marker: maplibregl.Marker | undefined;
  let pick = 0; // which spot choice is newest, so a slow lookup can't overwrite a later one

  const query = el("input", ""), modern = el("input", ""), note = el("textarea", "");
  Object.assign(query, { type: "search", value: [place.name, place.states[0]].filter(Boolean).join(", ") });
  modern.maxLength = 200; note.maxLength = 500; note.rows = 2;
  const results = el("div", "results"), chosen = el("p", "chosen"), message = el("p", "form-message");
  message.setAttribute("role", "status");
  const find = el("button", "", "Search");
  find.type = "button";
  const credit = el("p", "hint", "Search by USGS, ");
  const osm = el("a", "", "© OpenStreetMap contributors");
  osm.href = "https://www.openstreetmap.org/copyright";
  osm.target = "_blank";
  credit.append(osm, " and GeoNames (Open-Meteo)");
  const modernField = field("Name today", modern);
  const location = el("fieldset", "", el("legend", "", "Where is it?"),
    el("div", "search-row", query, find), results,
    el("p", "hint", "You can also paste GPS coordinates, a map link, or a GeoNames ID or link. Or click the right spot on the map, and drag the pin to adjust it."), chosen,
    credit);
  query.placeholder = "Place name or coordinates";
  query.setAttribute("aria-label", "Place name or coordinates");

  function setSpot(next: Spot, label: string) {
    spot = next;
    chosen.textContent = `Chosen: ${label} (${formatLatLng(next as LatLng)})`;
    if (!marker) {
      marker = new maplibregl.Marker({ color: "#1f6f8b", draggable: true });
      marker.on("dragend", () => pickOnMap(marker!.getLngLat()));
    }
    marker.setLngLat([next.lng!, next.lat!]).addTo(map);
  }
  function choose(f: FoundPlace) {
    pick++;
    setSpot({ lat: f.lat, lng: f.lng, source: f.source, source_id: f.source_id, found_name: f.name, admin1: f.admin1, country_code: f.country_code }, f.name);
    modern.value = f.name;
    map.flyTo({ center: [f.lng, f.lat], zoom: Math.max(map.getZoom(), 9) });
  }
  /** Fills the form from one GeoNames record. If its name isn't the book's, it's offered as today's name. */
  async function useGeoName(id: string) {
    const mine = ++pick;
    find.disabled = true;
    results.replaceChildren("Looking up GeoNames…");
    try {
      const f = await lookUpGeoName(id);
      if (mine !== pick) { results.replaceChildren(); return; } // a spot was picked on the map meanwhile
      if (!f) { results.replaceChildren(`GeoNames has no place with the ID ${id}.`); return; }
      const use = () => {
        choose(f);
        const plain = (s: string) => s.normalize("NFD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
        if (kind() !== "wrong_location" || plain(f.name) === plain(place.name)) return;
        form.querySelector<HTMLInputElement>("input[value=renamed]")!.checked = true;
        refresh();
        results.append(el("p", "hint", `The name is different, so this will show as "${place.name} (now ${f.name})". To fix only the location, choose "${KINDS.wrong_location}" above.`));
      };
      const row = option(f.name, join(f.detail, `GeoNames ${id}`), () => { results.querySelector(".hint")?.remove(); use(); });
      results.replaceChildren(row);
      row.classList.add("picked");
      use();
    } catch {
      // GeoNames' "not found" answer is blocked by the browser (no CORS header), so it can't be told from an outage.
      results.replaceChildren(`Couldn't get GeoNames ${id}. Check the ID, or try again in a moment.`);
    } finally {
      find.disabled = false;
    }
  }
  /** Uses an exact point, then looks up what's nearby to fill in the state or country. */
  async function choosePoint({ lat, lng }: LatLng, source: "map" | "coordinates", label: string) {
    const mine = ++pick;
    setSpot({ lat, lng, source }, label);
    const near = await describeSpot(lat, lng);
    if (near && mine === pick) {
      setSpot({ lat, lng, source, admin1: near.admin1, country_code: near.country_code }, `near ${near.name}`);
    }
  }
  const pickOnMap = (at: maplibregl.LngLat) => {
    results.querySelector(".picked")?.classList.remove("picked");
    return choosePoint(at.wrap(), "map", "spot on the map");
  };

  /** A row in the results list. */
  function option(title: string, detail: string, use: () => void) {
    const b = el("button", "result", el("strong", "", title), el("span", "", detail));
    b.type = "button";
    b.onclick = () => {
      results.querySelector(".picked")?.classList.remove("picked");
      b.classList.add("picked");
      use();
    };
    return b;
  }
  function offerPoint(point: LatLng, detail: string) {
    return option(`Use ${formatLatLng(point)}`, detail, () => {
      void choosePoint(point, "coordinates", "these coordinates");
      map.flyTo({ center: [point.lng, point.lat], zoom: Math.max(map.getZoom(), 9) });
    });
  }
  const onMapClick = (e: maplibregl.MapMouseEvent) => { if (needsPoint(kind())) void pickOnMap(e.lngLat); };

  async function runSearch() {
    if (!query.value.trim()) return;
    const id = parseGeoNamesId(query.value);
    if (id) return useGeoName(id);
    if (isGeoNamesLink(query.value)) {
      results.replaceChildren("That GeoNames link isn't for one place. Open the place there, then copy its address, like geonames.org/5490263.");
      return;
    }
    const point = parseCoordinates(query.value);
    if (point === "invalid") {
      results.replaceChildren(/^https?:/i.test(query.value.trim())
        ? "There are no coordinates in that link. Short links hide them: open it, then copy the full address or the coordinates."
        : "Those look like coordinates, but they don't add up. Try a form like 35.687, -105.938 or 35°41'13\"N 105°56'16\"W.");
      return;
    }
    if (point) {
      const west = westernTwin(query.value, point);
      results.replaceChildren(offerPoint(point, west ? "As typed: east of Greenwich, in Asia" : "Set the location to exactly this point"),
        ...(west ? [offerPoint(west, "West, in North America. Is the minus sign missing?")] : []));
      return;
    }
    find.disabled = true;
    results.replaceChildren("Searching…");
    try {
      const { found, failed } = await searchPlaces(query.value.trim());
      results.replaceChildren(...found.map((f) => option(f.name, f.detail, () => choose(f))));
      if (failed) results.append(el("p", "hint", "Some search services didn't answer, so this may be incomplete."));
      else if (!found.length) results.replaceChildren("Nothing found. Try another spelling, or click the map.");
    } catch {
      results.replaceChildren("Place search isn't answering. Try again, or click the map.");
    }
    find.disabled = false;
  }
  find.onclick = runSearch;
  // Pasting a whole ID or link is enough: no need to press Search.
  query.onpaste = () => setTimeout(() => { if (parseGeoNamesId(query.value)) void runSearch(); });
  query.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); void runSearch(); } };

  const form = el("form", "report");
  const kind = () => new FormData(form).get("kind") as Kind;
  const submit = el("button", "primary", import.meta.env.DEV ? "Save fix" : "Send report");
  const cancel = el("button", "", "Cancel");
  cancel.type = "button";
  const refresh = () => {
    location.hidden = !needsPoint(kind());
    modernField.hidden = kind() !== "renamed";
    marker?.getElement().classList.toggle("hidden", location.hidden);
  };
  form.append(
    el("h2", "", "Fix a place"),
    el("p", "", el("strong", "", place.name), place.canonical === place.name ? "" : ` (${place.canonical})`),
    el("fieldset", "", el("legend", "", "What's wrong?"),
      ...Object.entries(KINDS).map(([value, label], i) => radio("kind", value, label, i === 0))),
    location, modernField,
    ...(book ? [el("fieldset", "", el("legend", "", "Fix it in"),
      radio("scope", "all", "Every book that mentions it", true), radio("scope", "book", `Only ${book.title}`, false))] : []),
    field("Note (optional)", note), message, el("div", "form-buttons", submit, cancel));
  form.onchange = refresh;
  refresh();

  const close = () => {
    closeForm = undefined;
    map.off("click", onMapClick);
    marker?.remove();
    document.body.classList.remove("reporting");
    map.getCanvas().style.cursor = "";
    onClose();
  };
  cancel.onclick = close;

  form.onsubmit = async (e) => {
    e.preventDefault();
    const correction = checkCorrection({
      kind: kind(), place_key: place.place_key, place_name: place.name, canonical: place.canonical,
      book_id: new FormData(form).get("scope") === "book" ? book?.book_id : undefined,
      modern_name: modern.value, note: note.value, ...spot,
    });
    if (typeof correction === "string") { message.textContent = correction; return; }
    submit.disabled = true;
    message.textContent = "Saving…";
    try {
      const res = await fetch("/api/corrections", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(correction),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error);
      if (body.applied) { window.location.reload(); return; } // local dev server: the map data was rebuilt
      form.replaceChildren(el("h2", "", "Thank you"),
        el("p", "", body.message ?? "Your report was sent. The map changes once it's been reviewed."), el("div", "form-buttons", cancel));
      cancel.textContent = "Done";
    } catch (err) {
      message.textContent = (err as Error).message || "That didn't go through. Please try again.";
      submit.disabled = false;
    }
  };

  closeForm = close;
  document.body.classList.add("reporting");
  map.getCanvas().style.cursor = "crosshair";
  map.on("click", onMapClick);
  panel.replaceChildren(form);
  panel.scrollTop = 0;
  panel.hidden = false;
}
