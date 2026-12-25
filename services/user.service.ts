import { apiClient } from "./api-client";
import type { WorkspaceUser } from "@/types/user";

/**
 * Active workspace members available for assignment and workspace-level views.
 * Uses GET /users/assignees, which is accessible to authenticated Admin and Sales
 * users and intentionally returns only id, name, and role.
 */
export async function getWorkspaceUsers(): Promise<WorkspaceUser[]> {
  const response = await apiClient.get<WorkspaceUser[]>("/users/assignees");
  const body = response.data as WorkspaceUser[] | { data?: WorkspaceUser[] };

  if (Array.isArray(body)) return body;

  return body?.data ?? [];
}
