import { Profile, yearsIn } from './profile';
import { canonicalSkill } from './skills';
import { JobAnalysis, MatchScore, SkillMatch } from './types';

/**
 * Deterministic fit score. Claude extracts what the job needs; the score itself
 * is plain arithmetic, so it is explainable, testable and stable between runs.
 *
 *   must-have coverage  60 points
 *   nice-to-have        15 points
 *   experience level    15 points
 *   location fit        10 points
 */
export function scoreMatch(profile: Profile, job: JobAnalysis): MatchScore {
  const reasons: string[] = [];
  const flags: string[] = [];

  const mustHave = unique(job.mustHaveSkills.map(canonicalSkill));
  const niceToHave = unique(job.niceToHaveSkills.map(canonicalSkill)).filter((s) => !mustHave.includes(s));

  const matched: SkillMatch[] = [];
  const missingMustHave: string[] = [];
  const missingNiceToHave: string[] = [];

  for (const skill of mustHave) {
    const years = yearsIn(profile, skill);
    if (years !== undefined) matched.push({ skill, required: true, candidateYears: years });
    else missingMustHave.push(skill);
  }
  for (const skill of niceToHave) {
    const years = yearsIn(profile, skill);
    if (years !== undefined) matched.push({ skill, required: false, candidateYears: years });
    else missingNiceToHave.push(skill);
  }

  const mustCoverage = mustHave.length === 0 ? 1 : (mustHave.length - missingMustHave.length) / mustHave.length;
  const niceCoverage = niceToHave.length === 0 ? 1 : (niceToHave.length - missingNiceToHave.length) / niceToHave.length;
  let score = mustCoverage * 60 + niceCoverage * 15;
  reasons.push(`${mustHave.length - missingMustHave.length}/${mustHave.length} must-have skills`);
  if (niceToHave.length) reasons.push(`${niceToHave.length - missingNiceToHave.length}/${niceToHave.length} nice-to-have skills`);

  // Experience: full points if the candidate meets the minimum, partial if close.
  if (job.minYears === null) {
    score += 15;
  } else if (profile.totalYears >= job.minYears) {
    score += 15;
    reasons.push(`${profile.totalYears}+ years meets the ${job.minYears}+ asked`);
  } else {
    const ratio = profile.totalYears / job.minYears;
    score += 15 * Math.max(0, ratio - 0.5) * 2;
    flags.push(`asks for ${job.minYears}+ years; profile has ${profile.totalYears}`);
  }

  // Location: remote jobs fit anyone open to remote; on-site jobs need a matching place.
  const open = profile.openTo.map((p) => p.toLowerCase());
  const location = job.location.toLowerCase();
  const locationFits =
    (job.remote && open.includes('remote')) ||
    open.some((place) => place !== 'remote' && location.includes(place)) ||
    location.includes(profile.location.toLowerCase());
  if (locationFits) {
    score += 10;
  } else {
    flags.push(`location "${job.location}" is not in the profile's preferences`);
  }

  // Salary: only flag when the listing states a max below the candidate's floor, in the same currency.
  if (profile.minSalary && job.salary?.max && job.salary.currency.toUpperCase() === profile.minSalary.currency.toUpperCase()) {
    if (job.salary.max < profile.minSalary.amount) {
      flags.push(`listed salary max ${job.salary.max} ${job.salary.currency} is below the floor of ${profile.minSalary.amount}`);
      score -= 20;
    }
  }

  if (missingMustHave.length) flags.push(`missing must-haves: ${missingMustHave.join(', ')}`);

  const final = Math.round(Math.min(100, Math.max(0, score)));
  return {
    score: final,
    verdict: final >= 80 ? 'strong' : final >= 65 ? 'good' : final >= 45 ? 'stretch' : 'poor',
    matched,
    missingMustHave,
    missingNiceToHave,
    reasons,
    flags,
  };
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}
