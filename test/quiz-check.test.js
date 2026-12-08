import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runTool } from "arab-dev-mcp";
import { loadBank } from "../src/load.js";
import { verifyVariant } from "../src/report.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const bankPath = join(root, "examples/questions.json");
const brokenPath = join(root, "examples/broken.json");
const cliPath = join(root, "bin/quiz-check.js");

function cli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8" });
}

function tool(name, args) {
  const result = runTool(name, args);
  assert.equal(result.ok, true, `${name} should run: ${result.ok ? "" : result.error}`);
  return result.result;
}

test("the example bank validates with no errors and no warnings", () => {
  const { questions, meta } = loadBank(bankPath);
  assert.equal(meta.subject, "رياضيات");
  assert.equal(questions.length, 8);
  const validation = tool("quiz_validate", { questions });
  assert.equal(validation.valid, true);
  assert.deepEqual(validation.errors, []);
  assert.deepEqual(validation.warnings, []);
  assert.equal(validation.stats.byType.mcq, 5);
});

test("loadBank accepts a bare array and an object with questions", () => {
  const bare = loadBank(brokenPath);
  assert.ok(Array.isArray(bare.questions));
  assert.equal(bare.questions.length, 5);
  assert.deepEqual(bare.meta, {});
});

test("planted problems come back with their exact paths", () => {
  const { status, stdout } = cli([brokenPath]);
  assert.equal(status, 1, "errors must fail the run");
  assert.match(stdout, /\$\[0\]\.answer {2}answer_out_of_range/);
  assert.match(stdout, /answer index 4 is outside options\[0\.\.2\]/);
  assert.match(stdout, /\$\[1\]\.options\[2\] {2}duplicate_option/);
  assert.match(stdout, /\$\[2\]\.type {2}required/);
  assert.match(stdout, /\$\[4\]\.source\.year {2}invalid_year/);
  assert.match(stdout, /verdict: 5 errors, 6 warnings/);
});

test("a seeded variant keeps every correct option correct and rebuilds identically", () => {
  const { questions } = loadBank(bankPath);
  const first = tool("quiz_shuffle", { questions, seed: "mock-a" });
  const second = tool("quiz_shuffle", { questions, seed: "mock-a" });
  assert.deepEqual(first.questions, second.questions, "the same seed must rebuild the same paper");

  assert.equal(first.order.length, questions.length);
  assert.deepEqual([...first.order].sort((a, b) => a - b), questions.map((_, index) => index));
  assert.deepEqual(first.order.map((index) => questions[index].id), first.questions.map((question) => question.id));

  const verification = verifyVariant(questions, first);
  assert.equal(verification.checked, 5, "every mcq is checked");
  assert.deepEqual(verification.failures, []);

  const other = tool("quiz_shuffle", { questions, seed: "mock-b" });
  assert.notDeepEqual(other.order, first.order, "a different seed should order the questions differently");
});

test("the CLI writes the variant and reports a verified answer key", () => {
  const dir = mkdtempSync(join(tmpdir(), "quiz-check-"));
  const out = join(dir, "mock-a.json");
  try {
    const { status, stdout } = cli([bankPath, "--variant", "--seed", "mock-a", "--out", out]);
    assert.equal(status, 0, stdout);
    assert.match(stdout, /answer key {7}5 of 5 correct answers still point at the same option/);
    const written = JSON.parse(readFileSync(out, "utf8"));
    assert.equal(written.seed, "mock-a");
    assert.equal(written.questions.length, 8);
    const original = loadBank(bankPath).questions;
    for (const question of written.questions) {
      const source = original.find((item) => item.id === question.id);
      if (question.type !== "mcq") continue;
      assert.equal(question.options[question.answer], source.options[source.answer], `${question.id} keeps its key`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--stats reports coverage and gaps", () => {
  const { status, stdout } = cli([bankPath, "--stats"]);
  assert.equal(status, 0);
  assert.match(stdout, /BANK HEALTH/);
  assert.match(stdout, /source year {2}2021 2 · 2022 2 · 2023 2 · 2024 2/);
  assert.match(stdout, /gaps\s+missing explanation 0 · missing source 0/);
});

test("--strict turns warnings into a failure", () => {
  const dir = mkdtempSync(join(tmpdir(), "quiz-check-"));
  const file = join(dir, "thin.json");
  writeFileSync(file, JSON.stringify([{ id: "q1", type: "true_false", question: "الأرض كروية الشكل تقريباً.", answer: true }]));
  try {
    assert.equal(cli([file]).status, 0, "warnings alone do not fail the run");
    const strict = cli([file, "--strict"]);
    assert.equal(strict.status, 1);
    assert.match(strict.stdout, /strict: 2 warnings treated as failure/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--json prints the whole report", () => {
  const { status, stdout } = cli([bankPath, "--json", "--stats"]);
  assert.equal(status, 0);
  const report = JSON.parse(stdout);
  assert.equal(report.valid, true);
  assert.equal(report.file, bankPath);
  assert.equal(report.stats.total, 8);
  assert.equal(report.variant, undefined);
});

test("bad input exits 2 with a message a person can act on", () => {
  const missing = cli([join(root, "examples/nope.json")]);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /cannot read .*no such file/);

  const dir = mkdtempSync(join(tmpdir(), "quiz-check-"));
  const brokenJson = join(dir, "broken.json");
  writeFileSync(brokenJson, "{ not json");
  try {
    const bad = cli([brokenJson]);
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /is not valid JSON/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  assert.equal(cli(["--nope"]).status, 2);
  assert.equal(cli([]).status, 2);
});
