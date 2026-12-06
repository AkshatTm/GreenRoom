import { mockApi } from "./mock";
import { tauriApi } from "./tauri";
import type { SpeakMirrorApi } from "./types";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const isMockMode: boolean =
  import.meta.env.VITE_API === "mock" || !isTauriRuntime();

export const api: SpeakMirrorApi = isMockMode ? mockApi : tauriApi;

export * from "./types";
