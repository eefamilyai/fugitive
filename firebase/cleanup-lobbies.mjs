// Finds lobbies nobody has touched for a while (everyone closed the app instead of leaving) and deletes them.
//   node cleanup-lobbies.mjs                      list them, change nothing
//   node cleanup-lobbies.mjs --delete             delete them, including the locations and chat inside
//   node cleanup-lobbies.mjs --hours 24           change the age limit (default 48)
// Uses your Firebase CLI login and the default project in .firebaserc.
import { execSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const remove = args.includes("--delete");
const hours = args.includes("--hours") ? Number(args[args.indexOf("--hours") + 1]) : 48;
if (!(hours >= 1)) { console.error("--hours must be 1 or more"); process.exit(1); }

const firebase = (command) => execSync(`firebase ${command}`, {
  cwd: dirname(fileURLToPath(import.meta.url)), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024,
});
const read = (path, flags = "") => JSON.parse(firebase(`database:get "${path}" ${flags}`));

const codes = Object.keys(read("/lobbies", "--shallow") ?? {}).filter((c) => /^[A-Z0-9]{6}$/.test(c));
let old = 0;
for (const code of codes) {
  const created = Number(read(`/lobbies/${code}/info/createdAt`) ?? 0);
  const members = Object.values(read(`/lobbies/${code}/members`) ?? {});
  const last = Math.max(created, ...members.map((m) => Number(m?.lastActive ?? 0)));
  const idle = (Date.now() - last) / 3_600_000;
  if (idle < hours) { console.log(`${code}  active ${idle.toFixed(1)} h ago, kept`); continue; }
  old++;
  if (remove) firebase(`database:remove "/lobbies/${code}" --force`);
  console.log(`${code}  idle since ${last ? new Date(last).toISOString().slice(0, 16) : "unknown"}${remove ? ", deleted" : ""}`);
}
console.log(`${old} of ${codes.length} lobbies idle for more than ${hours} h.${old && !remove ? " Run again with --delete to remove them." : ""}`);
