import { CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import type { JobInfo } from "@/api/types";
import { Button } from "@/components/ui/Button";

type JobNoticeProps = {
  job: JobInfo | null;
  onRetry: () => void;
};

function runningLabel(job: JobInfo): string {
  if (job.state === "queued") return "Waiting to transcribe";
  if (job.state === "computing") return "Computing metrics";
  if (job.etaSeconds !== null && job.etaSeconds > 0) {
    return `Transcribing, about ${Math.ceil(job.etaSeconds)} s left`;
  }
  if (job.progress !== null) {
    return `Transcribing ${Math.max(0, Math.min(99, Math.round(job.progress * 100)))}%`;
  }
  return "Transcribing";
}

export function JobNotice({ job, onRetry }: JobNoticeProps) {
  if (!job || job.state === "done") return null;

  if (job.state === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <CircleAlert aria-hidden="true" size={18} strokeWidth={1.8} className="text-tally" />
        <div className="min-w-0 flex-1 basis-[200px] break-words">
          <div className="text-[14px] font-medium text-tally">Transcription failed</div>
          {job.errorMessage && (
            <div className="text-[13px] text-text-muted">{job.errorMessage}</div>
          )}
        </div>
        <Button size="sm" className="max-md:h-10" onClick={onRetry}>
          <span className="inline-flex items-center gap-2">
            <RotateCw aria-hidden="true" size={16} strokeWidth={1.8} />
            Retry
          </span>
        </Button>
      </div>
    );
  }

  return (
    <div role="status" className="tabular-nums flex items-center gap-2 text-[13px] text-text-muted">
      <LoaderCircle aria-hidden="true" size={16} strokeWidth={1.8} className="spinner-ring" />
      {runningLabel(job)}
    </div>
  );
}
