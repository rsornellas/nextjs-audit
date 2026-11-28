#!/usr/bin/env node
// Validates .audit/issues.json against references/issues-schema.md. Zero dependencies.
// Usage: node validate-issues.mjs [path]   (default: .audit/issues.json)
// Exit 0 when valid, 1 with a list of problems otherwise.
import { readFileSync } from "node:fs";

const file = process.argv[2] || ".audit/issues.json";
const SEVERITY = ["critical", "high", "medium", "low"];
const CATEGORY = ["actions", "data", "rsc", "cache", "security", "seo", "performance", "react", "dx"];
const SOURCE = ["claude", "react-doctor"];
const EFFORT = ["S", "M", "L"];
const STATUS = ["open", "fixing", "ready", "failed", "accepted", "discarded", "resolved"];
const REQUIRED = ["id", "title", "severity", "category", "source", "files", "description", "impact", "suggestion", "fixPrompt", "effort", "status"];

const errors = [];
let data;
try {
  data = JSON.parse(readFileSync(file, "utf8"));
} catch (e) {
  console.error(`${file}: ${e.message}`);
  process.exit(1);
}

if (data.version !== 1) errors.push("version must be 1");
if (!data.project || typeof data.project.name !== "string") errors.push("project.name is required");
if (typeof data.summary !== "string" || !data.summary.trim()) errors.push("summary is required");
if (!Array.isArray(data.issues)) errors.push("issues must be an array");

const ids = new Set();
(data.issues || []).forEach((issue, n) => {
  const at = `issues[${n}]${issue?.id ? ` (${issue.id})` : ""}`;
  for (const k of REQUIRED) if (issue[k] == null || issue[k] === "") errors.push(`${at}: missing ${k}`);
  if (issue.id != null) {
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(issue.id)) errors.push(`${at}: id must match [a-z0-9-], max 80 chars`);
    if (ids.has(issue.id)) errors.push(`${at}: duplicate id`);
    ids.add(issue.id);
  }
  const oneOf = (k, list) => issue[k] != null && !list.includes(issue[k]) && errors.push(`${at}: ${k} "${issue[k]}" not in ${list.join("|")}`);
  oneOf("severity", SEVERITY); oneOf("category", CATEGORY); oneOf("source", SOURCE);
  oneOf("effort", EFFORT); oneOf("status", STATUS);
  if (issue.files != null) {
    if (!Array.isArray(issue.files) || !issue.files.length) errors.push(`${at}: files needs at least one entry`);
    else issue.files.forEach((f, i) => {
      if (typeof f?.path !== "string" || !f.path) errors.push(`${at}: files[${i}].path is required`);
      if (f?.line != null && !(Number.isInteger(f.line) && f.line > 0)) errors.push(`${at}: files[${i}].line must be a positive integer`);
    });
  }
});

// Order: by severity.
const ranks = (data.issues || []).map((i) => SEVERITY.indexOf(i.severity));
if (ranks.some((r, i) => i > 0 && r >= 0 && ranks[i - 1] > r)) errors.push("issues must be sorted by severity (critical first)");

if (errors.length) {
  console.error(`${file}: ${errors.length} problem(s)\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
const count = (s) => data.issues.filter((i) => i.severity === s).length;
console.log(`${file}: valid · ${data.issues.length} issues (${SEVERITY.map((s) => `${count(s)} ${s}`).join(", ")})`);
