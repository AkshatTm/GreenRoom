import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FolderOpen, Trash2, TriangleAlert } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { api, isWeb, type SessionSummaryRow } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { Button, Dialog, EmptyState, FilterChip } from "@/components/ui";
import { topicCategoryOrder } from "@/lib/config";
import {
  cn,
  formatDurationMs,
  formatOneDecimal,
  formatStatusLabel,
  errorMessage,
} from "@/lib/format";

const columns = isWeb
  ? "@3xl:grid-cols-[2rem_minmax(0,1fr)_3.5rem_7rem_4.5rem] @3xl:gap-x-3"
  : "@3xl:grid-cols-[2rem_minmax(0,1fr)_3.5rem_3rem_3rem_4.5rem_7rem_4.5rem] @3xl:gap-x-3";

function deleteWarning(sessions: SessionSummaryRow[]): string {
  const [first] = sessions;
  if (sessions.length === 1) {
    return isWeb
      ? "This permanently deletes the recording and review from this browser."
      : `Session #${first.sessionNumber} (${first.topic}) and its recording will be moved to the Windows Recycle Bin.`;
  }
  return isWeb
    ? `This permanently deletes ${sessions.length} recordings and their reviews from this browser.`
    : `${sessions.length} sessions and their recordings will be moved to the Windows Recycle Bin.`;
}

export function HistoryScreen() {
  const navigate = useNavigate();
  const { showToast, refreshStreak } = useAppContext();
  const [sessions, setSessions] = useState<SessionSummaryRow[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    SessionSummaryRow[] | null
  >(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [failures, setFailures] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    try {
      setSessions(await api.listSessions());
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const filteredSessions = useMemo(() => {
    if (categoryFilter === "all") return sessions;
    return sessions.filter((s) => s.topicCategory === categoryFilter);
  }, [sessions, categoryFilter]);

  const selectedSessions = filteredSessions.filter((s) => selected.has(s.id));
  const allSelected =
    filteredSessions.length > 0 &&
    selectedSessions.length === filteredSessions.length;

  const changeFilter = (category: string) => {
    setCategoryFilter(category);
    setSelected(new Set());
  };

  const toggleSelected = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setFailures([]);
    const failed: SessionSummaryRow[] = [];
    const reasons: string[] = [];
    for (const session of pendingDelete) {
      try {
        await api.deleteSession(session.id);
      } catch (error) {
        failed.push(session);
        reasons.push(
          `#${session.sessionNumber} ${session.topic}: ${errorMessage(error, "Unknown error")}`,
        );
      }
    }
    await load();
    setSelected(new Set(failed.map((s) => s.id)));
    setFailures(reasons);
    setPendingDelete(null);
    setDeleting(false);
    window.setTimeout(() => headingRef.current?.focus(), 0);
    const count = pendingDelete.length - failed.length;
    if (count > 0) {
      const noun = count === 1 ? "Session" : `${count} sessions`;
      showToast(isWeb ? `${noun} deleted` : `${noun} moved to Recycle Bin`);
    }
    await refreshStreak();
  };

  const closeDialog = () => {
    if (!deleting) setPendingDelete(null);
  };

  const openFolder = async (id: string) => {
    try {
      await api.openSessionFolder(id);
    } catch (error) {
      showToast(errorMessage(error, "Could not open the session folder"));
    }
  };

  const filterOptions = ["all", ...topicCategoryOrder];

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center justify-between gap-4">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="m-0 text-[28px] leading-tight font-semibold text-text"
        >
          History
        </h1>
        <Button variant="primary" onClick={() => navigate("/practice")}>
          Start practice
        </Button>
      </div>

      {failures.length > 0 && (
        <div
          role="alert"
          className="flex items-start gap-2.5 text-[13px] text-text"
        >
          <TriangleAlert
            aria-hidden="true"
            size={17}
            strokeWidth={1.8}
            className="mt-0.5 shrink-0 text-tally"
          />
          <div className="min-w-0 flex-1 break-words">
            <p className="m-0">
              {failures.length === 1
                ? "1 session could not be deleted."
                : `${failures.length} sessions could not be deleted.`}
            </p>
            <ul className="m-0 mt-1 list-none p-0 text-text-muted">
              {failures.map((failure) => (
                <li key={failure}>{failure}</li>
              ))}
            </ul>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setFailures([])}>
            Dismiss
          </Button>
        </div>
      )}

      {loading ? (
        <p className="m-0 text-text-muted" role="status">
          Loading sessions…
        </p>
      ) : loadFailed ? (
        <EmptyState
          message="Your sessions could not be loaded."
          action={
            <Button variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
          }
        />
      ) : sessions.length === 0 ? (
        <EmptyState
          message="No sessions yet."
          action={
            <Button variant="primary" onClick={() => navigate("/practice")}>
              Start practice
            </Button>
          }
        />
      ) : (
        <div className="@container flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 md:hidden">
            <span className="text-[13px] text-text-muted">Category</span>
            <select
              value={categoryFilter}
              onChange={(event) => changeFilter(event.target.value)}
              className="h-10 w-full rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text"
            >
              {filterOptions.map((option) => (
                <option key={option} value={option}>
                  {option === "all" ? "All categories" : option}
                </option>
              ))}
            </select>
          </label>
          <div
            role="group"
            aria-label="Filter history by category"
            className="hidden flex-wrap items-center gap-1.5 md:flex"
          >
            {filterOptions.map((option) => (
              <FilterChip
                key={option}
                selected={categoryFilter === option}
                onClick={() => changeFilter(option)}
              >
                {option === "all" ? "All" : option}
              </FilterChip>
            ))}
          </div>

          {filteredSessions.length === 0 ? (
            <EmptyState
              message={`No sessions in ${categoryFilter} yet.`}
              action={
                <Button variant="secondary" onClick={() => changeFilter("all")}>
                  Show all categories
                </Button>
              }
            />
          ) : (
            <div>
              <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 pb-2">
                <label className="flex min-h-10 cursor-pointer items-center gap-1 text-[13px] text-text">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      ref={(input) => {
                        if (input) {
                          input.indeterminate =
                            selectedSessions.length > 0 && !allSelected;
                        }
                      }}
                      onChange={() =>
                        setSelected(
                          new Set(
                            allSelected
                              ? []
                              : filteredSessions.map((s) => s.id),
                          ),
                        )
                      }
                      className="h-4 w-4 cursor-pointer accent-cue"
                    />
                  </span>
                  Select all
                </label>
                {selectedSessions.length > 0 && (
                  <Button
                    variant="danger"
                    onClick={() => setPendingDelete(selectedSessions)}
                  >
                    Delete{" "}
                    {selectedSessions.length === 1
                      ? "1 session"
                      : `${selectedSessions.length} sessions`}
                  </Button>
                )}
              </div>
              <div
                aria-hidden="true"
                className={cn(
                  "hidden border-b border-border pr-2 pb-2 pl-12 text-[12px] text-text-muted @3xl:grid",
                  columns,
                )}
              >
                <span>#</span>
                <span>Topic</span>
                <span className="text-right">Length</span>
                {!isWeb && (
                  <>
                    <span className="text-right">um/uh</span>
                    <span className="text-right">WPM</span>
                    <span className="text-right">Timekeeper</span>
                  </>
                )}
                <span>Status</span>
                <span className="text-right">Actions</span>
              </div>
              <ul
                aria-label="Sessions"
                className="m-0 list-none divide-y divide-border p-0"
              >
                {filteredSessions.map((session) => {
                  const timekeeper =
                    session.schemeVersion !== 0 &&
                    session.timekeeperTotal !== null
                      ? `${session.timekeeperTotal}/5`
                      : "n/a";
                  const metrics = [
                    ["Length", formatDurationMs(session.recordingDurationMs)],
                    ...(isWeb
                      ? []
                      : [
                          ["um/uh", formatOneDecimal(session.umUhPerMin)],
                          ["WPM", formatOneDecimal(session.wpmOverall)],
                          ["Timekeeper", timekeeper],
                        ]),
                  ];
                  return (
                    <li
                      key={session.id}
                      className="relative flex items-start gap-2 transition-colors duration-[var(--dur-fast)] hover:bg-surface-1 @3xl:items-center"
                    >
                      <label className="relative z-10 mt-1 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center @3xl:mt-0">
                        <input
                          type="checkbox"
                          checked={selected.has(session.id)}
                          onChange={() => toggleSelected(session.id)}
                          aria-label={`Select session ${session.sessionNumber}`}
                          className="h-4 w-4 cursor-pointer accent-cue"
                        />
                      </label>
                      <div
                        className={cn(
                          "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 pr-2",
                          columns,
                        )}
                      >
                        <span className="tabular-nums hidden text-[13px] text-text-muted @3xl:block">
                          {session.sessionNumber}
                        </span>
                        <div className="col-span-2 min-w-0 @3xl:col-span-1">
                          <Link
                            to={
                              session.overallSelfScore !== null
                                ? `/summary/${session.id}`
                                : `/review/${session.id}`
                            }
                            title={session.topic}
                            className="block rounded-[4px] text-[14px] font-medium text-text no-underline after:absolute after:inset-0 @3xl:truncate"
                          >
                            {session.topic}
                          </Link>
                          <div className="tabular-nums flex flex-wrap gap-x-3 text-[12px] text-text-muted">
                            <span className="@3xl:hidden">
                              #{session.sessionNumber}
                            </span>
                            <span>{session.localDate}</span>
                            <span>{session.topicCategory}</span>
                            <span className="text-text-faint">
                              {session.topicId ?? "custom"}
                            </span>
                            {session.schemeVersion === 0 && <span>Legacy</span>}
                          </div>
                        </div>
                        <dl className="tabular-nums col-span-2 m-0 grid grid-cols-4 gap-2 text-[13px] @3xl:contents">
                          {metrics.map(([label, value]) => (
                            <div key={label} className="@3xl:text-right">
                              <dt className="text-[12px] text-text-muted @3xl:sr-only">
                                {label}
                              </dt>
                              <dd className="m-0 text-text">{value}</dd>
                            </div>
                          ))}
                        </dl>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 text-[13px]",
                            session.status === "error"
                              ? "text-tally"
                              : "text-text-muted",
                          )}
                        >
                          {session.status === "error" && (
                            <TriangleAlert
                              aria-hidden="true"
                              size={16}
                              strokeWidth={1.8}
                            />
                          )}
                          {formatStatusLabel(session.status)}
                        </span>
                        <div className="relative z-10 flex justify-end gap-1">
                          {!isWeb && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="!h-10 !w-10 !px-0 md:!h-8 md:!w-8"
                              aria-label={`Open folder for session ${session.sessionNumber}`}
                              title="Open folder"
                              onClick={() => void openFolder(session.id)}
                            >
                              <FolderOpen
                                aria-hidden="true"
                                size={17}
                                strokeWidth={1.8}
                              />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="!h-10 !w-10 !px-0 hover:!text-tally md:!h-8 md:!w-8"
                            aria-label={`Delete session ${session.sessionNumber}`}
                            title="Delete"
                            onClick={() => setPendingDelete([session])}
                          >
                            <Trash2
                              aria-hidden="true"
                              size={17}
                              strokeWidth={1.8}
                            />
                          </Button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      <Dialog
        open={pendingDelete !== null}
        title={
          pendingDelete && pendingDelete.length > 1
            ? `Delete ${pendingDelete.length} sessions`
            : "Delete session"
        }
        onClose={closeDialog}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={deleting}
              onClick={closeDialog}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleting}
              onClick={() => void confirmDelete()}
            >
              {isWeb ? "Delete permanently" : "Move to Recycle Bin"}
            </Button>
          </>
        }
      >
        {pendingDelete && <p className="m-0">{deleteWarning(pendingDelete)}</p>}
      </Dialog>
    </div>
  );
}
