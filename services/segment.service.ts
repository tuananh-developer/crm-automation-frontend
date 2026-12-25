import { apiClient, createIdempotencyKey } from "./api-client";
import type {
  CustomerSegmentAssignment,
  EvaluateBulkPayload,
  EvaluateBulkResult,
  EvaluateCustomerPayload,
  Segment,
  SegmentAssignmentType,
  SegmentCriteria,
  SegmentCustomerListResponse,
  SegmentEvaluationResult,
  SegmentListResponse,
  SegmentPayload,
  SegmentWorkflowSummaryResponse,
} from "@/types/segment";

/**
 * UC09 - Customer Segmentation API layer.
 *
 * Endpoints follow the NestJS conventions already used by the backend
 * (`@Controller('leads')`, `@Controller('follow-ups')`, global prefix `api/v1`).
 * Every path below was verified against the running backend; the query
 * parameters are restricted to what `QuerySegmentDto` whitelists because the
 * API runs with `forbidNonWhitelisted` (an unknown param returns HTTP 400).
 */

export interface SegmentListParams {
  page?: number;
  limit?: number;
  search?: string;
  isActive?: boolean;
}

export interface SegmentCustomerListParams {
  page?: number;
  limit?: number;
  search?: string;
}

function unwrapList<T>(response: { data?: unknown }): {
  data: T[];
  meta?: SegmentListResponse["meta"];
} {
  const body = response.data as
    | SegmentListResponse
    | T[]
    | undefined;

  if (Array.isArray(body)) {
    return { data: body as T[] };
  }

  return {
    data: (body?.data ?? []) as T[],
    meta: body?.meta,
  };
}

export async function getSegments(
  params: SegmentListParams = {},
): Promise<SegmentListResponse> {
  const response = await apiClient.get("/segments", { params });
  return unwrapList<Segment>(response);
}

export async function getSegment(id: string): Promise<Segment> {
  const response = await apiClient.get<Segment>(`/segments/${id}`);
  return response.data;
}

export async function createSegment(payload: SegmentPayload): Promise<Segment> {
  const response = await apiClient.post<Segment>("/segments", payload);
  return response.data;
}

export async function updateSegment(
  id: string,
  payload: Partial<SegmentPayload>,
): Promise<Segment> {
  const response = await apiClient.patch<Segment>(`/segments/${id}`, payload);
  return response.data;
}

export async function activateSegment(id: string): Promise<Segment> {
  const response = await apiClient.patch<Segment>(`/segments/${id}`, {
    isActive: true,
  });
  return response.data;
}

export async function deactivateSegment(id: string): Promise<Segment> {
  const response = await apiClient.patch<Segment>(`/segments/${id}`, {
    isActive: false,
  });
  return response.data;
}

export async function deleteSegment(id: string): Promise<void> {
  await apiClient.delete(`/segments/${id}`);
}

export async function getSegmentCustomers(
  segmentId: string,
  params: SegmentCustomerListParams = {},
): Promise<SegmentCustomerListResponse> {
  const response = await apiClient.get(`/segments/${segmentId}/customers`, {
    params,
  });
  return unwrapList<CustomerSegmentAssignment>(response);
}

export async function evaluateCustomer(
  segmentId: string,
  payload: EvaluateCustomerPayload,
): Promise<SegmentEvaluationResult> {
  const response = await apiClient.post<SegmentEvaluationResult>(
    `/segments/${segmentId}/evaluate`,
    payload,
  );
  return response.data;
}

/**
 * Direct backend RULE evaluation (`POST /segments/:id/evaluate-all`).
 * Note: This does NOT trigger the complete n8n WF07 workflow. Use `triggerSegmentWorkflow`
 * to run WF07 with persisted execution statistics and AI insights.
 */
export async function evaluateSegmentCustomers(
  segmentId: string,
  payload: EvaluateBulkPayload,
): Promise<EvaluateBulkResult> {
  const response = await apiClient.post<EvaluateBulkResult>(
    `/segments/${segmentId}/evaluate-all`,
    payload,
  );
  return response.data;
}

/**
 * Build a bounded Idempotency-Key (<= 120 chars) for POST /segments/:id/workflow-trigger.
 */
export function createSegmentWorkflowIdempotencyKey(): string {
  return createIdempotencyKey("wf07");
}

/**
 * WF07 - Initiate complete n8n Customer Segmentation workflow for an active segment.
 */
export async function triggerSegmentWorkflow(
  segmentId: string,
  idempotencyKey?: string,
): Promise<{ message: string; workflowRunId: string; status: string }> {
  const normalizedKey =
    idempotencyKey?.trim().slice(0, 120) ||
    createSegmentWorkflowIdempotencyKey();
  const response = await apiClient.post<{
    message: string;
    workflowRunId: string;
    status: string;
  }>(
    `/segments/${encodeURIComponent(segmentId)}/workflow-trigger`,
    {},
    {
      headers: {
        "Idempotency-Key": normalizedKey,
      },
    },
  );
  return response.data;
}

/**
 * WF07 - Fetch sanitized latest workflow run status and persisted summary.
 */
export async function getSegmentWorkflowSummary(
  segmentId: string,
  runId?: string,
): Promise<SegmentWorkflowSummaryResponse | null> {
  const response = await apiClient.get<SegmentWorkflowSummaryResponse | null>(
    `/segments/${encodeURIComponent(segmentId)}/workflow-summary`,
    { params: runId ? { runId } : undefined },
  );
  return response.data ?? null;
}

export type { Segment, SegmentAssignmentType, SegmentCriteria };