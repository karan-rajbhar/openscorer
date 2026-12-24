// @ts-nocheck
// The built server, in a box as small as the live one: does it make every file, how fast, and how much memory does it take?
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const B = "http://127.0.0.1:3099", OUT = "trial-out";
mkdirSync(OUT, { recursive: true });
initializeApp({ projectId: "demo-openscorer" });
const db = getFirestore();
const T = "850e8400-e29b-41d4-a716-446655440003";
for (const [c, doc] of Object.entries(JSON.parse(readFileSync("scripts/trial/auction.json", "utf8")))) await db.doc(`${c}/${T}`).set(doc);

const box = () => execSync(`docker stats --no-stream --format '{{.MemUsage}} cpu {{.CPUPerc}}' built`).toString().trim();
for (let i = 0; i < 90; i++) {
  if (await fetch(`${B}/api/health`).then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
console.log("up:", box());
const M = "950e8400-e29b-41d4-a716-44665544000", C = "650e8400-e29b-41d4-a716-446655440001";
const one = async (name, path) => {
  const t = performance.now();
  try {
    const r = await fetch(B + path);
    const body = Buffer.from(await r.arrayBuffer());
    const ms = Math.round(performance.now() - t);
    if (name) {
      const type = r.headers.get("content-type");
      if (type === "application/pdf") writeFileSync(`${OUT}/${name}.pdf`, body);
      console.log(name.padEnd(14), r.status, type, body.length, `${ms} ms`, type?.startsWith("text/plain") ? body.toString() : "", r.headers.get("location") ?? "");
    }
    return { ok: r.ok, ms };
  } catch (e) {
    if (name) console.log(name, "FAILED", e.message);
    return { ok: false, ms: Math.round(performance.now() - t) };
  }
};
for (let i = 1; i <= 8; i++) await one(`match-${i}`, `/matches/${M}${i}/report.pdf?tz=Asia/Kolkata`);
await one("club", `/clubs/${C}/stats-report.pdf`);
for (const tab of ["batting", "bowling", "fielding", "mvp"]) await one(`club-${tab}`, `/clubs/${C}/stats-report.pdf?tab=${tab}`);
await one("club-csv", `/clubs/${C}/stats.csv`);
await one("auction", `/tournaments/${T}/auction/report.pdf`);
await one("none", `/matches/nope/report.pdf`);
await one("old address", `/matches/${M}1/report`);
await one("version", `/api/app/version`);
console.log("after each once:", box());
// Many at once, as after a big match when the link goes round in a group.
for (const many of [5, 20, 60]) {
  const t = performance.now();
  const page = [];
  const health = setInterval(() => void one(null, "/api/health").then((r) => page.push(r.ms)), 250);
  const said = await Promise.all(Array.from({ length: many }, () => one(null, `/matches/${M}1/report.pdf`)));
  clearInterval(health);
  const times = said.map((s) => s.ms).sort((a, b) => a - b);
  console.log(`${many} at once: ${said.filter((s) => s.ok).length} made, all in ${Math.round(performance.now() - t)} ms, middle ${times[many >> 1]} ms, slowest ${times.at(-1)} ms; another page meanwhile up to ${Math.max(0, ...page)} ms; ${box()}`);
}
let bad = 0;
const t = performance.now();
for (let i = 0; i < 150; i++) if (!(await one(null, `/matches/${M}${1 + (i % 2)}/report.pdf`)).ok) bad++;
console.log(`150 one after the other: ${bad} bad, ${Math.round((performance.now() - t) / 150)} ms each; ${box()}`);
console.log("box:", execSync(`docker inspect built --format '{{.State.Status}} killed for memory: {{.State.OOMKilled}} restarts {{.RestartCount}}'`).toString().trim());
