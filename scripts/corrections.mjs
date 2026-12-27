// Review place corrections.
//   npm run corrections                    list the ones waiting for review
//   npm run corrections -- pull            fetch new reports from the live site (needs `npx wrangler login` once)
//   npm run corrections -- accept <id>...  use them, and rebuild the map data
//   npm run corrections -- reject <id>...
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkCorrection, KINDS } from "../src/corrections.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const file = `${root}data/corrections.jsonl`;

export const readCorrections = () =>
  existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
export const addCorrection = (c) => appendFileSync(file, JSON.stringify(c) + "\n");
export const removeCorrections = (which) => writeFileSync(file, readCorrections().filter((c) => !which(c)).map((c) => JSON.stringify(c) + "\n").join(""));
export const rebuild = () => execFileSync(process.execPath, [`${root}scripts/build-data.mjs`], { cwd: root, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });

function show(c) {
  const at = c.lat == null ? "" : `\n    to: ${c.found_name ?? (c.source === "coordinates" ? "typed coordinates" : "a spot picked on the map")} (${c.lat}, ${c.lng})  http://localhost:5173/#map=10/${c.lat}/${c.lng}`;
  console.log(`${c.id.slice(0, 8)}  ${c.canonical}${c.book_id ? `  [only ${c.book_id}]` : ""}\n    ${KINDS[c.kind]}${c.modern_name ? `: now ${c.modern_name}` : ""}${at}${c.note ? `\n    note: ${c.note}` : ""}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command = "list", ...ids] = process.argv.slice(2);
  const all = readCorrections();
  if (command === "list") {
    const waiting = all.filter((c) => c.status === "pending");
    waiting.forEach(show);
    console.log(`${waiting.length} waiting, ${all.filter((c) => c.status === "accepted").length} accepted, ${all.filter((c) => c.status === "rejected").length} rejected`);
  } else if (command === "pull") {
    const out = execFileSync("npx", ["wrangler", "d1", "execute", "louis-lamour-map-corrections", "--remote", "--json",
      "--command", "SELECT id, created_at, data FROM corrections ORDER BY created_at"], { cwd: root, encoding: "utf8", stdio: ["inherit", "pipe", "inherit"] });
    const known = new Set(all.map((c) => c.id));
    let added = 0;
    for (const row of JSON.parse(out)[0].results) {
      const correction = checkCorrection(JSON.parse(row.data));
      if (known.has(row.id) || typeof correction === "string") continue;
      addCorrection({ id: row.id, created_at: row.created_at, from: "public", status: "pending", ...correction });
      added++;
    }
    console.log(`${added} new. Run "npm run corrections" to see what's waiting.`);
  } else if ((command === "accept" || command === "reject") && ids.length) {
    for (const id of ids) {
      const found = all.filter((c) => c.id.startsWith(id));
      if (found.length !== 1) { console.error(`"${id}" matches ${found.length} corrections; nothing changed.`); process.exit(1); }
      found[0].status = command === "accept" ? "accepted" : "rejected";
    }
    writeFileSync(file, all.map((c) => JSON.stringify(c) + "\n").join(""));
    console.log(rebuild());
  } else {
    console.error("Use: npm run corrections -- [list | pull | accept <id> | reject <id>]");
    process.exit(1);
  }
}
