import { apiClient } from "@/services/api-client";

export type WorkflowRun = {
  id: string;
  workflowName: string;
  status: string;
  leadId: string | null;
  customerId?: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  errorMessage: string | null;
};
export type WorkflowRunList = {
  data: WorkflowRun[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};
export async function listWorkflowRuns(params: {page?:number;limit?:number;status?:string;workflowName?:string} = {}) {
  const {data}=await apiClient.get<WorkflowRunList>("/workflow-runs",{params});
  return data;
}
export async function getWorkflowRun(id:string) {
  const {data}=await apiClient.get<WorkflowRun>(`/workflow-runs/${encodeURIComponent(id)}`);
  return data;
}
