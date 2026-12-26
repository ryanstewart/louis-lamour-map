import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGeoNamesId } from "../src/geonames.ts";
import { parseCoordinates } from "../src/coordinates.ts";

for (const text of ["5490263", " 5490263 ", "geonameid: 5490263", "geonameId=5490263", "GeoNames 5490263", "geonames:5490263", "https://www.geonames.org/5490263/santa-fe.html",
  "https://www.geonames.org/5490263", "http://geonames.org/5490263/", "www.geonames.org/5490263/santa-fe.html", "https://sws.geonames.org/5490263/about.rdf",
  "http://api.geonames.org/getJSON?geonameId=5490263&username=demo"]) {
  test(`finds the ID in ${JSON.stringify(text)}`, () => assert.equal(parseGeoNamesId(text), "5490263"));
}
for (const text of ["", "0", "Santa Fe", "Fort 45", "35.68694", "35.68694, -105.93778", "35 -105", "https://www.geonames.org/", "https://www.geonames.org/search.html?q=santa+fe",
  "https://example.com/5490263", "https://notgeonames.org/5490263", "https://www.google.com/maps/@35.6,-105.9,15z"]) {
  test(`finds no ID in ${JSON.stringify(text)}`, () => assert.equal(parseGeoNamesId(text), undefined));
}
test("coordinates are still coordinates", () => assert.deepEqual(parseCoordinates("35.5, -105.5"), { lat: 35.5, lng: -105.5 }));
