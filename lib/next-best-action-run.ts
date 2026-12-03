export const NEXT_BEST_ACTION_REVIEW_POLL_INTERVAL_MS = 3_000;
export const NEXT_BEST_ACTION_REVIEW_POLL_TIMEOUT_MS = 90_000;

type ReviewTaskWithWorkflowOutput =
  | {
      workflowRun?: {
        outputPayload?: Record<string, unknown> | null;
      } | null;
    }
  | null
  | undefined;

/**
 * Resolves the recommendation ID that WF10 stores in the WorkflowRun output
 * returned as part of an authorized Lead ReviewTask.
 */
export function getNextBestActionRecommendationId(
  reviewTask: ReviewTaskWithWorkflowOutput,
): string | null {
  const value = reviewTask?.workflowRun?.outputPayload?.recommendationId;

  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

/** Polls the review-task read model until WF10 publishes an ID or the wait expires. */
export function getNextBestActionReviewPollingInterval(input: {
  queryStatus?: string;
  recommendationId?: string | null;
  requestedAt: number;
  nowMs?: number;
}): number | false {
  if (input.queryStatus === "error" || input.recommendationId) {
    return false;
  }

  const nowMs = input.nowMs ?? Date.now();
  const elapsedMs = nowMs - input.requestedAt;

  if (!Number.isFinite(input.requestedAt) || elapsedMs >= NEXT_BEST_ACTION_REVIEW_POLL_TIMEOUT_MS) {
    return false;
  }

  return NEXT_BEST_ACTION_REVIEW_POLL_INTERVAL_MS;
}
