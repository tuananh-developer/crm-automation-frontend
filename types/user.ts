/** Active workspace member returned by GET /users/assignees. */
export type WorkspaceUser = {
  id: string;
  name: string;
  role: "ADMIN" | "SALES";
  // These fields are not returned by /users/assignees.
  email?: string;
  status?: "ACTIVE" | "INACTIVE" | "LOCKED";
  lastLoginAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};
