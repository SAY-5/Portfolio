// Facts about the author shown on the home page. They match the GitHub profile
// at github.com/SAY-5, which is the source for the open source figures.

export const site = {
  name: 'Sai Asish Y',
  handle: 'SAY-5',
  role: 'Software engineer',
  focus: 'distributed systems, low latency infrastructure, databases',
  status: 'Open to SDE and SWE roles',
  statement:
    'Software engineer working on distributed systems, low latency infrastructure, and databases. MS in Computer Science from Stony Brook University, B.Tech from VIT. Previously at Nokia and in two research labs.',
  facts: [
    { label: 'Education', lines: ['MS Computer Science, Stony Brook University', 'B.Tech, VIT'] },
    {
      label: 'Previously',
      lines: ['Nokia', 'CUBIT', 'Data Management and Biomedical Analytics Lab'],
    },
    { label: 'Now', lines: ['Open to SDE and SWE roles'] },
  ],
  links: {
    github: 'https://github.com/SAY-5',
    linkedin: 'https://www.linkedin.com/in/saiasishy/',
    email: 'saiasish.cnp@gmail.com',
    demos: 'https://showcases-lime.vercel.app',
  },
} as const;

// Projects stepped through in the home showcase, in order.
export const showcaseNames: readonly string[] = [
  'scanguard',
  'dispatchgrid',
  'ledgermesh',
  'failsafe',
  'snapvault',
  'modelgate',
  'agentdesk',
  'codelens',
];

export type OpenSourceNumbers = {
  mergedElsewhere: number;
  publicRepos: number;
  taken: string;
};

// Last figures read from GitHub. The page refreshes them from the profile
// repository's daily build when that file is reachable.
export const openSourceFallback: OpenSourceNumbers = {
  mergedElsewhere: 1453,
  publicRepos: 166,
  taken: '2026-12-02',
};

export const NUMBERS_URL = 'https://raw.githubusercontent.com/SAY-5/SAY-5/main/assets/numbers.json';

// Ceilings far above anything real, so a broken or tampered file cannot put
// an absurd figure on the page.
const MAX_MERGED = 1_000_000;
const MAX_REPOS = 100_000;

function inRange(n: number, max: number): boolean {
  return Number.isFinite(n) && n >= 0 && n <= max;
}

// True for a real calendar date written as YYYY-MM-DD.
function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

export function parseNumbers(raw: unknown): OpenSourceNumbers | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const merged = r.mergedPRsElsewhere;
  const repos = r.publicReposNotForks;
  const taken = r.pullsTaken;
  if (typeof merged !== 'number' || !inRange(merged, MAX_MERGED)) return null;
  if (typeof repos !== 'number' || !inRange(repos, MAX_REPOS)) return null;
  if (typeof taken !== 'string' || !isIsoDate(taken)) return null;
  // Math.max also turns a negative zero into zero.
  return {
    mergedElsewhere: Math.max(0, Math.round(merged)),
    publicRepos: Math.max(0, Math.round(repos)),
    taken,
  };
}
