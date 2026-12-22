/// <reference types="vite/client" />
interface ThreeGameDiagnostics {
  frame: number; elapsed: number; score: number; targetScore: number; complete: boolean;
  phase: string; duelIndex: number;
  player: { hp: number; mana: number; hand: (string | null)[] };
  rival: { hp: number };
  counters: number; perfects: number;
  suggestion: number | null;
  handPoints: { x: number; y: number }[];
  renderer: { calls: number; triangles: number; geometries: number; textures: number };
  canvas: { clientWidth: number; clientHeight: number; width: number; height: number; dpr: number };
}
interface ThreeGameTestHooks {
  seed(value: number): void | Promise<void>;
  setState(name: string): { state: string } | Promise<{ state: string }>;
  setPausedForScreenshot(paused: boolean): void | Promise<void>;
  setReducedMotion(enabled: boolean): void | Promise<void>;
  hideDebugUi(hidden: boolean): void | Promise<void>;
}
interface Window { __THREE_GAME_DIAGNOSTICS__?: ThreeGameDiagnostics; __THREE_GAME_TEST_HOOKS__?: ThreeGameTestHooks }
