import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api, type SessionSummaryRow } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { Button, Dialog, EmptyState } from "@/components/ui";
import { formatDurationMs, formatOneDecimal, formatStatusLabel } from "@/lib/format";

export function HistoryScreen() {
  const navigate = useNavigate();
  const { showToast, refreshStreak } = useAppContext();
  const [sessions, setSessions] = useState<SessionSummaryRow[]>([]);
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
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="m-0 text-[28px] font-semibold leading-tight text-text">History</h1>
        <Button variant="primary" onClick={() => navigate("/practice")}>
          Start practice
        </Button>
      </div>

      {!loading && sessions.length === 0 ? (
        <EmptyState
          message="No sessions yet."
          action={
            <Button variant="primary" onClick={() => navigate("/practice")}>
              Start practice
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-panel border border-border bg-surface-1">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border text-[12px] font-medium text-text-muted">
                <th className="px-2.5 py-3">#</th>
                <th className="px-2.5 py-3">Date</th>
                <th className="px-2.5 py-3">Topic</th>
                <th className="px-2.5 py-3">Length</th>
                <th className="whitespace-nowrap px-2.5 py-3">um/uh</th>
                <th className="px-2.5 py-3">WPM</th>
                <th className="whitespace-nowrap px-2.5 py-3">Score</th>
                <th className="px-2.5 py-3">Status</th>
                <th className="px-2.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-[13px]">
              {sessions.map((session) => (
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
                  <td className="tabular-nums px-2.5 py-3 text-text-muted">
                    {session.sessionNumber}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-2.5 py-3 text-text-muted">
                    {session.localDate}
                  </td>
                  <td
                    className="max-w-[136px] truncate px-2.5 py-3 text-text xl:max-w-[260px]"
                    title={session.topic}
                  >
                    {session.topic}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-2.5 py-3 text-text-muted">
                    {formatDurationMs(session.recordingDurationMs)}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-2.5 py-3 text-text">
                    {formatOneDecimal(session.umUhPerMin)}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-2.5 py-3 text-text">
                    {formatOneDecimal(session.wpmOverall)}
                  </td>
                  <td className="tabular-nums whitespace-nowrap px-2.5 py-3 text-text">
                    {session.overallSelfScore !== null ? `${session.overallSelfScore}/100` : "n/a"}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-3 text-text-muted">
                    {formatStatusLabel(session.status)}
                  </td>
                  <td
                    className="whitespace-nowrap px-2.5 py-3 text-right"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-0.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="px-2 text-[12px]"
                        onClick={() => {
                          void api.openSessionFolder(session.id);
                        }}
                      >
                        Folder
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="px-2 text-[12px]"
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
            Session #{pendingDelete.sessionNumber} ({pendingDelete.topic}) and its recording will be
            moved to the Windows Recycle Bin.
          </p>
        )}
      </Dialog>
    </div>
  );
}
