import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ClaudeAnalyzer, CoverNoteInput, JobAnalyzer, OfflineAnalyzer } from '../src/analyzer';
import { htmlToText, parseArgs } from '../src/cli';
import { matchJob, rankJobs } from '../src/pipeline';
import { loadProfile } from '../src/profile';
import { renderReport } from '../src/report';
import { JobAnalysis } from '../src/types';

const profile = loadProfile(join(__dirname, '../examples/profile.example.json'));
const jobsDir = join(__dirname, '../examples/jobs');
const exampleJobs = readdirSync(jobsDir)
  .sort()
  .map((name) => ({ source: name, text: readFileSync(join(jobsDir, name), 'utf8') }));

describe('OfflineAnalyzer on the example jobs', () => {
  const analyzer = new OfflineAnalyzer();

  it('splits required and nice-to-have skills', async () => {
    const analysis = await analyzer.analyze(exampleJobs[0]!.text);
    expect(analysis).toMatchObject({
      title: 'Senior Backend Engineer (Node.js)',
      company: 'Brightlane Logistics',
      remote: true,
      minYears: 5,
      seniority: 'senior',
    });
    expect(analysis.mustHaveSkills).toEqual(
      expect.arrayContaining(['Node.js', 'TypeScript', 'PostgreSQL', 'Docker', 'AWS', 'Microservices', 'Jest', 'CI/CD']),
    );
    expect(analysis.niceToHaveSkills).toEqual(['Kafka', 'Kubernetes', 'Redis']);
  });

  it('ranks the example jobs from best to worst fit', async () => {
    const results = await rankJobs(profile, exampleJobs, analyzer);
    expect(results.map((r) => r.source)).toEqual([
      '01-senior-backend-remote.txt',
      '02-frontend-berlin.txt',
      '03-data-engineer-onsite.txt',
    ]);
    expect(results[0]!.match.verdict).toBe('strong');
    expect(results[2]!.match.verdict).toBe('poor');
    expect(results.every((r) => r.coverNote === undefined)).toBe(true);
  });
});

/** A scripted stand-in for Claude, so the pipeline can be tested without an API key. */
class FakeAnalyzer implements JobAnalyzer {
  readonly mode = 'claude' as const;
  readonly coverNoteCalls: CoverNoteInput[] = [];

  constructor(
    private readonly analysis: JobAnalysis,
    private readonly drafts: string[],
  ) {}

  async analyze(): Promise<JobAnalysis> {
    return this.analysis;
  }

  async writeCoverNote(input: CoverNoteInput): Promise<string> {
    this.coverNoteCalls.push(input);
    return this.drafts.shift() ?? '';
  }
}

const strongJob: JobAnalysis = {
  title: 'Backend Engineer',
  company: 'Acme',
  location: 'Remote',
  remote: true,
  mustHaveSkills: ['Node.js', 'PostgreSQL'],
  niceToHaveSkills: [],
  minYears: 5,
  seniority: 'senior',
  salary: null,
  summary: 'APIs for payments.',
};

describe('matchJob with a cover-note writer', () => {
  it('keeps a grounded first draft', async () => {
    const fake = new FakeAnalyzer(strongJob, ['I have 7+ years of Node.js and 5 years of PostgreSQL.']);
    const result = await matchJob(profile, 'acme.txt', 'ignored', fake);
    expect(result.grounding).toEqual([]);
    expect(fake.coverNoteCalls).toHaveLength(1);
  });

  it('retries once with feedback when the draft invents experience', async () => {
    const fake = new FakeAnalyzer(strongJob, [
      'I have 10 years of Node.js and deep Kafka experience.',
      'I have 7+ years of Node.js and 5 years of PostgreSQL.',
    ]);
    const result = await matchJob(profile, 'acme.txt', 'ignored', fake);
    expect(fake.coverNoteCalls).toHaveLength(2);
    expect(fake.coverNoteCalls[1]!.feedback).toEqual([
      'mentions Kafka, which is not in the profile',
      'claims 10 years of Node.js; profile has 7',
    ]);
    expect(result.coverNote).toBe('I have 7+ years of Node.js and 5 years of PostgreSQL.');
    expect(result.grounding).toEqual([]);
  });

  it('reports problems that survive the retry instead of hiding them', async () => {
    const fake = new FakeAnalyzer(strongJob, ['Kafka expert.', 'Still a Kafka expert.']);
    const result = await matchJob(profile, 'acme.txt', 'ignored', fake);
    expect(result.grounding.map((g) => g.kind)).toEqual(['unknown-skill']);
    expect(renderReport(profile, [result])).toContain('❗ Review before sending');
  });

  it('skips cover notes for poor fits', async () => {
    const fake = new FakeAnalyzer({ ...strongJob, mustHaveSkills: ['Go', 'Kafka', 'Spark'] }, ['unused']);
    const result = await matchJob(profile, 'x.txt', 'ignored', fake);
    expect(result.coverNote).toBeUndefined();
    expect(fake.coverNoteCalls).toHaveLength(0);
  });
});

describe('ClaudeAnalyzer request shape', () => {
  it('forces the analysis tool and validates its output', async () => {
    const create = jest.fn().mockResolvedValue({
      content: [{ type: 'tool_use', id: 't1', name: 'record_job_analysis', input: strongJob }],
    });
    const analyzer = new ClaudeAnalyzer({ messages: { create } } as never, 'test-model');

    await expect(analyzer.analyze('Some JD')).resolves.toEqual(strongJob);
    const request = create.mock.calls[0][0];
    expect(request.model).toBe('test-model');
    expect(request.tool_choice).toEqual({ type: 'tool', name: 'record_job_analysis' });
    expect(request.messages[0].content).toContain('<job_description>');
  });

  it('rejects malformed tool output', async () => {
    const create = jest.fn().mockResolvedValue({
      content: [{ type: 'tool_use', id: 't1', name: 'record_job_analysis', input: { title: 'x' } }],
    });
    const analyzer = new ClaudeAnalyzer({ messages: { create } } as never, 'test-model');
    await expect(analyzer.analyze('JD')).rejects.toThrow();
  });
});

describe('CLI helpers', () => {
  it('parses arguments', () => {
    expect(parseArgs(['--profile', 'p.json', '--jobs', 'a.txt', 'b.txt', '--offline', '--min-score', '70'])).toEqual({
      profile: 'p.json',
      jobs: ['a.txt', 'b.txt'],
      offline: true,
      minScore: 70,
    });
  });

  it('turns HTML into readable text', () => {
    expect(htmlToText('<h1>Role</h1><script>x()</script><p>Node.js &amp; React</p>')).toBe('Role\n Node.js & React');
  });
});
