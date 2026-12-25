import { apiClient } from "@/services/api-client";
export type CustomerTask = {
 id:string; customerId:string; taskType:string; title:string; description:string|null;
 priority:"LOW"|"MEDIUM"|"HIGH"|"CRITICAL"; status:"OPEN"|"IN_PROGRESS"|"COMPLETED"|"CANCELLED";
 assignedTo:string|null; dueAt:string|null; notes:string|null; createdAt:string; completedAt:string|null;
 customer?:{id:string;name:string}; assignedUser?:{id:string;name:string}|null;
};
export type CreateCustomerTask = {customerId:string;taskType?:string;title:string;description?:string;priority?:CustomerTask["priority"];assignedTo?:string;dueAt?:string;notes?:string;idempotencyKey?:string};
export async function listCustomerTasks(params:{customerId?:string;status?:string}={}){const {data}=await apiClient.get<CustomerTask[]>("/customer-tasks",{params});return Array.isArray(data)?data:[];}
export async function createCustomerTask(payload:CreateCustomerTask){const {data}=await apiClient.post<CustomerTask>("/customer-tasks",payload);return data;}
export async function updateCustomerTask(id:string,payload:Partial<Pick<CustomerTask,"status"|"priority"|"assignedTo"|"dueAt"|"notes">>){const {data}=await apiClient.patch<CustomerTask>(`/customer-tasks/${encodeURIComponent(id)}`,payload);return data;}
