import { apiClient } from "@/services/api-client";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "SALES";
  status: "ACTIVE" | "INACTIVE" | "LOCKED";
  lastLoginAt: string | null;
  createdAt: string;
};

export type CreateAdminUser = {
  name: string;
  email: string;
  password: string;
  role: "ADMIN" | "SALES";
};

export async function listAdminUsers(): Promise<AdminUser[]> {
  const { data } = await apiClient.get<AdminUser[]>("/users");
  return Array.isArray(data) ? data : [];
}
export async function createAdminUser(payload: CreateAdminUser): Promise<AdminUser> {
  const { data } = await apiClient.post<AdminUser>("/users", payload);
  return data;
}
export async function updateAdminUser(id: string, payload: Partial<Pick<AdminUser,"name"|"email"|"role"|"status">>): Promise<AdminUser> {
  const { data } = await apiClient.patch<AdminUser>(`/users/${encodeURIComponent(id)}`, payload);
  return data;
}
export async function disableAdminUser(id: string): Promise<AdminUser> {
  const { data } = await apiClient.post<AdminUser>(`/users/${encodeURIComponent(id)}/disable`);
  return data;
}
