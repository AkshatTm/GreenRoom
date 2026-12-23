import { describe, expect, it } from "vitest";
import type { SyncSession } from "@/api/types";
import { recordDeletion, sync, type Remote, type RemoteSession } from "@/lib/cloud/sync";

const session = (id: string, nextFocus: string | null = null) =>
  ({ id, nextFocus, reviews: [] }) as unknown as SyncSession;

function device(initial: SyncSession[] = []) {
  const items = new Map(initial.map((s) => [s.id, s]));
  const data = new Map<string, string>();
  return {
    items,
    store: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    },
    api: {
      syncExport: async () => [...items.values()],
      syncImport: async (s: SyncSession) => void items.set(s.id, s),
      deleteSession: async (id: string) => void items.delete(id),
    },
  };
}

function cloud() {
  const rows = new Map<string, RemoteSession>();
  const remote: Remote = {
    list: async () => [...rows.values()].map((r) => structuredClone(r)),
    put: async (s) => void rows.set(s.id, { id: s.id, data: structuredClone(s), deleted: false }),
    remove: async (id) => void rows.set(id, { id, data: null, deleted: true }),
  };
  return { rows, remote };
}

type Device = ReturnType<typeof device>;
const run = (d: Device, remote: Remote, owner = "me") => sync(d.api, remote, owner, d.store);

describe("sync", () => {
  it("copies sessions between two devices", async () => {
    const { remote } = cloud();
    const a = device([session("1", "pause more")]);
    const b = device();
    await run(a, remote);
    await run(b, remote);
    expect(b.items.get("1")?.nextFocus).toBe("pause more");
  });

  it("sends an edit made here and picks it up there", async () => {
    const { remote } = cloud();
    const a = device([session("1")]);
    const b = device();
    await run(a, remote);
    await run(b, remote);
    b.items.set("1", session("1", "slow down"));
    await run(b, remote);
    await run(a, remote);
    expect(a.items.get("1")?.nextFocus).toBe("slow down");
  });

  it("removes a deleted session everywhere and does not bring it back", async () => {
    const { remote, rows } = cloud();
    const a = device([session("1")]);
    const b = device();
    await run(a, remote);
    await run(b, remote);
    a.items.delete("1");
    recordDeletion("1", a.store);
    await run(a, remote);
    await run(b, remote);
    await run(a, remote);
    expect(rows.get("1")?.deleted).toBe(true);
    expect(a.items.size + b.items.size).toBe(0);
  });

  it("treats lost local data as something to download, never as deletion", async () => {
    const { remote, rows } = cloud();
    const a = device([session("1")]);
    await run(a, remote);
    a.items.clear();
    await run(a, remote);
    expect(rows.get("1")?.deleted).toBe(false);
    expect(a.items.size).toBe(1);
  });

  it("does not upload another account's sessions from a shared device", async () => {
    const mine = cloud();
    const theirs = cloud();
    const a = device([session("1")]);
    await run(a, mine.remote, "me");
    await run(a, theirs.remote, "someone else");
    expect(theirs.rows.size).toBe(0);
  });

  it("honours a delete made while a sync is running", async () => {
    const { remote, rows } = cloud();
    const a = device([session("1"), session("2")]);
    const slow: Remote = {
      ...remote,
      put: async (s) => {
        await remote.put(s);
        if (s.id === "1") {
          await a.api.deleteSession("2");
          recordDeletion("2", a.store);
        }
      },
    };
    await run(a, slow);
    await run(a, remote);
    expect(a.items.has("2")).toBe(false);
    expect(rows.get("2")?.deleted).toBe(true);
  });

  it("sends nothing when nothing changed, whatever the key order", async () => {
    const { remote, rows } = cloud();
    const a = device([session("1", "x")]);
    await run(a, remote);
    rows.set("1", { id: "1", deleted: false, data: { reviews: [], nextFocus: "x", id: "1" } as unknown as SyncSession });
    expect(await run(a, remote)).toEqual({ sent: 0, received: 0, removed: 0 });
  });
});
