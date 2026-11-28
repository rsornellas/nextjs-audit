#!/usr/bin/env node
// nextjs-audit dashboard server. Zero dependencies.
//
// Serves the dashboard for .audit/issues.json and runs fixes:
//   worktree (.audit/worktrees/<id>, branch audit/<id>) → agent → verify → commit → diff
//   → accept (merge into current branch) or discard (remove worktree + branch).
//
// Env:
//   AUDIT_PORT        default 4567
//   AUDIT_AGENT_CMD   default "claude -p --permission-mode acceptEdits" (prompt is sent on stdin)
//   AUDIT_VERIFY_CMD  default "npx tsc --noEmit" when tsconfig.json exists; set to "" to skip
//   AUDIT_TIMEOUT_MS  default 900000 (15 min) per agent run

import { createServer } from "node:http";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.AUDIT_PORT || 4567);
const AGENT_CMD = process.env.AUDIT_AGENT_CMD || "claude -p --permission-mode acceptEdits";
const TIMEOUT_MS = Number(process.env.AUDIT_TIMEOUT_MS || 15 * 60 * 1000);
const TOKEN = randomBytes(16).toString("hex");

// ---------- git helpers ----------

function git(args, cwd = ROOT) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    const msg = (e.stderr || e.stdout || e.message || "").toString().trim();
    throw new Error(`git ${args.join(" ")}: ${msg}`);
  }
}
const tryGit = (args, cwd) => { try { return git(args, cwd); } catch { return null; } };

// APP is the Next.js project (where the audit ran). ROOT is its git repo, which can be a parent
// folder in a monorepo. SUB is APP relative to ROOT ("" when they are the same).
const APP = process.cwd();
let ROOT;
try {
  ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch {
  ROOT = APP;
}
const SUB = relative(ROOT, APP);
const IS_GIT = tryGit(["rev-parse", "--is-inside-work-tree"], ROOT)?.trim() === "true";
const AUDIT_DIR = join(APP, ".audit");
const ISSUES = join(AUDIT_DIR, "issues.json");
const LOGS = join(AUDIT_DIR, "logs");
const WORKTREES = join(AUDIT_DIR, "worktrees");
mkdirSync(LOGS, { recursive: true });
mkdirSync(WORKTREES, { recursive: true });

if (!existsSync(ISSUES)) {
  console.error(`No ${ISSUES} found. Run the audit first.`);
  process.exit(1);
}

// Keep .audit/ (and the node_modules symlink in worktrees) out of git without touching .gitignore.
if (IS_GIT) {
  const common = resolve(ROOT, git(["rev-parse", "--git-common-dir"]).trim());
  const exclude = join(common, "info", "exclude");
  mkdirSync(dirname(exclude), { recursive: true });
  const cur = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
  const missing = [".audit/", "node_modules"].filter((l) => !cur.split("\n").includes(l));
  if (missing.length) appendFileSync(exclude, `${cur.endsWith("\n") || !cur ? "" : "\n"}${missing.join("\n")}\n`);
}

// ---------- state ----------

const load = () => JSON.parse(readFileSync(ISSUES, "utf8"));
const save = (data) => writeFileSync(ISSUES, JSON.stringify(data, null, 2) + "\n");
function update(id, fn) {
  const data = load();
  const issue = data.issues.find((i) => i.id === id);
  if (!issue) throw new Error(`issue not found: ${id}`);
  fn(issue);
  save(data);
  return issue;
}
const running = new Set();

// Runs interrupted by a previous crash are marked as failed.
{
  const data = load();
  let changed = false;
  for (const i of data.issues) {
    if (i.status === "fixing") { i.status = "failed"; i.fix = { ...(i.fix || {}), error: "Interrupted (server restarted)." }; changed = true; }
  }
  if (changed) save(data);
}

const safeId = (id) => /^[a-z0-9][a-z0-9-]{0,79}$/.test(id);
const logPath = (id) => join(LOGS, `${id}.log`);
const log = (id, text) => appendFileSync(logPath(id), text);

function run(cmd, { cwd, input, timeout, onData }) {
  return new Promise((res) => {
    const child = spawn(cmd, { cwd, shell: true, env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" } });
    let out = "";
    const timer = setTimeout(() => { child.kill("SIGTERM"); out += `\n[timeout after ${timeout} ms]\n`; }, timeout);
    const onChunk = (b) => { const s = b.toString(); out += s; onData?.(s); };
    child.stdout.on("data", onChunk);
    child.stderr.on("data", onChunk);
    child.on("error", (e) => { out += `\n[spawn error] ${e.message}\n`; });
    child.on("close", (code) => { clearTimeout(timer); res({ code, out }); });
    if (input != null) child.stdin.end(input); else child.stdin.end();
  });
}

function cleanup(id) {
  const wt = join(WORKTREES, id);
  if (existsSync(wt)) tryGit(["worktree", "remove", "--force", wt]);
  if (existsSync(wt)) rmSync(wt, { recursive: true, force: true });
  tryGit(["worktree", "prune"]);
  tryGit(["branch", "-D", `audit/${id}`]);
}

// Error lines from a verify run, with positions stripped so a fix that shifts lines
// doesn't turn a pre-existing error into a "new" one.
const errorLines = (out) => new Set(
  out.split("\n").filter((l) => /\berror\b/i.test(l))
    .map((l) => l.replace(/\(\d+,\d+\)|:\d+:\d+/g, "").trim()),
);

// Gitignored files that type-checking needs (next-env.d.ts, .next/types) don't exist in a
// fresh worktree. `next typegen` (Next 15.5+) recreates them; failure is not fatal.
async function prepareWorktree(id, wt) {
  if (!existsSync(join(wt, "node_modules", "next")) || !existsSync(join(wt, "tsconfig.json"))) return;
  log(id, "\n$ npx --no-install next typegen\n");
  const r = await run("npx --no-install next typegen", { cwd: wt, timeout: 120000 });
  log(id, r.code === 0 ? "[typegen ok]\n" : `[typegen skipped: exit ${r.code}]\n`);
}

function buildPrompt(issue) {
  const files = (issue.files || []).map((f) => `- ${f.path}${f.line ? `:${f.line}` : ""}`).join("\n");
  return [
    "You are fixing ONE issue found by an automated Next.js audit.",
    "You are inside a git worktree. Edit files only: do not run git, do not commit, do not push.",
    "Change only what this issue requires. Follow the project's existing patterns.",
    "",
    `Issue: ${issue.title}`,
    `Severity: ${issue.severity} · Category: ${issue.category}`,
    files ? `Files:\n${files}` : "",
    "",
    "Instructions:",
    issue.fixPrompt || issue.suggestion || issue.description,
    "",
    "When done, reply with a 2-3 line summary of what you changed.",
  ].join("\n");
}

async function fix(id) {
  if (running.has(id)) throw new Error("A fix for this issue is already running.");
  if (!IS_GIT) throw new Error("This project is not a git repository; fixes need git worktrees.");
  const issue = load().issues.find((i) => i.id === id);
  if (!issue) throw new Error(`issue not found: ${id}`);

  running.add(id);
  cleanup(id);
  writeFileSync(logPath(id), "");
  const base = git(["rev-parse", "HEAD"]).trim();
  const branch = `audit/${id}`;
  const wt = join(WORKTREES, id);
  update(id, (i) => { i.status = "fixing"; i.fix = { branch, base, startedAt: new Date().toISOString() }; });

  (async () => {
    try {
      log(id, `$ git worktree add -b ${branch} ${wt} ${base.slice(0, 8)}\n`);
      git(["worktree", "add", "-b", branch, wt, base]);
      // Reuse installed dependencies: the app's node_modules and, in a monorepo, the root's.
      const appWt = join(wt, SUB);
      for (const [from, to] of [[join(ROOT, "node_modules"), join(wt, "node_modules")], [join(APP, "node_modules"), join(appWt, "node_modules")]]) {
        if (existsSync(from) && !existsSync(to)) symlinkSync(from, to, "dir");
      }
      await prepareWorktree(id, appWt);

      // Baseline: run verify on the untouched worktree so pre-existing errors aren't blamed on the fix.
      const verifyCmd = process.env.AUDIT_VERIFY_CMD ?? (existsSync(join(appWt, "tsconfig.json")) ? "npx tsc --noEmit" : "");
      let before = null;
      if (verifyCmd) {
        log(id, `\n$ ${verifyCmd}  (baseline, before the fix)\n`);
        before = await run(verifyCmd, { cwd: appWt, timeout: TIMEOUT_MS });
        log(id, before.code === 0 ? "[baseline passed]\n" : `[baseline has ${errorLines(before.out).size} error line(s); only new ones count]\n`);
      }

      log(id, `\n$ ${AGENT_CMD}  (prompt on stdin)\n\n`);
      const agent = await run(AGENT_CMD, { cwd: appWt, input: buildPrompt(issue), timeout: TIMEOUT_MS, onData: (s) => log(id, s) });
      if (agent.code !== 0) throw new Error(`Agent exited with code ${agent.code}. See the log.`);

      const changed = git(["status", "--porcelain"], wt).trim();
      if (!changed) throw new Error("The agent finished without changing any file.");

      let verify = null;
      if (verifyCmd) {
        log(id, `\n\n$ ${verifyCmd}\n`);
        const v = await run(verifyCmd, { cwd: appWt, timeout: TIMEOUT_MS, onData: (s) => log(id, s) });
        const known = before && before.code !== 0 ? errorLines(before.out) : new Set();
        const added = v.code === 0 ? [] : [...errorLines(v.out)].filter((l) => !known.has(l));
        const preexisting = v.code !== 0 && known.size > 0 && added.length === 0;
        verify = { cmd: verifyCmd, ok: v.code === 0 || preexisting, preexisting, newErrors: added.slice(0, 50), output: v.out.slice(-8000) };
        log(id, `\n[verify ${v.code === 0 ? "passed" : preexisting ? "passed (only pre-existing errors)" : `FAILED: ${added.length} new error line(s)`}]\n`);
      }

      git(["add", "-A"], wt);
      const ident = tryGit(["config", "user.email"], wt)?.trim() ? [] : ["-c", "user.name=nextjs-audit", "-c", "user.email=nextjs-audit@localhost"];
      git([...ident, "commit", "-q", "-m", `fix(audit): ${issue.title}`, "-m", `nextjs-audit issue: ${id}`], wt);
      const commit = git(["rev-parse", "HEAD"], wt).trim();
      const stat = git(["diff", "--shortstat", `${base}..${commit}`]).trim();

      update(id, (i) => {
        i.status = "ready";
        Object.assign(i.fix, { commit, verify, stat, summary: agent.out.trim().slice(-1500), finishedAt: new Date().toISOString() });
      });
      log(id, `\n[ready] ${stat}\n`);
    } catch (e) {
      log(id, `\n[failed] ${e.message}\n`);
      update(id, (i) => { i.status = "failed"; Object.assign(i.fix, { error: e.message, finishedAt: new Date().toISOString() }); });
    } finally {
      running.delete(id);
    }
  })();
}

function diff(id) {
  const issue = load().issues.find((i) => i.id === id);
  if (!issue?.fix?.commit) return "";
  return git(["diff", `${issue.fix.base}..${issue.fix.commit}`]);
}

function accept(id) {
  const issue = load().issues.find((i) => i.id === id);
  if (issue?.status !== "ready") throw new Error("Only ready fixes can be accepted.");
  try {
    git(["merge", "--no-ff", "--no-edit", "-m", `Merge ${issue.fix.branch}: ${issue.title}`, issue.fix.branch]);
  } catch (e) {
    tryGit(["merge", "--abort"]);
    throw new Error(`Merge failed (your working tree has conflicting changes, or the fix conflicts with newer commits). Nothing was changed.\n${e.message}`);
  }
  cleanup(id);
  update(id, (i) => { i.status = "accepted"; i.fix.acceptedAt = new Date().toISOString(); });
}

function discard(id) {
  if (running.has(id)) throw new Error("Wait for the fix to finish before discarding.");
  cleanup(id);
  update(id, (i) => { i.status = "discarded"; });
}

// ---------- http ----------

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    // Block DNS rebinding: only accept our own host.
    if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) return send(res, 403, { error: "bad host" });

    if (req.method === "GET" && url.pathname === "/") {
      if (url.searchParams.get("token") !== TOKEN) return send(res, 403, "Open the URL printed by the server (it includes a token).", "text/plain");
      const html = readFileSync(join(HERE, "..", "assets", "dashboard.html"), "utf8").replace("__AUDIT_TOKEN__", TOKEN);
      return send(res, 200, html, "text/html; charset=utf-8");
    }

    if (!url.pathname.startsWith("/api/")) return send(res, 404, { error: "not found" });
    if (req.headers["x-audit-token"] !== TOKEN) return send(res, 403, { error: "bad token" });

    if (req.method === "GET" && url.pathname === "/api/state") {
      return send(res, 200, { ...load(), runtime: { git: IS_GIT, agent: AGENT_CMD, running: [...running] } });
    }

    const m = url.pathname.match(/^\/api\/issues\/([^/]+)\/(fix|accept|discard|diff|log)$/);
    if (!m || !safeId(m[1])) return send(res, 404, { error: "not found" });
    const [, id, action] = m;

    if (req.method === "GET" && action === "diff") return send(res, 200, diff(id), "text/plain; charset=utf-8");
    if (req.method === "GET" && action === "log") return send(res, 200, existsSync(logPath(id)) ? readFileSync(logPath(id), "utf8") : "", "text/plain; charset=utf-8");
    if (req.method !== "POST") return send(res, 405, { error: "method not allowed" });

    if (action === "fix") await fix(id);
    if (action === "accept") accept(id);
    if (action === "discard") discard(id);
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`nextjs-audit dashboard: http://127.0.0.1:${PORT}/?token=${TOKEN}`);
  if (!IS_GIT) console.log("Warning: not a git repository — the Fix button is disabled.");
});
