"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/providers/AuthProvider";
import { PageHeading } from "@/components/workspace/PageHeading";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { getApiErrorMessage } from "@/services/api-client";
import { createAdminUser, disableAdminUser, listAdminUsers, updateAdminUser, type AdminUser } from "@/services/admin-user.service";

export default function AdminUsersPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [name,setName] = React.useState("");
  const [email,setEmail] = React.useState("");
  const [password,setPassword] = React.useState("");
  const [role,setRole] = React.useState<"ADMIN"|"SALES">("SALES");
  const [error,setError] = React.useState("");
  const query = useQuery({queryKey:["admin-users"],queryFn:listAdminUsers,enabled:user?.role==="ADMIN"});
  const refresh = () => qc.invalidateQueries({queryKey:["admin-users"]});
  const create = useMutation({mutationFn:()=>createAdminUser({name,email,password,role}),onSuccess:()=>{setName("");setEmail("");setPassword("");setRole("SALES");setError("");refresh();},onError:e=>setError(getApiErrorMessage(e))});
  const update = useMutation({mutationFn:({id,payload}:{id:string;payload:Partial<Pick<AdminUser,"role"|"status">>})=>updateAdminUser(id,payload),onSuccess:refresh,onError:e=>setError(getApiErrorMessage(e))});
  const disable = useMutation({mutationFn:disableAdminUser,onSuccess:refresh,onError:e=>setError(getApiErrorMessage(e))});
  if(user?.role!=="ADMIN") return <Card><CardContent className="p-6"><h2 className="font-semibold">Access denied</h2><p className="text-sm text-gray-500">Only Admin users can manage workspace accounts.</p></CardContent></Card>;
  return <div className="space-y-6">
    <PageHeading eyebrow="ADMINISTRATION" title="User management" description="Create workspace accounts, manage roles and disable access. Password hashes and credentials are never displayed." />
    <Card><CardContent className="space-y-4 p-5">
      <h2 className="font-semibold">Create workspace user</h2>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>:null}
      <form className="grid gap-3 md:grid-cols-2" onSubmit={e=>{e.preventDefault();create.mutate();}}>
        <Input aria-label="Full name" placeholder="Full name" value={name} onChange={e=>setName(e.target.value)} required minLength={2}/>
        <Input aria-label="Email" type="email" placeholder="name@company.com" value={email} onChange={e=>setEmail(e.target.value)} required/>
        <Input aria-label="Temporary password" type="password" placeholder="Temporary password (12+ characters)" value={password} onChange={e=>setPassword(e.target.value)} required minLength={12}/>
        <Select aria-label="Role" value={role} onChange={e=>setRole(e.target.value as "ADMIN"|"SALES")}><option value="SALES">Sales</option><option value="ADMIN">Admin</option></Select>
        <div className="md:col-span-2"><Button type="submit" disabled={create.isPending}>{create.isPending?"Creating…":"Create user"}</Button></div>
      </form>
    </CardContent></Card>
    <Card><CardContent className="space-y-4 p-5">
      <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Workspace accounts</h2><Button variant="outline" size="sm" onClick={()=>query.refetch()} disabled={query.isFetching}>Refresh</Button></div>
      {query.isError?<p role="alert" className="text-sm text-red-700">{getApiErrorMessage(query.error)}</p>:null}
      {query.isLoading?<p className="text-sm text-gray-500">Loading users…</p>:null}
      <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm">
        <thead><tr className="border-b text-xs uppercase text-gray-500"><th className="p-3">User</th><th className="p-3">Role</th><th className="p-3">Status</th><th className="p-3">Last login</th><th className="p-3">Actions</th></tr></thead>
        <tbody>{(query.data??[]).map(item=><tr key={item.id} className="border-b last:border-0">
          <td className="p-3"><div className="font-medium">{item.name}</div><div className="text-xs text-gray-500">{item.email}</div></td>
          <td className="p-3"><Select aria-label={`Role for ${item.email}`} value={item.role} disabled={update.isPending||item.id===user.id} onChange={e=>update.mutate({id:item.id,payload:{role:e.target.value as "ADMIN"|"SALES"}})}><option value="SALES">Sales</option><option value="ADMIN">Admin</option></Select></td>
          <td className="p-3"><Badge tone={item.status==="ACTIVE"?"success":item.status==="LOCKED"?"warning":"neutral"}>{item.status}</Badge></td>
          <td className="p-3 text-xs text-gray-500">{item.lastLoginAt?new Date(item.lastLoginAt).toLocaleString():"Never"}</td>
          <td className="p-3"><div className="flex gap-2">{item.status!=="ACTIVE"?<Button size="sm" variant="outline" disabled={update.isPending||item.id===user.id} onClick={()=>update.mutate({id:item.id,payload:{status:"ACTIVE"}})}>Activate</Button>:<Button size="sm" variant="outline" disabled={disable.isPending||item.id===user.id} onClick={()=>{if(window.confirm(`Disable ${item.email}?`))disable.mutate(item.id);}}>Disable</Button>}</div></td>
        </tr>)}</tbody>
      </table></div>
      <p className="text-xs text-gray-500">Safety: the backend prevents an Admin from disabling their own account or removing the last active Admin. New accounts require a unique email and a password of at least 12 characters.</p>
    </CardContent></Card>
  </div>;
}
