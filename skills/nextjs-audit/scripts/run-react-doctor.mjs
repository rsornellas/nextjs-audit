#!/usr/bin/env node
// Runs React Doctor on the current project and writes:
//   .audit/react-doctor.json  full structured report (React Doctor --json)
//   .audit/react-doctor.txt   diagnostics grouped by rule, for the agent to read
// React Doctor exits 1 when it finds issues; that is not a failure here.
// Env: AUDIT_RD_TIMEOUT_MS (default 600000).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const outDir = join(root, ".audit");
mkdirSync(outDir, { recursive: true });
const jsonFile = join(outDir, "react-doctor.json");
const txtFile = join(outDir, "react-doctor.txt");
rmSync(jsonFile, { force: true });

const res = spawnSync(
  "npx",
  ["-y", "react-doctor@latest", ".", "--verbose", "-y", "--json", "--json-out", jsonFile],
  {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: Number(process.env.AUDIT_RD_TIMEOUT_MS || 10 * 60 * 1000),
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", CI: "1" },
  },
);

let report = null;
try { report = JSON.parse(readFileSync(jsonFile, "utf8")); } catch { /* handled below */ }

if (!report) {
  const why = res.error ? res.error.message : `exit ${res.status}`;
  writeFileSync(txtFile, `# react-doctor failed (${why})\n${(res.stdout || "").slice(-4000)}\n${(res.stderr || "").slice(-4000)}\n`);
  console.error(`React Doctor failed (${why}). Details in ${txtFile}. Continue with the contextual layer only.`);
  process.exit(1);
}

// Group by rule so large codebases stay readable: one block per rule, up to 15 locations each.
const diags = report.diagnostics || [];
const groups = new Map();
for (const d of diags) {
  const g = groups.get(d.rule) || { d, locs: [] };
  g.locs.push(`${d.filePath}${d.line ? `:${d.line}` : ""}`);
  groups.set(d.rule, g);
}
const order = { error: 0, warning: 1 };
const lines = [...groups.values()]
  .sort((a, b) => (order[a.d.severity] ?? 2) - (order[b.d.severity] ?? 2) || b.locs.length - a.locs.length)
  .map(({ d, locs }) => [
    `[${d.severity}] ${d.rule} (${locs.length}x) — ${d.title || d.message}${d.help ? ` | fix: ${d.help}` : ""}`,
    `  ${locs.slice(0, 15).join(", ")}${locs.length > 15 ? `, … +${locs.length - 15} more (see react-doctor.json)` : ""}`,
  ].join("\n"));
const score = report.summary?.score ?? report.projects?.[0]?.score?.score ?? "?";
writeFileSync(txtFile, [`# react-doctor ${report.version || ""} · score ${score} · ${diags.length} diagnostics in ${groups.size} rules`, ...lines, ""].join("\n"));
console.log(`React Doctor: ${diags.length} diagnostics, score ${score}. Summary: ${txtFile} · full report: ${jsonFile}`);
