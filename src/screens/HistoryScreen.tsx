import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { api, type SessionSummaryRow } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { Button, Dialog, EmptyState } from "@/components/ui";
import { topicCategoryOrder } from "@/lib/config";
import { cn, formatDurationMs, formatOneDecimal, formatStatusLabel } from "@/lib/format";

export function HistoryScreen() {
  const navigate = useNavigate();
  const { showToast, refreshStreak } = useAppContext();
  const [sessions, setSessions] = useState<SessionSummaryRow[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [pendingDelete, setPendingDelete] = useState<SessionSummaryRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const rows = await api.listSessions();
      setSessions(rows);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function run() {
      try {
        const rows = await api.listSessions();
        if (active) setSessions(rows);
      } finally {
        if (active) setLoading(false);
      }
    }
    void run();
    return () => {
      active = false;
    };
  }, []);

  const filteredSessions = useMemo(() => {
    if (categoryFilter === "all") return sessions;
    return sessions.filter((s) => s.topicCategory === categoryFilter);
  }, [sessions, categoryFilter]);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.deleteSession(pendingDelete.id);
      setPendingDelete(null);
      showToast("Session moved to Recycle Bin");
      await Promise.all([load(), refreshStreak()]);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4">
        <h1 className="m-0 text-[28px] font-semibold leading-tight text-text">History</h1>
        <Button variant="primary" onClick={() => navigate("/practice")}>
          Start practice
        </Button>
      </div>

      {sessions.length > 0 && (
        <div
          role="tablist"
          aria-label="Filter history by category"
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={categoryFilter === "all"}
            onClick={() => setCategoryFilter("all")}
            className={cn(
              "h-8 shrink-0 cursor-pointer rounded-pill border px-3 text-[12px] font-medium transition-colors duration-[var(--dur-fast)]",
              categoryFilter === "all"
                ? "border-cue bg-cue/16 text-text"
                : "border-border bg-surface-1 text-text-muted hover:bg-surface-2 hover:text-text",
            )}
          >
            All
          </button>
          {topicCategoryOrder.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={categoryFilter === cat}
              onClick={() => setCategoryFilter(cat)}
              className={cn(
                "h-8 shrink-0 cursor-pointer rounded-pill border px-3 text-[12px] font-medium transition-colors duration-[var(--dur-fast)]",
                categoryFilter === cat
                  ? "border-cue bg-cue/16 text-text"
                  : "border-border bg-surface-1 text-text-muted hover:bg-surface-2 hover:text-text",
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {!loading && sessions.length === 0 ? (
        <EmptyState
          message="No sessions yet."
          action={
            <Button variant="primary" onClick={() => navigate("/practice")}>
              Start practice
            </Button>
          }
        />
      ) : filteredSessions.length === 0 ? (
        <EmptyState
          message={`No sessions in ${categoryFilter} yet.`}
          action={
            <Button variant="secondary" onClick={() => setCategoryFilter("all")}>
              Show all categories
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-panel border border-border bg-surface-1">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border text-[11px] font-medium text-text-muted xl:text-[12px]">
                <th className="px-1.5 py-2.5 xl:px-2">#</th>
                <th className="px-1.5 py-2.5 xl:px-2">Date</th>
                <th className="whitespace-nowrap px-1.5 py-2.5 xl:px-2">ID</th>
                <th className="px-1.5 py-2.5 xl:px-2">Topic</th>
                <th className="px-1.5 py-2.5 xl:px-2">Category</th>
                <th className="px-1.5 py-2.5 xl:px-2">Length</th>
                <th className="whitespace-nowrap px-1.5 py-2.5 xl:px-2">um/uh</th>
                <th className="px-1.5 py-2.5 xl:px-2">WPM</th>
                <th className="whitespace-nowrap px-1.5 py-2.5 xl:px-2">Timekeeper</th>
                <th className="px-1.5 py-2.5 xl:px-2">Status</th>
                <th className="px-1.5 py-2.5 text-right xl:px-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-[12px] xl:text-[13px]">
              {filteredSessions.map((session) => (
                <tr
                  key={session.id}
                  onClick={() =>
                    navigate(
                      session.overallSelfScore !== null
                        ? `/summary/${session.id}`
                        : `/review/${session.id}`,
                    )
                  }
                  className="cursor-pointer transition-colors duration-[var(--dur-fast)] hover:bg-surface-2"
                >
                  <td className="tabular-nums px-1.5 py-2.5 text-text-muted xl:px-2">
                    {session.sessionNumber}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-1.5 py-2.5 text-text-muted xl:px-2">
                    {session.localDate}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-1.5 py-2.5 text-text-faint xl:px-2">
                    {session.topicId ?? "custom"}
                  </td>
                  <td
                    className="max-w-[104px] truncate px-1.5 py-2.5 text-text xl:max-w-[200px] xl:px-2"
                    title={session.topic}
                  >
                    {session.topic}
                  </td>
                  <td
                    className="max-w-[78px] truncate px-1.5 py-2.5 text-text-muted xl:max-w-[126px] xl:px-2"
                    title={session.topicCategory}
                  >
                    {session.topicCategory}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-1.5 py-2.5 text-text-muted xl:px-2">
                    {formatDurationMs(session.recordingDurationMs)}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-1.5 py-2.5 text-text xl:px-2">
                    {formatOneDecimal(session.umUhPerMin)}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-1.5 py-2.5 text-text xl:px-2">
                    {formatOneDecimal(session.wpmOverall)}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-1.5 py-2.5 text-text xl:px-2">
                    {session.schemeVersion === 0
                      ? "n/a"
                      : session.timekeeperTotal !== null
                        ? `${session.timekeeperTotal}/5`
                        : "n/a"}
                  </td>
                  <td className="whitespace-nowrap px-1.5 py-2.5 text-text-muted xl:px-2">
                    <div>{formatStatusLabel(session.status)}</div>
                    {session.schemeVersion === 0 && (
                      <div className="text-[11px] text-text-faint">Legacy</div>
                    )}
                  </td>
                  <td
                    className="whitespace-nowrap px-1.5 py-2.5 text-right xl:px-2"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-0.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-1.5 text-[11px] xl:text-[12px]"
                        onClick={() => {
                          void api.openSessionFolder(session.id);
                        }}
                      >
                        Folder
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-1.5 text-[11px] xl:text-[12px]"
                        onClick={() => setPendingDelete(session)}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={pendingDelete !== null}
        title="Delete session"
        onClose={() => setPendingDelete(null)}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleting}
              onClick={() => void confirmDelete()}
            >
              Move to Recycle Bin
            </Button>
          </>
        }
      >
        {pendingDelete && (
          <p className="m-0">
            Session #{pendingDelete.sessionNumber} ({pendingDelete.topic}) and its recording will
            be moved to the Windows Recycle Bin.
          </p>
        )}
      </Dialog>
    </div>
  );
}
