export const LOOP_DURATION_SEC = 30;
export const TICK_RATE_HZ = 20;
export const TICK_INTERVAL_MS = 1000 / TICK_RATE_HZ;
export const MAX_TICKS_PER_LOOP = LOOP_DURATION_SEC * TICK_RATE_HZ;

export type PlayerActionType = "none" | "use" | "whistle";

export interface RecordedTick {
  tick: number;
  x: number;
  y: number;
  hasGem: boolean;
  action: PlayerActionType;
}

export interface LoopRecording {
  loopNumber: number;
  colorHex: number;
  ticks: RecordedTick[];
}

export function getSoloMaxLoops(levelNumber: number): number {
  if (levelNumber === 6) return 5;
  return 5;
}
