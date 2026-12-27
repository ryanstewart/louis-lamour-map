import assert from "node:assert/strict";
import { test } from "node:test";
// @ts-ignore plain JavaScript module
import { distance, fit, judge, lookups, norm } from "../scripts/gnis.mjs";

const at = (id: string, name: string, cls: string, state: string, lng: number, lat: number, extra = {}) => ({ id, name, cls, state, county: "", at: [lng, lat], ...extra });
const index = (...features: any[]) => {
  const out = new Map();
  for (const f of features) out.set(norm(f.name), [...(out.get(norm(f.name)) ?? []), { f, variant: false }]);
  return out;
};
const place = (name: string, place_type: string, states: string[] = []) => ({ name, place_type, states, canonical: `${name}, ${states[0] ?? "unknown"}` });
const near = (lng: number, lat: number) => ({ anchors: [{ at: [lng, lat], weight: 1, near: true }], hints: new Map(), parent: undefined });

test("names are compared without accents, apostrophes or abbreviations", () => {
  assert.equal(norm("Mt. Cañon's (historical)"), "mount canons");
  assert.ok(lookups(place("Walker's Pass", "pass_or_canyon")).has("walker pass"));
  assert.ok(lookups(place("Strawberry", "river")).has("strawberry river"));
});
test("the kind of feature has to fit", () => {
  assert.equal(fit("rock creek", "river", "Stream"), "good");
  assert.equal(fit("blue hill", "town", "Summit"), "weak");
  assert.equal(fit("rock creek", "river", "Summit"), null);
});
test("a rare name beside the story is sure", () => {
  const r = judge(place("Polk Mesa", "mountain"), near(-108, 34), index(at("1", "Polk Mesa", "Summit", "New Mexico", -108.1, 34.1)));
  assert.equal(r.confidence, "high");
});
test("the same name far from the story isn't", () => {
  const r = judge(place("Polk Mesa", "mountain"), near(-80, 40), index(at("1", "Polk Mesa", "Summit", "New Mexico", -108.1, 34.1)));
  assert.equal(r.confidence, "long shot");
});
test("two equally good places are left for a person", () => {
  const r = judge(place("Dry Creek", "river"), near(-108, 34), index(at("1", "Dry Creek", "Stream", "New Mexico", -108.3, 34), at("2", "Dry Creek", "Stream", "New Mexico", -107.7, 34)));
  assert.notEqual(r.confidence, "high");
});
test("a river counts as in the states it crosses, not just at its mouth", () => {
  const animas = at("1", "Animas River", "Stream", "New Mexico", -108.2, 36.7, { from: [-107.6, 37.9] });
  const r = judge(place("Animas River", "river", ["Colorado"]), near(-107.9, 37.3), index(animas));
  assert.equal(r.top.inState, true);
  assert.equal(r.confidence, "high");
  assert.ok(distance([-107.9, 37.3], animas) < 10);
});
test("a well in the right state but far from the story isn't sure", () => {
  const r = judge(place("Tule Wells", "ranch_or_site", ["Arizona"]), near(-113.7, 32.2), index(at("1", "Tule Wells", "Well", "Arizona", -109.9, 32.2)));
  assert.equal(r.confidence, "medium");
});
