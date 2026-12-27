import { XIcon } from "lucide-react";
import { formatCount } from "@/components/format";
import { Button } from "@/components/ui/button";
import { shorten, type RefusedValue } from "./stock-paste";

const MAX_LISTED = 100;

export interface Notice {
  text: string;
  refused?: RefusedValue[];
}

interface GridNoticeProps {
  notice: Notice | null;
  onDismiss: () => void;
}

/** The outer element is always in the page, because screen readers miss a live region that is new. */
export function GridNotice({ notice, onDismiss }: GridNoticeProps) {
  const refused = notice?.refused ?? [];

  return (
    <div aria-live="polite" className="empty:-mt-3">
      {notice && (
        <div className="flex max-w-3xl items-start gap-3 rounded-lg border bg-muted/50 py-1.5 pr-1.5 pl-3 text-sm">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-1">
            <p className="tabular-nums">{notice.text}</p>
            {refused.length > 0 && (
              <ul
                aria-label="Values that were not accepted"
                tabIndex={0}
                className="max-h-32 overflow-y-auto text-muted-foreground"
              >
                {refused
                  .slice(0, MAX_LISTED)
                  .map(({ value, row, reason }, index) => (
                    <li key={`${index}-${row}`}>
                      {row}: {shorten(value)}. {reason}
                    </li>
                  ))}
                {refused.length > MAX_LISTED && (
                  <li>And {formatCount(refused.length - MAX_LISTED)} more.</li>
                )}
              </ul>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Close message"
            onClick={onDismiss}
          >
            <XIcon aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
