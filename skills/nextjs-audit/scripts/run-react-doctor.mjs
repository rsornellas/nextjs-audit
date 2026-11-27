#!/usr/bin/env node
// Runs React Doctor on the current project and writes raw output to .audit/react-doctor.txt.
// The agent reads that file and turns the diagnostics into issues.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const outDir = join(root, ".audit");
mkdirSync(outDir, { recursive: true });

const res = spawnSync("npx", ["-y", "react-doctor@latest", ".", "--verbose"], {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
});

const out = [
  `# react-doctor exit=${res.status ?? "null"} ${res.error ? "error=" + res.error.message : ""}`,
  res.stdout || "",
  res.stderr ? "\n# stderr\n" + res.stderr : "",
].join("\n");

const file = join(outDir, "react-doctor.txt");
writeFileSync(file, out);
console.log(`React Doctor: output at ${file} (exit ${res.status})`);
if (res.error || res.status === null) process.exitCode = 1;
