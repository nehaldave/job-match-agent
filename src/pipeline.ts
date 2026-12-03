import { JobAnalyzer } from './analyzer';
import { checkGrounding } from './grounding';
import { Profile } from './profile';
import { scoreMatch } from './score';
import { MatchResult } from './types';

export interface MatchOptions {
  /** Only write cover notes for jobs scoring at least this much (saves tokens on poor fits). */
  coverNoteMinScore?: number;
}

/** Analyse one job, score it, and (for good fits) write a cover note that passes the grounding check. */
export async function matchJob(
  profile: Profile,
  source: string,
  jobText: string,
  analyzer: JobAnalyzer,
  { coverNoteMinScore = 60 }: MatchOptions = {},
): Promise<MatchResult> {
  const analysis = await analyzer.analyze(jobText);
  const match = scoreMatch(profile, analysis);

  let coverNote: string | undefined;
  let grounding: MatchResult['grounding'] = [];
  if (match.score >= coverNoteMinScore) {
    coverNote = await analyzer.writeCoverNote({ profile, job: analysis, match });
    if (coverNote) {
      grounding = checkGrounding(coverNote, profile);
      if (grounding.length) {
        // One corrective retry with the exact problems; anything left is reported, never hidden.
        coverNote = await analyzer.writeCoverNote({
          profile,
          job: analysis,
          match,
          feedback: grounding.map((issue) => issue.detail),
        });
        grounding = coverNote ? checkGrounding(coverNote, profile) : [];
      }
    }
  }

  return { source, analysis, match, coverNote, grounding, mode: analyzer.mode };
}

/** Match many jobs (sequentially, to stay well inside API rate limits) and sort best first. */
export async function rankJobs(
  profile: Profile,
  jobs: { source: string; text: string }[],
  analyzer: JobAnalyzer,
  options?: MatchOptions,
): Promise<MatchResult[]> {
  const results: MatchResult[] = [];
  for (const job of jobs) {
    results.push(await matchJob(profile, job.source, job.text, analyzer, options));
  }
  return results.sort((a, b) => b.match.score - a.match.score);
}
