import { readFileSync } from "node:fs";

/** An error the user can fix: bad arguments, a missing file, malformed JSON. */
export class CliError extends Error {}

/**
 * Read a question bank from disk. Accepts either a bare array of questions or
 * an object with a `questions` array (the shape the Zaker export uses).
 */
export function loadBank(path) {
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") throw new CliError(`cannot read ${path}: no such file`);
    if (error.code === "EACCES") throw new CliError(`cannot read ${path}: permission denied`);
    throw new CliError(`cannot read ${path}: ${error.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new CliError(`${path} is not valid JSON: ${error.message}`);
  }
  const questions = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.questions) ? parsed.questions : null;
  if (!questions) {
    throw new CliError(`${path}: expected an array of questions, or an object with a "questions" array`);
  }
  const meta = Array.isArray(parsed) ? {} : Object.fromEntries(Object.entries(parsed).filter(([key]) => key !== "questions"));
  return { questions, meta };
}
