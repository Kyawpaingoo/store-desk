import type { ReactNode } from "react";
import { formatCount, formatDateTime } from "@/components/format";
import { Progress } from "@/components/ui/progress";
import { useTimeZone } from "@/hooks/use-time-zone";
import type { SyncProgress } from "@/modules/sync/sync-progress";
import { ImportStatusBadge } from "./import-status-badge";
import { phaseText, RETRY_TEXT, rowsText } from "./import-text";

export function LastImport({ run }: { run: SyncProgress }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-medium">Last import</h3>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-1.5">
        <Detail label="Result">
          <ImportStatusBadge status={run.status} />
        </Detail>
        <Detail label="Started">
          <DateTime iso={run.startedAt} />
        </Detail>
        {run.finishedAt && (
          <Detail label="Finished">
            <DateTime iso={run.finishedAt} />
          </Detail>
        )}
        <Detail label="Started by">{run.startedBy ?? "Scheduled job"}</Detail>
        <Detail label="Rows read">{formatCount(run.rowsRead)}</Detail>
        <Detail label="Rows changed">{formatCount(run.rowsChanged)}</Detail>
      </dl>
      {run.status === "failed" && run.message && (
        <p className="text-destructive">{run.message}</p>
      )}
    </div>
  );
}

interface RunningImportProps {
  run: SyncProgress;
  isRetrying: boolean;
}

export function RunningImport({ run, isRetrying }: RunningImportProps) {
  const { rowsRead, rowCount, message } = run;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <ImportStatusBadge status={run.status} />
        <p className="text-muted-foreground">
          Started <DateTime iso={run.startedAt} /> by{" "}
          {run.startedBy ?? "a scheduled job"}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap justify-between gap-x-4">
          <p className="font-medium">{phaseText(run)}</p>
          {rowCount !== null && (
            <p className="text-muted-foreground tabular-nums">
              {formatCount(rowsRead)} of {rowsText(rowCount)}
            </p>
          )}
        </div>
        <Progress
          aria-label="Import progress"
          // Radix accepts only a maximum above 0.
          value={rowCount ? Math.min(rowsRead, rowCount) : null}
          max={rowCount || undefined}
          getValueLabel={(value, max) =>
            `${formatCount(value)} of ${rowsText(max)}`
          }
        />
      </div>
      {message && <p>{message}</p>}
      {isRetrying && <p>{RETRY_TEXT}</p>}
      <p className="text-muted-foreground">
        The import pauses when no manager has Settings open. It carries on when
        a manager opens this page again.
      </p>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </>
  );
}

function DateTime({ iso }: { iso: string }) {
  const timeZone = useTimeZone();

  return (
    <time dateTime={iso}>{timeZone && formatDateTime(iso, timeZone)}</time>
  );
}
