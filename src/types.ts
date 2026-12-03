import { z } from 'zod';

/** What we need to know about a job, whether extracted by Claude or by the offline heuristics. */
export const jobAnalysisSchema = z.object({
  title: z.string(),
  company: z.string(),
  location: z.string(),
  remote: z.boolean(),
  mustHaveSkills: z.array(z.string()),
  niceToHaveSkills: z.array(z.string()),
  minYears: z.number().nonnegative().nullable(),
  seniority: z.enum(['junior', 'mid', 'senior', 'lead', 'unknown']),
  salary: z
    .object({ min: z.number().nullable(), max: z.number().nullable(), currency: z.string() })
    .nullable(),
  summary: z.string(),
});

export type JobAnalysis = z.infer<typeof jobAnalysisSchema>;

export interface SkillMatch {
  skill: string;
  required: boolean;
  candidateYears: number | undefined;
}

export interface MatchScore {
  /** 0-100 overall fit. */
  score: number;
  verdict: 'strong' | 'good' | 'stretch' | 'poor';
  matched: SkillMatch[];
  missingMustHave: string[];
  missingNiceToHave: string[];
  reasons: string[];
  flags: string[];
}

export interface GroundingIssue {
  kind: 'unknown-skill' | 'inflated-years' | 'unknown-number';
  detail: string;
}

export interface MatchResult {
  source: string;
  analysis: JobAnalysis;
  match: MatchScore;
  coverNote?: string;
  grounding: GroundingIssue[];
  mode: 'claude' | 'offline';
}
