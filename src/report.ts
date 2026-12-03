import { Profile } from './profile';
import { MatchResult } from './types';

const VERDICT_LABEL = { strong: '🟢 Strong', good: '🟡 Good', stretch: '🟠 Stretch', poor: '🔴 Poor' } as const;

function cell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

/** Renders ranked results as a Markdown report: a summary table, then one section per job. */
export function renderReport(profile: Profile, results: MatchResult[], generatedAt: Date = new Date()): string {
  const out: string[] = [];
  out.push(`# Job matches for ${profile.name}`, '');
  out.push(`_${results.length} job(s) analysed on ${generatedAt.toISOString().slice(0, 10)} · mode: ${results[0]?.mode ?? 'n/a'}_`, '');
  out.push('| # | Score | Role | Company | Location | Missing must-haves |', '|---|---|---|---|---|---|');
  results.forEach((r, i) => {
    out.push(
      `| ${i + 1} | ${r.match.score} ${VERDICT_LABEL[r.match.verdict]} | ${cell(r.analysis.title)} | ${cell(r.analysis.company)} | ${cell(
        r.analysis.remote && !/remote/i.test(r.analysis.location) ? `${r.analysis.location} (remote)` : r.analysis.location,
      )} | ${cell(r.match.missingMustHave.join(', ') || '—')} |`,
    );
  });

  results.forEach((r, i) => {
    out.push('', `## ${i + 1}. ${r.analysis.title} · ${r.analysis.company}`, '');
    out.push(`**Score:** ${r.match.score}/100 (${VERDICT_LABEL[r.match.verdict]}) · **Source:** ${r.source}`, '');
    if (r.analysis.summary) out.push(r.analysis.summary, '');
    out.push(`- Why: ${r.match.reasons.join('; ')}`);
    const matched = r.match.matched.map((m) => `${m.skill} (${m.candidateYears}y${m.required ? '' : ', nice-to-have'})`);
    out.push(`- Matched: ${matched.join(', ') || '—'}`);
    if (r.match.flags.length) out.push(`- ⚠️ ${r.match.flags.join('; ')}`);
    if (r.coverNote) {
      out.push('', '**Cover note**', '', ...r.coverNote.split('\n').map((l) => `> ${l}`));
      if (r.grounding.length) {
        out.push('', `❗ Review before sending: ${r.grounding.map((g) => g.detail).join('; ')}`);
      } else {
        out.push('', '✅ Every skill, year and number in this note is backed by the profile.');
      }
    }
  });
  return out.join('\n') + '\n';
}
