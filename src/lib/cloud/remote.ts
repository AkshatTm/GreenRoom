import { supabase } from "./client";
import type { Remote, RemoteSession } from "./sync";

export function supabaseRemote(userId: string): Remote {
  const table = () => supabase.from("sessions");
  const check = (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  };
  return {
    async list() {
      const rows: RemoteSession[] = [];
      for (let from = 0; ; from += 500) {
        const { data, error } = await table()
          .select("id,data,deleted")
          .order("id")
          .range(from, from + 499);
        check(error);
        rows.push(...((data ?? []) as RemoteSession[]));
        if ((data ?? []).length < 500) return rows;
      }
    },
    async put(session) {
      check((await table().upsert({ user_id: userId, id: session.id, data: session, deleted: false })).error);
    },
    async remove(id) {
      check((await table().upsert({ user_id: userId, id, data: null, deleted: true })).error);
    },
  };
}
