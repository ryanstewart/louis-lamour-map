// Place search, using three free services that need no key:
//   USGS         US place names, including creeks, canyons, springs and old settlements.
//   Nominatim    OpenStreetMap search. Worldwide, and knows many old names (Constantinople).
//   Open-Meteo   GeoNames data. Worldwide towns, with some old names.
//
// Nominatim's usage policy allows at most one request a second for the whole site, only for searches a
// person starts, and forbids search-as-you-type: https://operations.osmfoundation.org/policies/nominatim/
// So: search on a button press, wait between requests, and remember answers.
import type { Correction } from "./corrections";

export interface FoundPlace {
  name: string; detail: string; lat: number; lng: number;
  source: NonNullable<Correction["source"]>; source_id: string; admin1?: string; country_code?: string;
}

const STATES = new Map(`Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY`
  .split(",").map((s) => [s.slice(0, -3), s.slice(-2)] as const));
const stateByCode = new Map([...STATES].map(([name, code]) => [code, name]));

/** "Horse Springs, New Mexico" -> the name, and the state if one is given after it. */
function splitQuery(query: string) {
  const text = query.trim().replace(/,?\s*USA?$/i, "");
  const state = [...STATES.keys()].filter((s) => new RegExp(`[\\s,]${s}$`, "i").test(text)).sort((a, b) => b.length - a.length)[0];
  const name = (state ? text.slice(0, -state.length) : text).split(",")[0].trim();
  return { name, state };
}

const cache = new Map<string, Promise<any>>();
function getJson(url: string): Promise<any> {
  if (!cache.has(url)) {
    const answer = fetch(url, { signal: AbortSignal.timeout(10_000) }).then((res) => {
      if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
      return res.json();
    });
    answer.catch(() => cache.delete(url)); // let a failed one be tried again
    cache.set(url, answer);
  }
  return cache.get(url)!;
}

let nextTurn = 0;
async function nominatim(path: string): Promise<any> {
  const url = `https://nominatim.openstreetmap.org/${path}&format=jsonv2&accept-language=en&addressdetails=1`;
  if (!cache.has(url)) {
    const wait = nextTurn - Date.now();
    nextTurn = Math.max(nextTurn, Date.now()) + 1100;
    if (wait > 0) await new Promise((done) => setTimeout(done, wait));
  }
  return getJson(url);
}

const join = (...parts: (string | undefined)[]) => [...new Set(parts.filter(Boolean))].join(", ");

function fromNominatim(r: any): FoundPlace {
  const a = r.address ?? {}, type = (r.addresstype ?? r.type ?? "").replaceAll("_", " ");
  return { name: r.name || r.display_name.split(",")[0], lat: +r.lat, lng: +r.lon, detail: join(type, a.county, a.state, a.country),
    source: "openstreetmap", source_id: `${r.osm_type?.[0]?.toUpperCase() ?? ""}${r.osm_id}`, admin1: a.state, country_code: a.country_code?.toUpperCase() };
}
const NOT_PLACES = /^(highway|shop|amenity|office|building|craft|railway|aeroway)$/;
const searchOsm = async (query: string) =>
  (await nominatim(`search?limit=8&q=${encodeURIComponent(query)}`)).filter((r: any) => !NOT_PLACES.test(r.category)).map(fromNominatim);

async function searchGeoNames(name: string, state?: string): Promise<FoundPlace[]> {
  const { results = [] } = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&name=${encodeURIComponent(name)}`);
  return results.filter((r: any) => !state || r.admin1 === state).slice(0, 5).map((r: any) => ({
    name: r.name, lat: r.latitude, lng: r.longitude, detail: join(r.admin2, r.admin1, r.country),
    source: "geonames", source_id: String(r.id), admin1: r.admin1, country_code: r.country_code }));
}

/** GeoNames' own public record, which covers every feature but comes as XML. Undefined if the ID doesn't exist. */
async function geoNamesRecord(id: string) {
  const res = await fetch(`https://sws.geonames.org/${id}/about.rdf`, { signal: AbortSignal.timeout(10_000) });
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`geonames.org answered ${res.status}`);
  const xml = new DOMParser().parseFromString(await res.text(), "text/xml");
  const tag = (name: string) => xml.getElementsByTagNameNS("*", name)[0];
  const name = tag("name")?.textContent, lat = parseFloat(tag("lat")?.textContent ?? ""), lng = parseFloat(tag("long")?.textContent ?? "");
  if (!name || Number.isNaN(lat) || Number.isNaN(lng)) return undefined;
  return { name, lat, lng, country_code: tag("countryCode")?.textContent ?? undefined,
    parent: tag("parentADM1")?.getAttribute("rdf:resource")?.match(/\d+/)?.[0] };
}

/** One GeoNames place by its ID. Throws if the lookup failed, which includes most unknown IDs. */
export async function lookUpGeoName(id: string): Promise<FoundPlace | undefined> {
  const quick = (n: string) => getJson(`https://geocoding-api.open-meteo.com/v1/get?language=en&id=${n}`).catch(() => undefined);
  const r = await quick(id);
  if (r?.name && typeof r.latitude === "number") {
    return { name: r.name, lat: r.latitude, lng: r.longitude, detail: join(r.admin2, r.admin1, r.country), source: "geonames", source_id: id,
      admin1: r.admin1, country_code: r.country_code };
  }
  const record = await geoNamesRecord(id);
  if (!record) return undefined;
  const { parent, ...place } = record;
  const admin1: string | undefined = !parent || parent === id ? undefined
    : (await quick(parent))?.name ?? (await geoNamesRecord(parent).catch(() => undefined))?.name;
  const country = place.country_code && new Intl.DisplayNames(["en"], { type: "region" }).of(place.country_code);
  return { ...place, admin1, detail: join(admin1, country), source: "geonames", source_id: id };
}

// Layers of the USGS service: towns, landforms, streams, other water, crossings, and historical places.
const USGS_LAYERS = [3, 5, 6, 7, 10, 12];
async function searchUsgs(name: string, state?: string): Promise<FoundPlace[]> {
  const text = name.toUpperCase().replace(/[^\p{L}\p{N} .'’-]/gu, "").replace(/['’]/g, "%"); // USGS writes "Robbers Roost"
  if (text.length < 3) return [];
  const where = `(UPPER(gaz_name) LIKE '${text}%' OR UPPER(gaz_name) LIKE '% ${text}%')${state ? ` AND state_alpha = '${STATES.get(state)}'` : ""}`;
  const answers = await Promise.all(USGS_LAYERS.map((layer) => getJson(
    `https://carto.nationalmap.gov/arcgis/rest/services/geonames/MapServer/${layer}/query?f=json&outSR=4326&resultRecordCount=40`
    + `&outFields=gaz_id,gaz_name,gaz_featureclass,state_alpha,county_name&where=${encodeURIComponent(where)}`)));
  if (answers.every((a) => a.error)) throw new Error("USGS search failed");
  return answers.flatMap((a) => a.features ?? []).flatMap(({ attributes: a, geometry: g }: any) => {
    const [lng, lat] = g?.points?.[0] ?? [g?.x, g?.y];
    const admin1 = stateByCode.get(a.state_alpha);
    return typeof lat !== "number" ? [] : [{ name: a.gaz_name, lat, lng, detail: join(a.gaz_featureclass, a.county_name, admin1, "United States"),
      source: "usgs" as const, source_id: String(a.gaz_id), admin1, country_code: "US" }];
  });
}

/** Searches every service. `failed` is true when some didn't answer, so the list may be incomplete. */
export async function searchPlaces(query: string): Promise<{ found: FoundPlace[]; failed: boolean }> {
  const { name, state } = splitQuery(query);
  const answers = await Promise.allSettled([searchUsgs(name, state), searchOsm(query), searchGeoNames(name, state)]);
  const lists = answers.map((a) => (a.status === "fulfilled" ? a.value as FoundPlace[] : []));
  const wanted = name.toLowerCase();
  // Exact names first. Otherwise each service's own order, with USGS (which has no ranking) by shortest name.
  const score = (f: FoundPlace) => (f.name.toLowerCase() === wanted ? 0 : f.source === "usgs" ? 2 + f.name.length / 100 : 1);
  const all = lists.flat().sort((a, b) => score(a) - score(b));
  // The services often know the same place: keep the first with one name within about 10 km.
  const found = all.filter((a, i) => !all.slice(0, i).some((b) =>
    a.name.toLowerCase() === b.name.toLowerCase() && Math.abs(a.lat - b.lat) < 0.1 && Math.abs(a.lng - b.lng) < 0.1)).slice(0, 15);
  return { found, failed: answers.some((a) => a.status === "rejected") };
}

/** What's at a spot picked on the map. Best effort: a pin is still fine without it. */
export async function describeSpot(lat: number, lng: number): Promise<FoundPlace | undefined> {
  try {
    const r = await nominatim(`reverse?zoom=12&lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}`);
    return r.error ? undefined : fromNominatim(r);
  } catch { return undefined; }
}
