const TYPE_ORDER = ["mcq", "true_false", "short_answer", "essay"];

/** Total and a count per question type, in a stable order. */
export function summarize(questions) {
  const byType = {};
  for (const question of questions) {
    const type = typeof question?.type === "string" && question.type !== "" ? question.type : "unknown";
    byType[type] = (byType[type] ?? 0) + 1;
  }
  return { total: questions.length, byType };
}

function countsLine(counts) {
  const entries = Object.entries(counts ?? {});
  if (entries.length === 0) return "-";
  return entries.map(([key, value]) => `${key} ${value}`).join(" · ");
}

function sortByType(counts) {
  return Object.fromEntries(
    Object.entries(counts ?? {}).sort((a, b) => {
      const ai = TYPE_ORDER.indexOf(a[0]);
      const bi = TYPE_ORDER.indexOf(b[0]);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    }),
  );
}

/** One line naming the file and what is in it. */
export function header(file, questions) {
  const { total, byType } = summarize(questions);
  const types = countsLine(sortByType(byType));
  return [`quiz-check · ${file}`, `${total} question${total === 1 ? "" : "s"}${types === "-" ? "" : ` · ${types}`}`];
}

function issueLines(label, issues) {
  if (issues.length === 0) return [];
  const lines = [`${label} (${issues.length})`];
  for (const issue of issues) {
    lines.push(`  ${issue.path}  ${issue.code}`);
    lines.push(`    ${issue.message}`);
  }
  return lines;
}

/** The validation report: every error and warning with its path, then a verdict. */
export function formatValidation(result) {
  const lines = [];
  const errors = result.errors ?? [];
  const warnings = result.warnings ?? [];
  lines.push(...issueLines("ERRORS", errors));
  if (errors.length > 0 && warnings.length > 0) lines.push("");
  lines.push(...issueLines("WARNINGS", warnings));
  if (errors.length > 0 || warnings.length > 0) lines.push("");
  const questions = result.stats?.total ?? 0;
  const verdict =
    errors.length > 0
      ? `verdict: ${errors.length} error${errors.length === 1 ? "" : "s"}${warnings.length > 0 ? `, ${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : ""}`
      : warnings.length > 0
        ? `verdict: valid, ${warnings.length} warning${warnings.length === 1 ? "" : "s"}`
        : `verdict: clean, ${questions} question${questions === 1 ? "" : "s"}`;
  lines.push(verdict);
  return lines;
}

/** The bank-health report: coverage, answer-position balance, gaps, duplicates. */
export function formatStats(stats) {
  const lines = ["BANK HEALTH"];
  const rows = [
    ["type", countsLine(sortByType(stats.byType))],
    ["difficulty", countsLine(stats.byDifficulty)],
    ["source year", countsLine(stats.byYear)],
    ["answer slot", countsLine(stats.answerPositions)],
    ["options", `${stats.averageOptions} average per mcq`],
    ["gaps", `missing explanation ${stats.missingExplanation} · missing source ${stats.missingSource}`],
  ];
  const width = Math.max(...rows.map(([label]) => label.length));
  for (const [label, value] of rows) lines.push(`  ${label.padEnd(width)}  ${value}`);
  const slots = Object.entries(stats.answerPositions ?? {});
  const mcqCount = Object.values(stats.byType ?? {}).reduce((sum, value, index) => sum + (Object.keys(stats.byType)[index] === "mcq" ? value : 0), 0);
  if (mcqCount >= 4 && slots.length > 0) {
    const [slot, count] = slots.reduce((best, entry) => (entry[1] > best[1] ? entry : best), slots[0]);
    if (count / mcqCount > 0.6) {
      lines.push(`  ${"skew".padEnd(width)}  ${count} of ${mcqCount} mcq answers sit in slot ${slot}; students notice a pattern like that`);
    }
  }
  const groups = stats.duplicateGroups ?? [];
  lines.push(`  ${"duplicates".padEnd(width)}  ${groups.length === 0 ? "none" : `${groups.length} group${groups.length === 1 ? "" : "s"}`}`);
  for (const group of groups) {
    const positions = group.indices.map((index) => `#${index + 1}`).join(", ");
    lines.push(`    · "${group.question}" (${positions})`);
  }
  return lines;
}

/**
 * Check the variant's answer key against the bank it came from: for every mcq,
 * the option now marked correct must be the option that was correct before.
 */
export function verifyVariant(original, variant) {
  const failures = [];
  let checked = 0;
  variant.questions.forEach((question, position) => {
    if (question.type !== "mcq" || !Array.isArray(question.options)) return;
    const originalIndex = variant.order[position];
    const source = original[originalIndex];
    if (!source || !Array.isArray(source.options)) return;
    const expected = source.options[source.answer];
    const got = question.options[question.answer];
    checked++;
    if (expected !== got) {
      failures.push({ position, originalIndex, id: question.id ?? null, expected, got });
    }
  });
  return { checked, failures };
}

export function formatVariant({ seed, variant, verification, out }) {
  const lines = ["VARIANT"];
  lines.push(`  seed             ${seed}`);
  lines.push(`  questions        ${variant.questions.length}, new order: ${variant.order.join(", ")}`);
  lines.push(`  options shuffled ${variant.optionsShuffled} of ${variant.questions.filter((q) => q.type === "mcq").length} mcq`);
  const key =
    verification.failures.length === 0
      ? `${verification.checked} of ${verification.checked} correct answers still point at the same option`
      : `${verification.failures.length} of ${verification.checked} answers BROKEN`;
  lines.push(`  answer key       ${key}`);
  for (const failure of verification.failures) {
    lines.push(`    position ${failure.position} (${failure.id ?? "no id"}): expected "${failure.expected}", got "${failure.got}"`);
  }
  lines.push(`  written          ${out}`);
  return lines;
}
