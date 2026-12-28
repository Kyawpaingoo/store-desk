/** For the reorder page. The figures in use always come from `lastSuccess`. */
export interface SalesStatus {
  /** Null while no sales were ever read. */
  lastSuccess: {
    /** ISO 8601 in UTC. */
    finishedAt: string;
    /** The first and last day of the 28, in the store's time zone, such as "2026-12-01". */
    firstDay: string;
    lastDay: string;
  } | null;
  /** The newest failure since the last success. Null when there is none. */
  lastFailure: {
    finishedAt: string;
    /** Text for the user. */
    message: string;
  } | null;
}
