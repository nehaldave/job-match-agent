# job-match-agent

[![CI](https://github.com/nehaldave/job-match-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/nehaldave/job-match-agent/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Claude](https://img.shields.io/badge/LLM-Claude-D97757)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

A TypeScript CLI that ranks job descriptions against a candidate profile with Claude. It gives each job a fit score, lists the skill gaps, and writes a cover note that **cannot invent experience**.

The interesting part is the line between what the LLM does and what plain code does:

| Step | Done by | Why |
|---|---|---|
| Read a messy job post and pull out title, skills, years, location, salary | **Claude** (forced tool call + Zod validation) | Language understanding is what LLMs are good at |
| Fit score (0–100) and skill gaps | **Plain TypeScript** | Explainable, testable, and the same every run |
| Cover note | **Claude** | Writing |
| Check the note against the profile, and retry once with the exact problems | **Plain TypeScript** | LLMs embellish; a deterministic guard catches it |

## What the grounding check catches

Every generated cover note is checked before you see it:

- **Skills the candidate doesn't have.** "Built Kafka pipelines" fails if Kafka isn't in the profile.
- **Inflated years.** "9 years of React" fails if the profile says 5.
- **Made-up numbers.** "Improved conversion by 25%" fails unless that figure is in the profile's achievements.

If a draft fails, Claude gets one retry with the exact list of problems. Anything still wrong is shown in the report as **❗ Review before sending**, never hidden.

Job posts are treated as untrusted input: they're wrapped in tags and the system prompt tells the model to ignore any instructions inside them (prompt-injection hygiene).

## Quick start

```bash
npm ci

# No API key needed: heuristic extraction, scores and gaps, no cover notes
npm run demo            # writes examples/report.md

# With Claude: better extraction on real listings + grounded cover notes
export ANTHROPIC_API_KEY=sk-ant-...
npm run build
node dist/cli.js --profile examples/profile.example.json --jobs examples/jobs --out report.md
```

`--jobs` accepts `.txt`/`.md` files, folders of them, or `https://` URLs (the page is fetched and stripped to text). Set `ANTHROPIC_MODEL` to choose the model. The default is `claude-sonnet-5-5`.

### Example output (offline mode)

| # | Score | Role | Company | Location | Missing must-haves |
|---|---|---|---|---|---|
| 1 | 90 🟢 Strong | Senior Backend Engineer (Node.js) | Brightlane Logistics | Remote (India) | — |
| 2 | 85 🟢 Strong | Frontend Engineer, React | Kiezware GmbH | Berlin, Germany (hybrid) | — |
| 3 | 6 🔴 Poor | Lead Data Engineer | Northwind Analytics | Chennai (on-site) | GCP, Go, Java, Kafka, Python |

All companies and the candidate in `examples/` are fictional.

## The profile

```jsonc
{
  "name": "Alex Example",
  "totalYears": 7,
  "location": "Pune",
  "openTo": ["remote", "Pune", "Bengaluru", "Germany"],
  "skills": { "Node.js": 7, "TypeScript": 6, "React": 5 },   // years per skill: the only years a note may claim
  "achievements": ["Cut p95 API latency by 40% ..."],           // the only numbers a note may use
  "minSalary": { "amount": 2500000, "currency": "INR" }          // flags listings that pay less
}
```

Skill names are normalised (`nodejs`, `Node`, `Node.js` are the same skill; `k8s` is Kubernetes).

## How the score works

| Part | Points |
|---|---|
| Must-have skills covered | 60 × share covered |
| Nice-to-have skills covered | 15 × share covered |
| Experience (full if you meet the minimum, partial if within half of it) | 15 |
| Location (remote and you're open to remote, or a city you listed) | 10 |
| Listed salary max below your floor (same currency) | −20 |

Verdicts: 80+ strong, 65+ good, 45+ stretch, below that poor. Cover notes are only written for jobs scoring 60+ (`--min-score`), to save tokens.

## Development

```bash
npm run typecheck
npm test              # 33 Jest tests, including a scripted fake of Claude for the retry logic
npm run test:coverage
```

CI runs the type check, the tests with coverage, and the offline demo, and posts the demo report to the run summary.

```
src/
  analyzer.ts    ClaudeAnalyzer (tool use + Zod) and OfflineAnalyzer (heuristics)
  score.ts       deterministic fit score
  grounding.ts   cover-note fact check
  skills.ts      skill vocabulary, aliases, extraction
  pipeline.ts    analyse → score → write → check → retry
  report.ts      Markdown report
  cli.ts         command line, file/folder/URL loading
```

## License

MIT © Nehal Dave
