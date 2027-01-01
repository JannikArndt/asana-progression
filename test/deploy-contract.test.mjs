// test/deploy-contract.test.mjs — the deploy conventions, as tests.
// Adapted from the app-conventions skill for a Pages repo built by Actions
// (no Dockerfile). Fails when a pin floats, when a workflow runs without
// permissions or a timeout, when only the deploy job may publish, when the
// live check is missing, or when a command is undocumented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const has = (p) => existsSync(join(ROOT, p));

const workflows = has(".github/workflows") ? readdirSync(join(ROOT, ".github/workflows")).filter((f) => /\.ya?ml$/.test(f)) : [];

test("every action is pinned to a commit SHA with its version as a comment", () => {
  for (const f of workflows) {
    for (const [line, ref] of read(`.github/workflows/${f}`).matchAll(/uses:\s*(\S+)(.*)$/gm)) {
      if (ref.startsWith("./")) continue;
      assert.match(line, /@[0-9a-f]{40}\s+#\s*v\d/, `${f}: ${ref.trim()} is not pinned to a SHA with a # vX comment`);
    }
  }
});

test("every workflow declares permissions and every job a timeout", () => {
  for (const f of workflows) {
    const y = read(`.github/workflows/${f}`);
    assert.match(y, /^permissions:/m, `${f} has no top-level permissions`);
    const jobs = y.split(/^jobs:\s*$/m)[1] || "";
    const names = [...jobs.matchAll(/^ {2}([\w-]+):\s*$/gm)].map((m) => m[1]);
    for (const name of names) {
      const body = jobs.split(new RegExp(`^ {2}${name}:\\s*$`, "m"))[1].split(/^ {2}[\w-]+:\s*$/m)[0];
      assert.match(body, /timeout-minutes:/, `${f}: job ${name} has no timeout-minutes`);
    }
  }
});

// GitHub may start two queued runs out of order; a run that checked out its
// own commit then put the older build back live (maengelmelder, 2026-12-20).
test("a deploy run ships the branch's tip, exactly as verify checked it", () => {
  const y = read(".github/workflows/deploy.yml");
  const checkouts = [...y.matchAll(/uses: actions\/checkout@.*\n(?: {8}id: .*\n)?(?: {8}with:\n((?: {10}.*\n)+))?/g)];
  assert.ok(checkouts.length > 0, "no checkout found");
  for (const [, inputs] of checkouts)
    assert.match(inputs ?? "", /^ {10}ref: \$\{\{ .*(github\.ref|needs\.verify\.outputs\.sha)\b/m, "a checkout without ref: takes the commit that started the run");
  const byBranch = [...y.matchAll(/caprover@\S+ deploy .* -b /g)].length;
  if (byBranch && /^ {4}needs: \[?verify/m.test(y))
    assert.equal([...y.matchAll(/git reset --hard \$\{\{ needs\.verify\.outputs\.sha \}\}/g)].length, byBranch, "a deploy must ship the commit verify checked");
});

test("CLAUDE.md exists and names every npm script", () => {
  assert.ok(has("CLAUDE.md"), "CLAUDE.md is missing");
  if (!has("package.json")) return;
  const claude = read("CLAUDE.md");
  const scripts = Object.keys(JSON.parse(read("package.json")).scripts || {});
  for (const s of ["verify", "live", "ship"]) assert.ok(scripts.includes(s), `package.json has no "${s}" script`);
  for (const s of scripts) assert.match(claude, new RegExp(`npm (run )?${s}\\b`), `CLAUDE.md does not mention npm run ${s}`);
});

const job = (y, name) => (y.split(new RegExp(`^ {2}${name}:\\s*$`, "m"))[1] || "").split(/^ {2}[\w-]+:\s*$/m)[0];

test("the CapRover deploy is gated by verify and e2e and confirms /version; nothing publishes to Pages", () => {
  const y = read(".github/workflows/deploy.yml");
  assert.doesNotMatch(y, /pages: write|id-token: write/, "the app is not on GitHub Pages any more");
  const deploy = job(y, "deploy");
  assert.match(deploy, /needs: \[verify, e2e\]|needs: \[e2e, verify\]/, "e2e must gate the deploy");
  assert.match(deploy, /caprover@\d+\.\d+\.\d+ deploy/, "the CapRover CLI is pinned");
  assert.match(deploy, /< \/dev\/null/, "the CLI runs with stdin closed");
  assert.match(deploy, /\/version/, "the deploy job does not poll /version");
  assert.doesNotMatch(deploy, / deploy [^\n]*(\$CAPROVER_APP_TOKEN|-p |--caproverPassword)/, "the token goes in the environment only");
});

test("the image: pinned base, non-root, health check on /version, exec-form CMD", () => {
  const d = read("Dockerfile");
  for (const [, from] of d.matchAll(/^FROM\s+(\S+)/gm)) assert.match(from, /@sha256:[0-9a-f]{64}$/, `FROM ${from} is not pinned by digest`);
  assert.match(d, /HEALTHCHECK[\s\S]*\/version/);
  assert.match(d, /^CMD \[/m);
  assert.match(d, /su-exec|^USER node/m, "the app must not run as root");
  assert.match(read("captain-definition"), /"dockerfilePath": "\.\/Dockerfile"/);
  assert.match(read("server/package.json"), /"node": ">=24"/);
});

test("the build stamps dist/version.json", () => {
  assert.match(JSON.parse(read("package.json")).scripts.build, /stamp-build\.mjs/);
});
