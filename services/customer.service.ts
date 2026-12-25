import { apiClient, createIdempotencyKey } from "./api-client";
import type {
  AccountHealthSnapshot,
  ChurnWorkflowStatusResponse,
  Customer,
  CustomerChurnAssessment,
  CustomerDetail,
  CustomerListResponse,
} from "@/types/customer";
import type { Customer360Response } from "@/types/customer-360";

/**
 * UC09 & Topic 12 - Customer & Customer 360 API layer.
 */
export interface CustomerListParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  isStrategic?: boolean;
}

function unwrapList(response: { data?: unknown }): CustomerListResponse {
  const body = response.data as
    | CustomerListResponse
    | Customer[]
    | null;

  if (Array.isArray(body)) {
    return { data: body };
  }

  return { data: body?.data ?? [], meta: body?.meta };
}

export async function getCustomers(
  params: CustomerListParams = {},
): Promise<CustomerListResponse> {
  const response = await apiClient.get("/customers", { params });
  return unwrapList(response);
}

export async function getCustomer(id: string): Promise<CustomerDetail> {
  const response = await apiClient.get<CustomerDetail>(
    `/customers/${encodeURIComponent(id)}`,
  );
  return response.data;
}

/**
 * T12-WF05: Fetch full aggregated Customer 360 profile and AI summary.
 */
export async function getCustomer360(id: string): Promise<Customer360Response> {
  const response = await apiClient.get<Customer360Response>(
    `/customers/${encodeURIComponent(id)}/360`,
  );
  return response.data;
}

/**
 * Build a bounded Idempotency-Key (<= 120 chars) for POST /customers/:id/360/trigger.
 */
export function createCustomer360IdempotencyKey(): string {
  return createIdempotencyKey("wf05");
}

/**
 * T12-WF05: Initiate AI Customer 360 synthesis workflow (returns 202 Accepted).
 */
export async function triggerCustomer360(
  id: string,
  idempotencyKey?: string,
): Promise<{ message: string; workflowRunId: string }> {
  const normalizedKey =
    idempotencyKey?.trim().slice(0, 120) || createCustomer360IdempotencyKey();
  const response = await apiClient.post<{ message: string; workflowRunId: string }>(
    `/customers/${encodeURIComponent(id)}/360/trigger`,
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
 * WF06 - Customer churn assessment history.
 * Backend: GET /api/v1/customers/:customerId/churn-assessments
 */
export async function getCustomerChurnAssessments(
  customerId: string,
): Promise<CustomerChurnAssessment[]> {
  const response = await apiClient.get<
    CustomerChurnAssessment[] | { data?: CustomerChurnAssessment[] }
  >(`/customers/${encodeURIComponent(customerId)}/churn-assessments`);
  const body = response.data;
  if (Array.isArray(body)) {
    return body;
  }
  return Array.isArray(body?.data) ? body.data : [];
}

/**
 * Build a bounded Idempotency-Key (<= 120 chars) for POST /customers/:customerId/churn-assessments/trigger.
 */
export function createChurnMonitoringIdempotencyKey(): string {
  return createIdempotencyKey("wf06");
}

/**
 * WF06 - Initiate churn monitoring workflow for an authorized customer (returns 202 Accepted).
 */
export async function triggerChurnMonitoring(
  customerId: string,
  idempotencyKey?: string,
): Promise<{ message: string; workflowRunId: string; status: string }> {
  const normalizedKey =
    idempotencyKey?.trim().slice(0, 120) ||
    createChurnMonitoringIdempotencyKey();
  const response = await apiClient.post<{
    message: string;
    workflowRunId: string;
    status: string;
  }>(
    `/customers/${encodeURIComponent(customerId)}/churn-assessments/trigger`,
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
 * WF06 - Fetch sanitized latest workflow run status for a customer.
 */
export async function getChurnWorkflowStatus(
  customerId: string,
  runId?: string,
): Promise<ChurnWorkflowStatusResponse | null> {
  const response = await apiClient.get<ChurnWorkflowStatusResponse | null>(
    `/customers/${encodeURIComponent(customerId)}/churn-assessments/workflow-status`,
    { params: runId ? { runId } : undefined },
  );
  return response.data ?? null;
}

/**
 * WF15 - Strategic Account Health snapshots.
 * Backend: GET /api/v1/customers/:customerId/health-assessments
 * Uses the authenticated user endpoint and preserves authorization/server errors.
 */
export async function getCustomerHealthSnapshots(
  customerId: string,
): Promise<AccountHealthSnapshot[]> {
  const response = await apiClient.get<
    AccountHealthSnapshot[] | { data?: AccountHealthSnapshot[] }
  >(`/customers/${encodeURIComponent(customerId)}/health-assessments`);
  const body = response.data;
  if (Array.isArray(body)) {
    return body;
  }
  return Array.isArray(body?.data) ? body.data : [];
}

export interface UpdateCustomerStrategicStatusResponse {
  id: string;
  isStrategic: boolean;
  markedBy: string;
}

export async function updateCustomerStrategicStatus(
  customerId: string,
  isStrategic: boolean,
): Promise<UpdateCustomerStrategicStatusResponse> {
  const response = await apiClient.patch<UpdateCustomerStrategicStatusResponse>(
    `/customers/${encodeURIComponent(customerId)}/strategic-status`,
    { isStrategic },
  );
  return response.data;
}
