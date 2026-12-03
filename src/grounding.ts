import { Profile, yearsIn } from './profile';
import { extractSkills, firstSkillIn } from './skills';
import { GroundingIssue } from './types';

/**
 * Checks a generated cover note against the profile, so the model cannot quietly
 * invent experience:
 *  - every known skill it mentions must be in the profile
 *  - every "N years/N+ years of X" claim must not exceed the profile's years for X
 *  - every percentage must appear in one of the profile's achievements
 */
export function checkGrounding(note: string, profile: Profile): GroundingIssue[] {
  const issues: GroundingIssue[] = [];

  for (const skill of extractSkills(note)) {
    if (yearsIn(profile, skill) === undefined) {
      issues.push({ kind: 'unknown-skill', detail: `mentions ${skill}, which is not in the profile` });
    }
  }

  const yearsClaim = /(\d+(?:\.\d+)?)\+?\s*years?\s+(?:of\s+)?(?:experience\s+(?:with|in)\s+)?([A-Za-z][\w.#/+ -]{1,30})/g;
  for (const match of note.matchAll(yearsClaim)) {
    const claimed = Number(match[1]);
    const subject = match[2] ?? '';
    const skill = firstSkillIn(subject);
    if (!skill) {
      // "8+ years building software" style claims are checked against total years.
      if (/^(building|in software|of software|software|engineering|experience)/i.test(subject.trim()) && claimed > profile.totalYears) {
        issues.push({ kind: 'inflated-years', detail: `claims ${claimed} years overall; profile has ${profile.totalYears}` });
      }
      continue;
    }
    const actual = yearsIn(profile, skill);
    if (actual !== undefined && claimed > actual) {
      issues.push({ kind: 'inflated-years', detail: `claims ${claimed} years of ${skill}; profile has ${actual}` });
    }
  }

  const allowedNumbers = profile.achievements.join(' ');
  for (const match of note.matchAll(/(\d+(?:\.\d+)?)\s?%/g)) {
    if (!allowedNumbers.includes(`${match[1]}%`) && !allowedNumbers.includes(`${match[1]} %`)) {
      issues.push({ kind: 'unknown-number', detail: `uses ${match[0]}, which is not in any achievement` });
    }
  }

  return issues;
}
