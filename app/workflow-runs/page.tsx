"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeading } from "@/components/workspace/PageHeading";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { getApiErrorMessage } from "@/services/api-client";
import { getWorkflowRun, listWorkflowRuns, type WorkflowRun } from "@/services/workflow-run.service";

function tone(status:string):"success"|"danger"|"warning"|"info"|"neutral" {
  if(["SUCCESS","COMPLETED","SUCCEEDED"].includes(status)) return "success";
  if(["FAILED","ERROR"].includes(status)) return "danger";
  if(["PENDING","QUEUED"].includes(status)) return "warning";
  if(["RUNNING","PROCESSING"].includes(status)) return "info";
  return "neutral";
}
function date(value:string|null|undefined){return value?new Date(value).toLocaleString():"—";}

export default function WorkflowRunsPage(){
 const [status,setStatus]=React.useState("");
 const [page,setPage]=React.useState(1);
 const [selected,setSelected]=React.useState<string|null>(null);
 const query=useQuery({queryKey:["workflow-runs",page,status],queryFn:()=>listWorkflowRuns({page,limit:20,status:status||undefined})});
 const detail=useQuery({queryKey:["workflow-run",selected],queryFn:()=>getWorkflowRun(selected!),enabled:Boolean(selected)});
 const rows=query.data?.data??[];
 return <div className="space-y-5">
  <PageHeading eyebrow="OPERATIONS / OBSERVABILITY" title="Workflow execution history" description="Inspect workflow lifecycle, timestamps and sanitized failure reasons. Raw inputs, outputs and secrets are never exposed." />
  <Card><CardContent className="space-y-4 p-5">
   <div className="flex flex-wrap items-center justify-between gap-3"><div className="font-semibold">Executions <span className="text-xs font-normal text-gray-500">{query.data?.meta.total??"—"} total</span></div><div className="flex gap-2"><Select aria-label="Filter by status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All statuses</option>{["PENDING","RUNNING","SUCCESS","FAILED","PARTIAL","CANCELLED"].map(s=><option key={s}>{s}</option>)}</Select><Button variant="outline" size="sm" onClick={()=>query.refetch()} disabled={query.isFetching}>Refresh</Button></div></div>
   {query.isError?<p role="alert" className="text-sm text-red-700">{getApiErrorMessage(query.error)}</p>:null}
   {query.isLoading?<p className="text-sm text-gray-500">Loading executions…</p>:null}
   <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b text-xs uppercase text-gray-500"><th className="p-3">Workflow</th><th className="p-3">Status</th><th className="p-3">Created</th><th className="p-3">Started</th><th className="p-3">Finished</th><th className="p-3">Details</th></tr></thead><tbody>{rows.map(run=><tr key={run.id} className="border-b last:border-0"><td className="p-3"><div className="font-medium">{run.workflowName}</div><div className="font-mono text-[10px] text-gray-500">{run.id}</div></td><td className="p-3"><Badge tone={tone(run.status)}>{run.status}</Badge></td><td className="p-3 text-xs">{date(run.createdAt)}</td><td className="p-3 text-xs">{date(run.startedAt)}</td><td className="p-3 text-xs">{date(run.finishedAt)}</td><td className="p-3"><Button size="sm" variant="outline" onClick={()=>setSelected(run.id)}>Inspect</Button></td></tr>)}</tbody></table></div>
   <div className="flex items-center justify-end gap-2"><span className="text-xs text-gray-500">Page {page} / {query.data?.meta.totalPages??1}</span><Button size="sm" variant="outline" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</Button><Button size="sm" variant="outline" disabled={page>=(query.data?.meta.totalPages??1)} onClick={()=>setPage(p=>p+1)}>Next</Button></div>
  </CardContent></Card>
  {selected?<Card><CardContent className="space-y-3 p-5"><div className="flex items-center justify-between"><h2 className="font-semibold">Execution detail</h2><Button size="sm" variant="ghost" onClick={()=>setSelected(null)}>Close</Button></div>{detail.isLoading?<p className="text-sm text-gray-500">Loading detail…</p>:detail.isError?<p role="alert" className="text-sm text-red-700">{getApiErrorMessage(detail.error)}</p>:detail.data?<><div className="grid gap-3 sm:grid-cols-2"><div><p className="text-xs text-gray-500">Workflow</p><p className="text-sm font-medium">{detail.data.workflowName}</p></div><div><p className="text-xs text-gray-500">Status</p><Badge tone={tone(detail.data.status)}>{detail.data.status}</Badge></div><div><p className="text-xs text-gray-500">Lead ID</p><p className="break-all text-xs">{detail.data.leadId??"—"}</p></div><div><p className="text-xs text-gray-500">Customer ID</p><p className="break-all text-xs">{detail.data.customerId??"—"}</p></div><div><p className="text-xs text-gray-500">Started</p><p className="text-sm">{date(detail.data.startedAt)}</p></div><div><p className="text-xs text-gray-500">Finished</p><p className="text-sm">{date(detail.data.finishedAt)}</p></div></div>{detail.data.errorMessage?<div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{detail.data.errorMessage}</div>:<p className="text-sm text-gray-500">No safe failure detail is available for this execution.</p>}<p className="text-xs text-gray-500">Execution payloads and raw provider errors are intentionally withheld. Use the restricted n8n editor for authorized operational debugging.</p></>:null}</CardContent></Card>:null}
 </div>;
}
