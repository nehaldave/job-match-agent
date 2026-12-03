/**
 * A small skills vocabulary with aliases, so "nodejs", "Node" and "Node.js"
 * all count as the same skill. Used for the deterministic (no-LLM) matching and
 * for the grounding check on generated cover notes.
 */
export const SKILL_ALIASES: Record<string, string[]> = {
  'JavaScript': ['javascript', 'js', 'es6', 'ecmascript'],
  'TypeScript': ['typescript', 'ts'],
  'Node.js': ['node.js', 'nodejs', 'node'],
  'Express.js': ['express.js', 'expressjs', 'express'],
  'NestJS': ['nestjs', 'nest.js'],
  'React': ['react', 'react.js', 'reactjs'],
  'Next.js': ['next.js', 'nextjs'],
  'React Native': ['react native', 'react-native'],
  'Vue.js': ['vue', 'vue.js', 'vuejs'],
  'Angular': ['angular'],
  'GraphQL': ['graphql'],
  'REST APIs': ['rest', 'restful', 'rest api', 'rest apis'],
  'Python': ['python'],
  'Go': ['golang'],
  'Java': ['java'],
  'PostgreSQL': ['postgresql', 'postgres'],
  'MySQL': ['mysql'],
  'MongoDB': ['mongodb', 'mongo'],
  'Redis': ['redis'],
  'Elasticsearch': ['elasticsearch', 'elastic search', 'opensearch'],
  'Kafka': ['kafka'],
  'RabbitMQ': ['rabbitmq'],
  'AWS': ['aws', 'amazon web services'],
  'GCP': ['gcp', 'google cloud'],
  'Azure': ['azure'],
  'Docker': ['docker'],
  'Kubernetes': ['kubernetes', 'k8s'],
  'Terraform': ['terraform'],
  'CI/CD': ['ci/cd', 'cicd', 'continuous integration', 'github actions', 'jenkins'],
  'Microservices': ['microservices', 'microservice'],
  'Event-driven architecture': ['event-driven', 'event driven', 'event sourcing'],
  'System design': ['system design', 'distributed systems'],
  'Jest': ['jest'],
  'TDD': ['tdd', 'test-driven'],
  'Agile': ['agile', 'scrum'],
  'LLMs / AI': ['llm', 'llms', 'generative ai', 'genai', 'openai', 'anthropic', 'claude', 'prompt engineering'],
};

const ALIAS_TO_SKILL: Map<string, string> = new Map(
  Object.entries(SKILL_ALIASES).flatMap(([skill, aliases]) =>
    [skill.toLowerCase(), ...aliases].map((alias) => [alias, skill] as [string, string]),
  ),
);

/** Maps any alias ("k8s", "nodejs") to its canonical name, or returns the trimmed input if unknown. */
export function canonicalSkill(name: string): string {
  const key = name.trim().toLowerCase();
  return ALIAS_TO_SKILL.get(key) ?? name.trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

// Longest aliases first so "react native" wins over "react".
const ALIAS_PATTERNS = [...ALIAS_TO_SKILL.entries()]
  .sort(([a], [b]) => b.length - a.length)
  .map(([alias, skill]) => ({
    skill,
    alias,
    // Word-ish boundaries that also work around dots and slashes ("node.js", "ci/cd").
    pattern: new RegExp(`(^|[^a-z0-9+#])${escapeRegex(alias)}(?=$|[^a-z0-9+#])`, 'i'),
  }));

/** Ambiguous short aliases only count when not written all-lowercase ("Go", "TS", "REST", but not "go to", "rest of"). */
const CASE_SENSITIVE_ALIASES = new Set(['go', 'ts', 'js', 'rest', 'java']);

/** Finds known skills mentioned anywhere in free text. Deterministic; no LLM involved. */
export function extractSkills(text: string): string[] {
  const found = new Set<string>();
  let remaining = text;
  for (const { skill, alias, pattern } of ALIAS_PATTERNS) {
    const global = new RegExp(pattern.source, 'gi');
    let counted = false;
    remaining = remaining.replace(global, (whole: string, prefix: string) => {
      const word = whole.slice(prefix.length);
      if (CASE_SENSITIVE_ALIASES.has(alias) && word === word.toLowerCase()) return whole;
      counted = true;
      // Blank the match so "react native" is not also counted as "react".
      return prefix + ' '.repeat(word.length);
    });
    if (counted) found.add(skill);
  }
  return [...found].sort();
}

/** The known skill mentioned earliest in `text`, e.g. "Node.js" for "Node.js and Kafka". */
export function firstSkillIn(text: string): string | undefined {
  let best: { skill: string; index: number } | undefined;
  for (const { skill, alias, pattern } of ALIAS_PATTERNS) {
    const global = new RegExp(pattern.source, 'gi');
    for (const match of text.matchAll(global)) {
      const word = match[0].slice(match[1]!.length);
      if (CASE_SENSITIVE_ALIASES.has(alias) && word === word.toLowerCase()) continue;
      const index = match.index! + match[1]!.length;
      // On a tie (same start), the longer alias wins because patterns are sorted longest first.
      if (!best || index < best.index) best = { skill, index };
      break;
    }
  }
  return best?.skill;
}
