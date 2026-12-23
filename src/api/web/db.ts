export type StoreName = "sessions" | "recordings" | "kv";
type Stores = (name: StoreName) => IDBObjectStore;

export function appError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

let opening: Promise<IDBDatabase> | null = null;

export function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("greenroom", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("sessions", { keyPath: "id" });
      req.result.createObjectStore("recordings");
      req.result.createObjectStore("kv");
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  }).catch(() => {
    opening = null;
    throw appError(
      "storage",
      "This browser is blocking site storage. Leave private browsing or allow site data, then reload.",
    );
  });
  return opening;
}

function storageError(err: unknown): unknown {
  if ((err as DOMException | null)?.name !== "QuotaExceededError") return err;
  return appError(
    "storage_full",
    "Browser storage is full. Delete old sessions in History or free up disk space, then try again.",
  );
}

function abortIfActive(tx: IDBTransaction) {
  try {
    tx.abort();
  } catch (err) {
    if ((err as DOMException).name !== "InvalidStateError") throw err;
  }
}

export async function transaction<T>(
  names: StoreName[],
  mode: IDBTransactionMode,
  body: (store: Stores) => Promise<T>,
): Promise<T> {
  const tx = (await open()).transaction(names, mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  done.catch(() => {});
  try {
    const result = await body((name) => tx.objectStore(name));
    await done;
    return result;
  } catch (err) {
    abortIfActive(tx);
    throw storageError(err);
  }
}
