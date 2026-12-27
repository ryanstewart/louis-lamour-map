// How far can the GNIS matches be trusted?  Usage: npm run gnis:check
//  1. Hides the point of places we already know, matches them again, and counts how many land in the right spot.
//  2. Matches unmapped names against the surroundings of the wrong book. Anything "high" there is coincidence.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { distance, judge, lookups, norm, readGnis } from "./gnis.mjs";
import { readContext } from "./match-context.mjs";
import { candidates } from "./match-gnis.mjs";

const dir = fileURLToPath(new URL("../data/gnis", import.meta.url));
const evidence = JSON.parse(readFileSync(`${dir}/evidence.json`, "utf8"));
const ctx = readContext(evidence);
const known = evidence.places.filter((p) => p.lat != null && !p.whole && !p.approx && !p.country && p.states.length === 1);
const todo = candidates(evidence, ctx);
const byName = await readGnis(dir, new Set([...known, ...todo].flatMap((p) => [...lookups(p).keys()])));

const tally = () => ({ high: [0, 0], medium: [0, 0], low: [0, 0], "long shot": [0, 0], none: 0 });
const pct = ([ok, n]) => `${ok}/${n}${n ? ` (${Math.round((100 * ok) / n)}%)` : ""}`;
for (const [title, hide] of [["Known places, state given", false], ["Known places, state hidden", true]]) {
  const t = tally(), wrong = [];
  for (const p of known) {
    const c = ctx.around(p.place_key);
    const r = judge(hide ? { ...p, states: [] } : p, hide ? { ...c, parent: undefined } : c, byName);
    if (!r) { t.none++; continue; }
    const off = distance([p.lng, p.lat], r.top.f), ok = off < (r.top.f.from ? 60 : 30);
    t[r.confidence][1]++;
    if (ok) t[r.confidence][0]++; else if (r.confidence === "high") wrong.push(`${p.canonical} -> ${r.top.f.name}, ${r.top.f.cls}, ${r.top.f.county} ${r.top.f.state} (${Math.round(off)} km off)`);
  }
  console.log(`${title}: high ${pct(t.high)}, medium ${pct(t.medium)}, low ${pct(t.low)}, long shot ${pct(t["long shot"])}, no candidate ${t.none}`);
  if (process.argv.includes("-v")) console.log(wrong.slice(0, 30).map((w) => `    ${w}`).join("\n"));
}
const usBooks = [...ctx.byBook.keys()].filter((b) => { const { anchors } = ctx.around(ctx.byBook.get(b)[0][0], ctx.byBook.get(b)); return anchors.length >= 8; });
const vague = todo.filter((p) => !p.states.length);
let real = 0, chance = 0;
const T = 5;
vague.forEach((p, i) => {
  if (judge(p, ctx.around(p.place_key), byName)?.confidence === "high") real++;
  for (let k = 1; k <= T; k++) {
    const book = usBooks[(i * 7 + k * 31) % usBooks.length], rows = ctx.byBook.get(book);
    if (ctx.byPlace.get(p.place_key).some((m) => m[1] === book)) continue;
    if (judge(p, ctx.around(p.place_key, [rows[(i * 13 + k * 101) % rows.length]]), byName)?.confidence === "high") chance++;
  }
});
console.log(`Unmapped, no state given (${vague.length}): ${real} high in their own book; ${(chance / T).toFixed(1)} high in a random wrong book (so roughly ${Math.round((100 * chance) / T / real)}% may be coincidence)`);
