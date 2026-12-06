import { passOrder, type PassId } from "./config";

export type ReviewStep = PassId | "focus" | "done";

export type PlayerMode = {
  videoHidden: boolean;
  videoMuted: boolean;
};

export function nextStep(completedPasses: PassId[], focusCompleted: boolean): ReviewStep {
  for (const pass of passOrder) {
    if (!completedPasses.includes(pass)) return pass;
  }
  return focusCompleted ? "done" : "focus";
}

export function isPassUnlocked(pass: PassId, completedPasses: PassId[]): boolean {
  const index = passOrder.indexOf(pass);
  return passOrder.slice(0, index).every((earlier) => completedPasses.includes(earlier));
}

export function playerModeFor(pass: PassId): PlayerMode {
  if (pass === "audio") return { videoHidden: true, videoMuted: false };
  if (pass === "video") return { videoHidden: false, videoMuted: true };
  return { videoHidden: false, videoMuted: false };
}

export function stepOrder(): ReviewStep[] {
  return [...passOrder, "focus"];
}
