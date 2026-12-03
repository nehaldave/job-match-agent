import { canonicalSkill, extractSkills } from '../src/skills';

describe('canonicalSkill', () => {
  it.each([
    ['nodejs', 'Node.js'],
    ['Node', 'Node.js'],
    ['k8s', 'Kubernetes'],
    ['postgres', 'PostgreSQL'],
    ['Some Niche Tool', 'Some Niche Tool'],
  ])('%s -> %s', (input, expected) => {
    expect(canonicalSkill(input)).toBe(expected);
  });
});

describe('extractSkills', () => {
  it('finds skills written in different forms', () => {
    expect(extractSkills('We use NodeJS, k8s and Postgres with a React front end.')).toEqual([
      'Kubernetes',
      'Node.js',
      'PostgreSQL',
      'React',
    ]);
  });

  it('does not count React when only React Native is mentioned', () => {
    expect(extractSkills('Build our app in React Native. React Native experience is key.')).toEqual(['React Native']);
  });

  it('handles dots and slashes in names', () => {
    expect(extractSkills('Next.js on Vercel, CI/CD with GitHub Actions')).toEqual(['CI/CD', 'Next.js']);
  });

  it('ignores ambiguous words in lower case', () => {
    expect(extractSkills('Read the rest of the doc before you go home.')).toEqual([]);
    expect(extractSkills('Services written in Go behind a REST gateway')).toEqual(['Go', 'REST APIs']);
  });

  it('does not match skills inside other words', () => {
    expect(extractSkills('A javascripty mongoose reactor')).toEqual([]);
  });
});
