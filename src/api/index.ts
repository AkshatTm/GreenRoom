import { mockApi } from "./mock";
import { tauriApi } from "./tauri";
import type { GreenRoomApi } from "./types";
import { webApi } from "./web";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const isWeb: boolean = import.meta.env.VITE_API === "web";

export const isMockMode: boolean =
  !isWeb && (import.meta.env.VITE_API === "mock" || !isTauriRuntime());

export const api: GreenRoomApi = isWeb ? webApi : isMockMode ? mockApi : tauriApi;

export * from "./types";
