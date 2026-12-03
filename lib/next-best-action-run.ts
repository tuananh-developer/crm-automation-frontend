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
 * PARTIAL is terminal for WF10 approval flows: the workflow has finished its
 * automated work and is waiting for a human decision.
 */
export function getNextBestActionStatusPollingInterval(input: {
  queryStatus?: string;
  workflowStatus?: string | null;
  requestedAt: number;
  nowMs?: number;
}): number | false {
  if (
    input.queryStatus === "error" ||
    isNextBestActionWorkflowTerminal(input.workflowStatus)
  ) {
    return false;
  }

  const nowMs = input.nowMs ?? Date.now();
  const elapsedMs = nowMs - input.requestedAt;

  if (
    !Number.isFinite(input.requestedAt) ||
    elapsedMs >= NEXT_BEST_ACTION_STATUS_POLL_TIMEOUT_MS
  ) {
    return false;
  }

  return NEXT_BEST_ACTION_STATUS_POLL_INTERVAL_MS;
}
