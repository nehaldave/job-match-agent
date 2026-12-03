#!/usr/bin/env node
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ClaudeAnalyzer, JobAnalyzer, OfflineAnalyzer } from './analyzer';
import { rankJobs } from './pipeline';
import { loadProfile } from './profile';
import { renderReport } from './report';

const USAGE = `Usage: job-match --profile <profile.json> --jobs <file|dir|url>... [--out report.md] [--offline] [--min-score 60]

  --profile    Candidate profile (see examples/profile.example.json)
  --jobs       Job descriptions: .txt/.md files, a folder of them, or http(s) URLs
  --out        Write the Markdown report here (default: print to stdout)
  --offline    Heuristic matching only, no API key needed (no cover notes)
  --min-score  Only write cover notes for jobs scoring at least this (default 60)

Set ANTHROPIC_API_KEY (and optionally ANTHROPIC_MODEL) to use Claude.`;

interface Args {
  profile?: string;
  jobs: string[];
  out?: string;
  offline: boolean;
  minScore: number;
}

export function parseArgs(argv: string[]): Args {
  const args: Args = { jobs: [], offline: false, minScore: 60 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--profile') args.profile = argv[++i];
    else if (arg === '--out') args.out = argv[++i];
    else if (arg === '--offline') args.offline = true;
    else if (arg === '--min-score') args.minScore = Number(argv[++i]);
    else if (arg === '--jobs') {
      while (argv[i + 1] && !argv[i + 1]!.startsWith('--')) args.jobs.push(argv[++i]!);
    } else if (arg === '--help' || arg === '-h') {
      console.log(USAGE);
      process.exit(0);
    } else throw new Error(`Unknown argument: ${arg}\n\n${USAGE}`);
  }
  if (!args.profile || args.jobs.length === 0) throw new Error(USAGE);
  return args;
}

/** Strips tags and scripts from an HTML page, keeping readable text with line breaks. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|br|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

async function loadJobs(inputs: string[]): Promise<{ source: string; text: string }[]> {
  const jobs: { source: string; text: string }[] = [];
  for (const input of inputs) {
    if (/^https?:\/\//.test(input)) {
      const response = await fetch(input, { headers: { 'user-agent': 'job-match-agent' } });
      if (!response.ok) throw new Error(`Could not fetch ${input}: HTTP ${response.status}`);
      jobs.push({ source: input, text: htmlToText(await response.text()).slice(0, 20_000) });
    } else if (statSync(input).isDirectory()) {
      for (const name of readdirSync(input).filter((n) => /\.(txt|md)$/i.test(n)).sort()) {
        jobs.push({ source: name, text: readFileSync(join(input, name), 'utf8') });
      }
    } else {
      jobs.push({ source: input, text: readFileSync(input, 'utf8') });
    }
  }
  return jobs;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const profile = loadProfile(args.profile!);
  const jobs = await loadJobs(args.jobs);
  const analyzer: JobAnalyzer = args.offline ? new OfflineAnalyzer() : ClaudeAnalyzer.fromEnv();

  const results = await rankJobs(profile, jobs, analyzer, { coverNoteMinScore: args.minScore });
  const report = renderReport(profile, results);
  if (args.out) {
    writeFileSync(args.out, report);
    console.error(`Wrote ${results.length} match(es) to ${args.out}`);
  } else {
    process.stdout.write(report);
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
