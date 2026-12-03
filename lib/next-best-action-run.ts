export const NEXT_BEST_ACTION_STATUS_POLL_INTERVAL_MS = 3_000;
export const NEXT_BEST_ACTION_STATUS_POLL_TIMEOUT_MS = 180_000;

const TERMINAL_WORKFLOW_STATUSES = new Set([
  "PARTIAL",
  "SUCCESS",
  "FAILED",
  "CANCELLED",
]);

export function isNextBestActionWorkflowTerminal(
  status?: string | null,
): boolean {
  return Boolean(status && TERMINAL_WORKFLOW_STATUSES.has(status));
}

/**
 * Poll the authenticated WF10 request-status endpoint while the run is active.
 * PARTIAL is terminal for WF10 approval flows: automated work is complete and
 * the recommendation is waiting for a human decision.
 */
export function getNextBestActionStatusPollingInterval(input: {
  queryStatus?: string;
  workflowStatus?: string | null;
  timedOut?: boolean;
}): number | false {
  if (
    input.queryStatus === "error" ||
    input.timedOut ||
    isNextBestActionWorkflowTerminal(input.workflowStatus)
  ) {
    return false;
  }

  return NEXT_BEST_ACTION_STATUS_POLL_INTERVAL_MS;
}
