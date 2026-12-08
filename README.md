# zaker-quiz-check

A command-line checker for an exam question bank in the shape ذاكر stores: `type`, `question`, `options`, `answer`, `explanation`, `source`, `difficulty`. It tells you what is wrong and exactly where, prints the health of the bank, and builds a seeded variant whose answer key is remapped and verified.

Built on [`arab-dev-mcp`](https://github.com/yahia-dex/arab-dev-mcp): validation, statistics and variant building are that library's `quiz_validate`, `quiz_stats` and `quiz_shuffle` tools, called through `runTool`.

## Install

```bash
git clone https://github.com/yahia-dex/zaker-quiz-check.git
cd zaker-quiz-check
npm install          # pulls arab-dev-mcp from GitHub and builds it
npm link             # optional: puts `quiz-check` on your PATH
```

Node 20 or newer. No other dependencies.

## Use

```bash
quiz-check examples/questions.json
```

```
quiz-check · examples/questions.json
8 questions · mcq 5 · true_false 1 · short_answer 1 · essay 1

verdict: clean, 8 questions
```

A bank with real problems (this is `examples/broken.json`):

```
quiz-check · examples/broken.json
5 questions · mcq 3 · true_false 1 · unknown 1

ERRORS (5)
  $[0].answer  answer_out_of_range
    answer index 4 is outside options[0..2]
  $[1].options[2]  duplicate_option
    duplicate of options[0]
  $[2].type  required
    type is required (mcq, true_false, short_answer or essay)
  $[4].source.year  invalid_year
    source.year must be a 4-digit year
  $[4].difficulty  invalid_difficulty
    difficulty must be easy, medium or hard

WARNINGS (6)
  $[1].explanation  missing_explanation
    students learn from the explanation; add one
  ...

verdict: 5 errors, 6 warnings
```

Every issue carries a JSON path (`$[3].options[1]`), a machine-readable code and a sentence you can act on. Errors exit 1, so it drops straight into a pre-publish step.

### Bank health

```bash
quiz-check examples/questions.json --stats
```

```
BANK HEALTH
  type         mcq 5 · true_false 1 · short_answer 1 · essay 1
  difficulty   easy 4 · medium 3 · hard 1
  source year  2021 2 · 2022 2 · 2023 2 · 2024 2
  answer slot  0 2 · 1 3
  options      4 average per mcq
  gaps         missing explanation 0 · missing source 0
  duplicates   none
```

`answer slot` is where the correct option sits in each mcq. When more than 60% of them land in one slot the report says so, because students work that out and stop reading the questions. Duplicates are found after Arabic folding, so إ/ا and ة/ه differences do not hide a repeated question.

### Variants with a correct key

```bash
quiz-check examples/questions.json --variant --seed mock-a --out mock-a.json
```

```
VARIANT
  seed             mock-a
  questions        8, new order: 6, 4, 2, 1, 3, 5, 7, 0
  options shuffled 5 of 5 mcq
  answer key       5 of 5 correct answers still point at the same option
  written          mock-a.json
```

The same seed always rebuilds the same paper, so two print runs are comparable. Before writing the file the CLI checks the variant's key against the bank it came from: for every mcq the option now marked correct must be the option that was correct before. If any of them slipped, it says which position broke and exits 1.

### Options

| Flag | What it does |
| --- | --- |
| `--stats` | print bank health after the validation report |
| `--variant` | build a shuffled variant with a remapped answer key |
| `--seed <text>` | seed for the variant (default: a timestamp, printed so you can rebuild) |
| `--out <file>` | where to write the variant (default: `<bank>.variant-<seed>.json`) |
| `--json` | the whole report as JSON, for a script or the app |
| `--strict` | warnings count as failures |
| `--no-color` | plain output even on a terminal |

Input can be a bare array of questions or an object with a `questions` array (the export shape). Exit codes: `0` valid, `1` problems found, `2` bad usage or an unreadable file.

## Tests

```bash
npm test
```

Nine tests, no network: the example bank validates clean, the planted problems come back with their paths, the same seed rebuilds the same paper, every variant keeps its key, `--strict` fails on warnings, `--json` parses, and a missing or malformed file exits 2 with a readable message.

## License

MIT © 2026 Yahia Reda
