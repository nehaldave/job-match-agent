import { checkGrounding } from '../src/grounding';
import { parseProfile } from '../src/profile';
import { scoreMatch } from '../src/score';
import { JobAnalysis } from '../src/types';

const profile = parseProfile({
  name: 'Test Candidate',
  headline: 'Engineer',
  totalYears: 7,
  location: 'Pune',
  openTo: ['remote', 'Bengaluru'],
  skills: { nodejs: 7, TypeScript: 6, Postgres: 5, React: 5, Docker: 4 },
  achievements: ['Cut API latency by 40% with caching'],
  minSalary: { amount: 2500000, currency: 'INR' },
});

function job(overrides: Partial<JobAnalysis> = {}): JobAnalysis {
  return {
    title: 'Backend Engineer',
    company: 'Acme',
    location: 'Remote',
    remote: true,
    mustHaveSkills: ['Node.js', 'TypeScript', 'PostgreSQL'],
    niceToHaveSkills: ['Docker'],
    minYears: 5,
    seniority: 'senior',
    salary: null,
    summary: '',
    ...overrides,
  };
}

describe('parseProfile', () => {
  it('normalises skill names', () => {
    expect(profile.skills).toMatchObject({ 'Node.js': 7, PostgreSQL: 5 });
  });
});

describe('scoreMatch', () => {
  it('gives a perfect remote match full marks', () => {
    const result = scoreMatch(profile, job());
    expect(result.score).toBe(100);
    expect(result.verdict).toBe('strong');
    expect(result.missingMustHave).toEqual([]);
  });

  it('reports missing must-haves and lowers the score', () => {
    const result = scoreMatch(profile, job({ mustHaveSkills: ['Node.js', 'Kafka', 'Go', 'PostgreSQL'] }));
    expect(result.missingMustHave).toEqual(['Kafka', 'Go']);
    expect(result.score).toBe(70); // 2/4 of 60 + 15 + 15 + 10
    expect(result.flags.join(' ')).toContain('missing must-haves: Kafka, Go');
  });

  it('gives partial experience credit when close to the minimum', () => {
    const result = scoreMatch(profile, job({ minYears: 10 }));
    expect(result.score).toBe(91); // 15 * (0.7 - 0.5) * 2 = 6 of 15
    expect(result.flags[0]).toContain('asks for 10+ years');
  });

  it('flags on-site jobs outside preferred places', () => {
    const result = scoreMatch(profile, job({ remote: false, location: 'Chennai' }));
    expect(result.score).toBe(90);
    expect(result.flags[0]).toContain('Chennai');
  });

  it('accepts on-site jobs in a preferred city', () => {
    expect(scoreMatch(profile, job({ remote: false, location: 'Bengaluru, India' })).score).toBe(100);
  });

  it('penalises listings that pay below the salary floor', () => {
    const result = scoreMatch(profile, job({ salary: { min: 1200000, max: 1800000, currency: 'INR' } }));
    expect(result.score).toBe(80);
    expect(result.flags[0]).toContain('below the floor');
  });

  it('ignores salaries in another currency', () => {
    expect(scoreMatch(profile, job({ salary: { min: 50000, max: 60000, currency: 'EUR' } })).score).toBe(100);
  });
});

describe('checkGrounding', () => {
  it('passes a note that only uses profile facts', () => {
    const note = 'I have 7+ years of Node.js and 6 years of TypeScript, and I cut API latency by 40% with caching.';
    expect(checkGrounding(note, profile)).toEqual([]);
  });

  it('catches skills the candidate does not have', () => {
    const issues = checkGrounding('I have shipped Kafka pipelines on Kubernetes.', profile);
    expect(issues.map((i) => i.detail)).toEqual([
      'mentions Kafka, which is not in the profile',
      'mentions Kubernetes, which is not in the profile',
    ]);
  });

  it('catches inflated years', () => {
    const issues = checkGrounding('I bring 9 years of React experience.', profile);
    expect(issues).toEqual([{ kind: 'inflated-years', detail: 'claims 9 years of React; profile has 5' }]);
  });

  it('catches inflated total experience', () => {
    expect(checkGrounding('With 12 years building software, I...', profile)[0]?.kind).toBe('inflated-years');
  });

  it('catches made-up percentages', () => {
    const issues = checkGrounding('I improved conversion by 25%.', profile);
    expect(issues).toEqual([{ kind: 'unknown-number', detail: 'uses 25%, which is not in any achievement' }]);
  });
});
