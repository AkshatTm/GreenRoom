import type { GreenRoomApi, SyncSession } from "@/api/types";

export type RemoteSession = { id: string; data: SyncSession | null; deleted: boolean };

export type Remote = {
  list(): Promise<RemoteSession[]>;
  put(session: SyncSession): Promise<void>;
  remove(id: string): Promise<void>;
};

type Seen = Record<string, { owner: string; hash: string }>;
type Ledger = { seen: Seen; deleted: string[] };
type Store = Pick<Storage, "getItem" | "setItem">;

const KEY = "greenroom.sync";

function read(store: Store): Ledger {
  try {
    const parsed = JSON.parse(store.getItem(KEY) ?? "") as Partial<Ledger>;
    return { seen: parsed.seen ?? {}, deleted: parsed.deleted ?? [] };
  } catch {
    return { seen: {}, deleted: [] };
  }
}

const write = (store: Store, ledger: Ledger) => store.setItem(KEY, JSON.stringify(ledger));

export function recordDeletion(id: string, store: Store = localStorage) {
  const ledger = read(store);
  if (ledger.deleted.includes(id)) return;
  write(store, { ...ledger, deleted: [...ledger.deleted, id] });
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export async function sync(
  api: Pick<GreenRoomApi, "syncExport" | "syncImport" | "deleteSession">,
  remote: Remote,
  owner: string,
  store: Store = localStorage,
): Promise<{ sent: number; received: number; removed: number }> {
  const count = { sent: 0, received: 0, removed: 0 };
  const rows = new Map((await remote.list()).map((row) => [row.id, row]));
  const local = new Map((await api.syncExport()).map((s) => [s.id, s]));
  const ledger = read(store);
  const mine = (id: string) => !ledger.seen[id] || ledger.seen[id].owner === owner;
  const sent = new Set<string>();
  const deletedNow = (id: string) => read(store).deleted.includes(id);
  const save = () =>
    write(store, { seen: ledger.seen, deleted: read(store).deleted.filter((id) => !sent.has(id)) });
  const remember = (session: SyncSession) => {
    ledger.seen[session.id] = { owner, hash: canonical(session) };
  };

  for (const id of ledger.deleted) {
    if (!mine(id)) continue;
    await remote.remove(id);
    rows.set(id, { id, data: null, deleted: true });
    sent.add(id);
    delete ledger.seen[id];
    save();
  }

  for (const [id, row] of rows) {
    const here = local.get(id);
    if (row.deleted) {
      if (here && mine(id) && ledger.seen[id]) {
        await api.deleteSession(id);
        local.delete(id);
        delete ledger.seen[id];
        count.removed += 1;
      }
      continue;
    }
    if (!row.data || deletedNow(id)) continue;
    const unchangedHere = here && ledger.seen[id]?.hash === canonical(here);
    if (!here || (unchangedHere && canonical(row.data) !== canonical(here))) {
      await api.syncImport(row.data);
      remember(row.data);
      count.received += 1;
    } else if (canonical(row.data) === canonical(here)) {
      remember(here);
    }
  }

  for (const [id, session] of local) {
    const row = rows.get(id);
    if (!mine(id) || row?.deleted || deletedNow(id)) continue;
    if (row?.data && canonical(row.data) === canonical(session)) continue;
    if (row?.data && ledger.seen[id]?.hash !== undefined && ledger.seen[id].hash === canonical(session)) continue;
    await remote.put(session);
    remember(session);
    count.sent += 1;
  }

  save();
  return count;
}
