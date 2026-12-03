import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { canonicalSkill } from './skills';

export const profileSchema = z.object({
  name: z.string().min(1),
  headline: z.string().min(1),
  totalYears: z.number().nonnegative(),
  location: z.string().min(1),
  /** e.g. ["remote", "Pune", "Germany"]. "remote" matches any remote job. */
  openTo: z.array(z.string()).default([]),
  /** Years per skill. Cover notes may only state years that appear here. */
  skills: z.record(z.string(), z.number().nonnegative()),
  /** Verifiable achievements the cover note may draw on. Nothing else is claimed. */
  achievements: z.array(z.string()).default([]),
  links: z.array(z.string().url()).default([]),
  /** Minimum acceptable salary, used only to flag listings that state a lower range. */
  minSalary: z.object({ amount: z.number().positive(), currency: z.string().length(3) }).optional(),
});

export type Profile = z.infer<typeof profileSchema>;

export function parseProfile(data: unknown): Profile {
  const profile = profileSchema.parse(data);
  // Normalise skill names so "nodejs" and "Node.js" are the same key.
  const skills: Record<string, number> = {};
  for (const [name, years] of Object.entries(profile.skills)) {
    const key = canonicalSkill(name);
    skills[key] = Math.max(skills[key] ?? 0, years);
  }
  return { ...profile, skills };
}

export function loadProfile(path: string): Profile {
  return parseProfile(JSON.parse(readFileSync(path, 'utf8')));
}

export function yearsIn(profile: Profile, skill: string): number | undefined {
  return profile.skills[canonicalSkill(skill)];
}
