import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCoordinates, westernTwin } from "../src/coordinates.ts";

// All of these are Santa Fe, New Mexico.
const SANTA_FE = [
  "35.68694, -105.93778", "35.68694,-105.93778", "35.68694 -105.93778", "(35.68694, -105.93778)", "+35.68694; -105.93778", "35.68694 / -105.93778",
  "35.68694° N, 105.93778° W", "35.68694N 105.93778W", "N35.68694 W105.93778", "N 35.68694, W 105.93778", "105.93778° W, 35.68694° N", "W105.93778 N35.68694",
  "35.68694 N, -105.93778 W", "lat: 35.68694, lng: -105.93778", "Latitude 35.68694 Longitude -105.93778", "35.68694°, -105.93778°", "-105.93778, 35.68694",
  `35°41'13"N 105°56'16"W`, `35° 41' 13" N, 105° 56' 16" W`, "35°41′13″N 105°56′16″W", "35º41’13”N, 105º56’16”W", "35°41'13''N 105°56'16''W",
  "35 41 13 N 105 56 16 W", "35-41-13N 105-56-16W", "N35°41'13\" W105°56'16\"", "35 41 13, -105 56 16", "35 41 13 -105 56 16", `35°41'13", -105°56'16"`,
  "35° 41.2164' N, 105° 56.2668' W", "N 35° 41.2164 W 105° 56.2668", "35 41.2164, -105 56.2668", "35 deg 41 min 13 sec north, 105 deg 56 min 16 sec west",
  "35.68694\u00a0N, 105.93778\u00a0W", "35.68694, \u2212105.93778", "  35.68694,\n-105.93778 ", "geo:35.68694,-105.93778",
  "https://www.google.com/maps/@35.68694,-105.93778,15z", "https://www.google.com/maps/place/Santa+Fe/@35.1,-105.1,11z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d35.68694!4d-105.93778",
  "https://maps.google.com/?q=35.68694,-105.93778", "https://www.google.com/maps/search/35.68694,+-105.93778", "https://www.google.com/maps?q=35.68694%2C-105.93778",
  "https://www.openstreetmap.org/?mlat=35.68694&mlon=-105.93778#map=12/35.1/-105.1", "https://www.openstreetmap.org/#map=12/35.68694/-105.93778",
  "https://maps.apple.com/?ll=35.68694,-105.93778&z=12",
];
for (const text of SANTA_FE) {
  test(`reads ${JSON.stringify(text)}`, () => {
    const p = parseCoordinates(text);
    assert.ok(p && p !== "invalid", `got ${p}`);
    assert.ok(Math.abs(p.lat - 35.68694) < 2e-4 && Math.abs(p.lng + 105.93778) < 2e-4, JSON.stringify(p));
  });
}
test("keeps the southern and eastern halves straight", () => {
  assert.deepEqual(parseCoordinates("33.5° S, 151.25° E"), { lat: -33.5, lng: 151.25 });
  assert.deepEqual(parseCoordinates("-0 30 0, 0 30 0"), { lat: -0.5, lng: 0.5 });
  assert.deepEqual(parseCoordinates("50.155, -5.071"), { lat: 50.155, lng: -5.071 });
});
for (const name of ["Santa Fe", "Horse Springs, New Mexico", "Fort 45", "40 Mile Creek", "Section 5 6", "Route 66, Arizona", "", "West", "1849", "N"]) {
  test(`treats ${JSON.stringify(name)} as a name`, () => assert.equal(parseCoordinates(name), undefined));
}
for (const text of ["95.2, 200.1", "35 75 10 N 105 56 16 W", "35.6 N 36.2 N", "35.6 N, 105.9", "35,687; -105,938", "35,5 -105,9", "1, 2, 3", "https://maps.app.goo.gl/abc123"]) {
  test(`rejects ${JSON.stringify(text)}`, () => assert.equal(parseCoordinates(text), "invalid"));
}
test("offers the western twin only when the direction is missing", () => {
  const twin = (s: string) => westernTwin(s, parseCoordinates(s) as { lat: number; lng: number });
  assert.deepEqual(twin("35.687, 105.938"), { lat: 35.687, lng: -105.938 });
  assert.equal(twin("35.687 N, 105.938 E"), undefined);
  assert.equal(twin("35.687, -105.938"), undefined);
  assert.equal(twin("37.888, 4.779"), undefined);
});
