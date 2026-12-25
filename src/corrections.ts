// What a place correction looks like. Shared by the form, the Cloudflare Worker, the local dev
// server and the scripts, so they all accept exactly the same thing.

export const KINDS = {
  wrong_location: "The location is wrong or missing",
  renamed: "It goes by a different name today",
  not_real: "It's fictional, or can't be located",
  other: "Something else",
} as const;
export type Kind = keyof typeof KINDS;

export interface Correction {
  kind: Kind;
  place_key: string;
  /** Name and full name as shown when it was reported, so reports make sense on their own. */
  place_name: string; canonical: string;
  /** Set when the fix is only for one book. */
  book_id?: string;
  /** Today's name, for a renamed place. The map keeps the book's name. */
  modern_name?: string;
  lat?: number; lng?: number;
  /** Where the point came from: a search result, typed coordinates, or a click on the map. */
  source?: "usgs" | "openstreetmap" | "geonames" | "coordinates" | "map";
  source_id?: string; found_name?: string; admin1?: string; country_code?: string;
  note?: string;
}
/** A correction once stored. Only accepted ones change the map. */
export interface StoredCorrection extends Correction {
  id: string; created_at: string; from: "local" | "public"; status: "pending" | "accepted" | "rejected";
}

export const needsPoint = (kind: Kind) => kind === "wrong_location" || kind === "renamed";

/** Returns a clean copy holding only known fields, or a message saying what's wrong. */
export function checkCorrection(input: unknown): Correction | string {
  if (typeof input !== "object" || !input) return "Not a correction.";
  const raw = input as Record<string, unknown>;
  const text = (key: string, max: number): string | undefined => {
    const v = raw[key];
    // Control characters could garble a terminal when reports are listed there.
    return typeof v === "string" ? v.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, max) || undefined : undefined;
  };
  const number = (key: string, max: number): number | undefined => {
    const v = raw[key];
    return typeof v === "number" && Math.abs(v) <= max ? Math.round(v * 1e5) / 1e5 : undefined;
  };
  const kind = raw.kind as Kind;
  if (typeof kind !== "string" || !Object.hasOwn(KINDS, kind)) return "Choose what's wrong.";
  const place_key = text("place_key", 300), place_name = text("place_name", 200);
  if (!place_key || !place_name) return "The place is missing.";
  const out: Correction = { kind, place_key, place_name, canonical: text("canonical", 300) ?? place_name };
  const book_id = text("book_id", 200), note = text("note", 500);
  if (book_id) out.book_id = book_id;
  if (note) out.note = note;
  if (kind === "other" && !note) return "Add a note saying what's wrong.";
  if (needsPoint(kind)) {
    const lat = number("lat", 90), lng = number("lng", 180);
    if (lat === undefined || lng === undefined) return "Pick the right spot from the search, or on the map.";
    Object.assign(out, { lat, lng, source: ["usgs", "openstreetmap", "geonames", "coordinates"].includes(raw.source as string) ? raw.source : "map" });
    for (const [key, max] of [["source_id", 40], ["found_name", 200], ["admin1", 100]] as const) {
      const v = text(key, max);
      if (v) out[key] = v;
    }
    const cc = text("country_code", 2)?.toUpperCase();
    if (cc && /^[A-Z]{2}$/.test(cc)) out.country_code = cc;
  }
  if (kind === "renamed") {
    out.modern_name = text("modern_name", 200);
    if (!out.modern_name) return "Add the name it goes by today.";
  }
  return out;
}
