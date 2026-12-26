"use client";
import * as React from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {PageHeading} from "@/components/workspace/PageHeading";
import {Card,CardContent} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Select} from "@/components/ui/select";
import {Badge} from "@/components/ui/badge";
import {getCustomers} from "@/services/customer.service";
import {getWorkspaceUsers} from "@/services/user.service";
import {createCustomerTask,listCustomerTasks,updateCustomerTask,type CustomerTask} from "@/services/customer-task.service";
import {getApiErrorMessage} from "@/services/api-client";
const statuses=["OPEN","IN_PROGRESS","COMPLETED","CANCELLED"] as const;
function tone(s:string):"success"|"danger"|"warning"|"info"|"neutral"{return s==="COMPLETED"?"success":s==="CANCELLED"?"neutral":s==="IN_PROGRESS"?"info":"warning";}
export default function CustomerTasksPage(){
 const qc=useQueryClient(); const [customerId,setCustomerId]=React.useState(""); const [status,setStatus]=React.useState(""); const [title,setTitle]=React.useState(""); const [description,setDescription]=React.useState(""); const [priority,setPriority]=React.useState<CustomerTask["priority"]>("MEDIUM"); const [assignee,setAssignee]=React.useState(""); const [dueAt,setDueAt]=React.useState(""); const [error,setError]=React.useState("");
 const customers=useQuery({queryKey:["customers","task-options"],queryFn:()=>getCustomers({limit:100})});
 const users=useQuery({queryKey:["workspace-users"],queryFn:getWorkspaceUsers});
 const tasks=useQuery({queryKey:["customer-tasks",status],queryFn:()=>listCustomerTasks({status:status||undefined})});
 const refresh=()=>qc.invalidateQueries({queryKey:["customer-tasks"]});
 const create=useMutation({mutationFn:()=>createCustomerTask({customerId,title,description,priority,assignedTo:assignee||undefined,dueAt:dueAt?new Date(dueAt).toISOString():undefined}),onSuccess:()=>{setTitle("");setDescription("");setError("");refresh();},onError:e=>setError(getApiErrorMessage(e))});
 const update=useMutation({mutationFn:({id,payload}:{id:string;payload:Partial<Pick<CustomerTask,"status"|"priority"|"assignedTo">>})=>updateCustomerTask(id,payload),onSuccess:refresh,onError:e=>setError(getApiErrorMessage(e))});
 return <div className="space-y-5"><PageHeading eyebrow="OPERATIONS / CUSTOMER SUCCESS" title="Customer tasks" description="Manage retention and customer-success tasks, assignments, due dates and lifecycle status."/>
 <Card><CardContent className="space-y-4 p-5"><h2 className="font-semibold">Create task</h2>{error?<p role="alert" className="text-sm text-red-700">{error}</p>:null}
 <form className="grid gap-3 md:grid-cols-2" onSubmit={e=>{e.preventDefault();create.mutate();}}>
 <Select aria-label="Customer" value={customerId} onChange={e=>setCustomerId(e.target.value)} required><option value="">Select customer</option>{(customers.data?.data??[]).map(c=><option key={c.id} value={c.id}>{c.name} — {c.email}</option>)}</Select>
 <Input aria-label="Task title" placeholder="Task title" value={title} onChange={e=>setTitle(e.target.value)} required maxLength={255}/>
 <Input aria-label="Description" placeholder="Description" value={description} onChange={e=>setDescription(e.target.value)}/>
 <Select aria-label="Priority" value={priority} onChange={e=>setPriority(e.target.value as CustomerTask["priority"])}>{["LOW","MEDIUM","HIGH","CRITICAL"].map(x=><option key={x}>{x}</option>)}</Select>
 <Select aria-label="Assignee" value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">Unassigned</option>{(users.data??[]).map(u=><option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}</Select>
 <Input aria-label="Due date" type="datetime-local" value={dueAt} onChange={e=>setDueAt(e.target.value)}/>
 <div className="md:col-span-2"><Button type="submit" disabled={create.isPending||!customerId||!title.trim()}>{create.isPending?"Creating…":"Create task"}</Button></div></form></CardContent></Card>
 <Card><CardContent className="space-y-4 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Task queue ({tasks.data?.length??"—"})</h2><div className="flex gap-2"><Select aria-label="Filter task status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{statuses.map(s=><option key={s}>{s}</option>)}</Select><Button size="sm" variant="outline" onClick={()=>tasks.refetch()}>Refresh</Button></div></div>
 {tasks.isError?<p role="alert" className="text-sm text-red-700">{getApiErrorMessage(tasks.error)}</p>:null}{tasks.isLoading?<p className="text-sm text-gray-500">Loading tasks…</p>:null}
 <div className="space-y-3">{(tasks.data??[]).map(t=><div key={t.id} className="rounded-xl border p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="font-semibold">{t.title}</div><div className="text-xs text-gray-500">{t.customer?.name ?? (t.lead ? ([t.lead.firstName, t.lead.lastName].filter(Boolean).join(" ") || t.lead.companyName || t.leadId) : t.customerId)} · {t.customer ? "Customer" : t.lead ? "Lead" : "CRM record"} · {t.taskType}</div>{t.description?<p className="mt-1 text-sm text-gray-600">{t.description}</p>:null}</div><div className="flex gap-2"><Badge tone={tone(t.status)}>{t.status}</Badge><Badge tone={t.priority==="CRITICAL"||t.priority==="HIGH"?"danger":"neutral"}>{t.priority}</Badge></div></div><div className="mt-3 flex flex-wrap items-center justify-between gap-3"><div className="text-xs text-gray-500">Assignee: {t.assignedUser?.name??"Unassigned"} · Due: {t.dueAt?new Date(t.dueAt).toLocaleString():"—"}</div><Select aria-label={`Update status for ${t.title}`} className="max-w-44" value={t.status} disabled={update.isPending} onChange={e=>update.mutate({id:t.id,payload:{status:e.target.value as CustomerTask["status"]}})}>{statuses.map(s=><option key={s}>{s}</option>)}</Select></div></div>)}</div>
 {!tasks.isLoading&&tasks.data?.length===0?<p className="py-8 text-center text-sm text-gray-500">No customer tasks found.</p>:null}</CardContent></Card></div>;
}
