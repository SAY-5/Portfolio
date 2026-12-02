// Captures of the showcase projects' demos, taken from the running demo on
// each project's page. Regenerate with scripts/capture-showcase.mjs.
export type ShowcaseMedia = { poster: string; width: number; height: number };

export const showcaseMedia: Record<string, ShowcaseMedia> = {
  scanguard: { poster: '/images/showcase/scanguard.webp', width: 1600, height: 1276 },
  dispatchgrid: { poster: '/images/showcase/dispatchgrid.webp', width: 1600, height: 1389 },
  ledgermesh: { poster: '/images/showcase/ledgermesh.webp', width: 1600, height: 1389 },
  failsafe: { poster: '/images/showcase/failsafe.webp', width: 1600, height: 1389 },
  snapvault: { poster: '/images/showcase/snapvault.webp', width: 1600, height: 1251 },
  modelgate: { poster: '/images/showcase/modelgate.webp', width: 1600, height: 1389 },
  agentdesk: { poster: '/images/showcase/agentdesk.webp', width: 1600, height: 1190 },
  codelens: { poster: '/images/showcase/codelens.webp', width: 1600, height: 1389 },
};
