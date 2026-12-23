import { recordDeletion } from "@/lib/cloud/sync";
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

const backend: GreenRoomApi = isWeb ? webApi : isMockMode ? mockApi : tauriApi;

export const api: GreenRoomApi = {
  ...backend,
  deleteSession: async (id) => {
    await backend.deleteSession(id);
    recordDeletion(id);
  },
};

export * from "./types";
