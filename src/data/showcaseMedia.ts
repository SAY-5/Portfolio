// Captures of the showcase projects' demos, taken from the running demo on
// each project's page: a still, and a short loop of the demo running.
// Regenerate with scripts/capture-showcase.mjs.
export type ShowcaseMedia = {
  poster: string;
  width: number;
  height: number;
  live?: string;
  liveWidth?: number;
  liveHeight?: number;
};

export const showcaseMedia: Record<string, ShowcaseMedia> = {
  scanguard: {
    poster: '/images/showcase/scanguard.webp',
    width: 1600,
    height: 1098,
    live: '/images/showcase/scanguard-live.webp',
    liveWidth: 1264,
    liveHeight: 801,
  },
  dispatchgrid: {
    poster: '/images/showcase/dispatchgrid.webp',
    width: 1600,
    height: 1407,
    live: '/images/showcase/dispatchgrid-live.webp',
    liveWidth: 1264,
    liveHeight: 801,
  },
  ledgermesh: {
    poster: '/images/showcase/ledgermesh.webp',
    width: 1600,
    height: 1407,
    live: '/images/showcase/ledgermesh-live.webp',
    liveWidth: 1264,
    liveHeight: 801,
  },
  failsafe: {
    poster: '/images/showcase/failsafe.webp',
    width: 1600,
    height: 1407,
    live: '/images/showcase/failsafe-live.webp',
    liveWidth: 1264,
    liveHeight: 801,
  },
  snapvault: {
    poster: '/images/showcase/snapvault.webp',
    width: 1600,
    height: 1208,
    live: '/images/showcase/snapvault-live.webp',
    liveWidth: 1264,
    liveHeight: 801,
  },
  modelgate: {
    poster: '/images/showcase/modelgate.webp',
    width: 1600,
    height: 1407,
    live: '/images/showcase/modelgate-live.webp',
    liveWidth: 1264,
    liveHeight: 801,
  },
  agentdesk: {
    poster: '/images/showcase/agentdesk.webp',
    width: 1600,
    height: 1205,
    live: '/images/showcase/agentdesk-live.webp',
    liveWidth: 1264,
    liveHeight: 801,
  },
  codelens: {
    poster: '/images/showcase/codelens.webp',
    width: 1600,
    height: 1397,
    live: '/images/showcase/codelens-live.webp',
    liveWidth: 1264,
    liveHeight: 801,
  },
};
