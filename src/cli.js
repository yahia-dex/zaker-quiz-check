import { writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { runTool } from "arab-dev-mcp";
import { CliError, loadBank } from "./load.js";
import { formatStats, formatValidation, formatVariant, header, verifyVariant } from "./report.js";

const VERSION = "1.0.0";

const HELP = `quiz-check — validate an exam question bank and build seeded variants

Usage
  quiz-check <questions.json> [options]

Options
  --stats             also print bank health: coverage, answer-slot balance, gaps
  --variant           build a shuffled variant with a remapped answer key
  --seed <text>       seed for the variant (same seed rebuilds the same paper)
  --out <file>        where to write the variant (default: <bank>.variant-<seed>.json)
  --json              print the whole report as JSON, for a script or the app
  --strict            warnings count as failures (exit code 1)
  --no-color          plain output even on a terminal
  -h, --help          this text
  -v, --version       print the version

Exit codes
  0  valid           1  errors found (or warnings with --strict)           2  bad usage or unreadable file

Examples
  quiz-check questions.json
  quiz-check questions.json --stats
  quiz-check questions.json --variant --seed mock-a --out mock-a.json
`;

function parseArgs(argv) {
  const options = { file: null, stats: false, variant: false, seed: null, out: null, json: false, strict: false, color: true, help: false, version: false };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    const value = () => {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) throw new CliError(`${arg} needs a value`);
      index++;
      return next;
    };
    switch (arg) {
      case "--stats": options.stats = true; break;
      case "--variant": options.variant = true; break;
      case "--seed": options.seed = value(); break;
      case "--out": options.out = value(); break;
      case "--json": options.json = true; break;
      case "--strict": options.strict = true; break;
      case "--no-color": options.color = false; break;
      case "-h": case "--help": options.help = true; break;
      case "-v": case "--version": options.version = true; break;
      default:
        if (arg.startsWith("-")) throw new CliError(`unknown option ${arg} (try --help)`);
        if (options.file !== null) throw new CliError(`only one questions file at a time, got "${options.file}" and "${arg}"`);
        options.file = arg;
    }
  }
  return options;
}

/** Run one arab-dev-mcp tool and turn a tool-level failure into a readable error. */
function tool(name, args) {
  const result = runTool(name, args);
  if (!result.ok) throw new CliError(`${name} failed: ${result.error}`);
  return result.result;
}

function defaultOutPath(file, seed) {
  const slug = seed.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "variant";
  return join(dirname(file), `${basename(file).replace(/\.json$/i, "")}.variant-${slug}.json`);
}

export function run(argv) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    if (error instanceof CliError) {
      console.error(`quiz-check: ${error.message}`);
      return 2;
    }
    throw error;
  }
  if (options.help) {
    console.log(HELP);
    return 0;
  }
  if (options.version) {
    console.log(VERSION);
    return 0;
  }
  if (options.file === null) {
    console.error(`quiz-check: no questions file given\n\n${HELP}`);
    return 2;
  }
  try {
    return check(options);
  } catch (error) {
    if (error instanceof CliError) {
      console.error(`quiz-check: ${error.message}`);
      return 2;
    }
    throw error;
  }
}

function check(options) {
  const { questions } = loadBank(options.file);
  const validation = tool("quiz_validate", { questions });
  const stats = options.stats ? tool("quiz_stats", { questions }) : null;

  let variant = null;
  let verification = null;
  let out = null;
  if (options.variant) {
    const seed = options.seed ?? Date.now().toString(36);
    variant = tool("quiz_shuffle", { questions, seed });
    verification = verifyVariant(questions, variant);
    out = options.out ?? defaultOutPath(options.file, seed);
    const payload = { seed, source: basename(options.file), generatedBy: `zaker-quiz-check ${VERSION}`, questions: variant.questions };
    try {
      writeFileSync(out, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    } catch (error) {
      throw new CliError(`cannot write ${out}: ${error.message}`);
    }
  }

  const errors = validation.errors ?? [];
  const warnings = validation.warnings ?? [];
  const brokenKey = verification !== null && verification.failures.length > 0;
  const failed = errors.length > 0 || brokenKey || (options.strict && warnings.length > 0);

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          file: options.file,
          valid: errors.length === 0,
          strict: options.strict,
          errors,
          warnings,
          stats: stats ?? undefined,
          variant: variant === null ? undefined : { seed: variant.seed, out, order: variant.order, optionsShuffled: variant.optionsShuffled, verification },
        },
        null,
        2,
      ),
    );
    return failed ? 1 : 0;
  }

  const lines = [...header(options.file, questions), "", ...formatValidation(validation)];
  if (stats !== null) lines.push("", ...formatStats(stats));
  if (variant !== null) lines.push("", ...formatVariant({ seed: variant.seed, variant, verification, out }));
  if (options.strict && warnings.length > 0) lines.push("", `strict: ${warnings.length} warning${warnings.length === 1 ? "" : "s"} treated as failure`);
  console.log(lines.join("\n"));
  return failed ? 1 : 0;
}
