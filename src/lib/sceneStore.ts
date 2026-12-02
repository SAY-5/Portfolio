import type { Stop } from './scrollTimeline';

// Shared between the page sections and the WebGL scene. It is plain mutable
// state on purpose: the scene reads it once per frame, and none of it should
// re-render React.
export type SceneStore = {
  // One entry per formation, in formation order: where its section sits.
  stops: Stop[];
  // Project the showcase is currently on, raised and lit in the scene.
  activeName: string | null;
  // Category row hovered in the catalog, or -1.
  hoverRow: number;
  // The pinned catalog stage and the labels the scene pins to its rows.
  rowStage: HTMLElement | null;
  rowLabels: Array<HTMLElement | null>;
  rowCounts: Array<HTMLElement | null>;
  // True once the page has revealed itself; the blocks rise from the floor then.
  entered: boolean;
  // Draw the blocks as wireframes, with only the lit caps solid.
  wire: boolean;
};

export const sceneStore: SceneStore = {
  stops: [],
  activeName: null,
  hoverRow: -1,
  rowStage: null,
  rowLabels: [],
  rowCounts: [],
  entered: false,
  wire: false,
};

export function setHoverRow(row: number): void {
  sceneStore.hoverRow = row;
}

export function setEntered(entered: boolean): void {
  sceneStore.entered = entered;
}

export function setWire(wire: boolean): void {
  sceneStore.wire = wire;
}
