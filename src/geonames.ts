/** The GeoNames ID in a geonames.org link, "geonameid 5490263" or a bare number. Undefined if there isn't one. */
export function parseGeoNamesId(input: string): string | undefined {
  const text = input.trim();
  const match = text.match(/^\d{1,10}$/)
    ?? text.match(/^geo\s?names?(?:\s?id)?\s*[:=#]?\s*(\d{1,10})$/i)
    ?? text.match(/^(?:https?:\/\/)?(?:[a-z]+\.)?geonames\.org\/(\d{1,10})(?:[/?#]|$)/i)
    ?? text.match(/^(?:https?:\/\/)?(?:[a-z]+\.)?geonames\.org\/.*[?&]geonameId=(\d{1,10})(?:[&#]|$)/i);
  const id = match && Number(match[1] ?? match[0]);
  return id ? String(id) : undefined;
}
export const isGeoNamesLink = (input: string) => /^(https?:\/\/)?([a-z]+\.)?geonames\.org(\/|$)/i.test(input.trim());
