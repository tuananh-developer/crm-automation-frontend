"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Loader2, Mail, MessageSquare, Phone, Plus, StickyNote, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { leadService } from "@/services/lead.service";
import { getApiErrorMessage } from "@/services/api-client";
import type { CreateLeadInteractionDto, LeadInteractionType } from "@/types/lead";

const activityTypes: { value: LeadInteractionType; label: string }[] = [
  { value: "CALL", label: "Call" },
  { value: "EMAIL", label: "Email" },
  { value: "MEETING", label: "Meeting" },
  { value: "MESSAGE", label: "Message" },
  { value: "NOTE", label: "Note" },
];

const channels = ["PHONE", "EMAIL", "IN_PERSON", "ZOOM", "LINKEDIN", "FACEBOOK", "WHATSAPP", "WEB", "OTHER"];

function ActivityIcon({ type }: { type: LeadInteractionType }) {
  const className = "size-4";
  if (type === "CALL") return <Phone className={className} />;
  if (type === "EMAIL") return <Mail className={className} />;
  if (type === "MEETING") return <Users className={className} />;
  if (type === "MESSAGE") return <MessageSquare className={className} />;
  if (type === "NOTE") return <StickyNote className={className} />;
  return <Activity className={className} />;
}

function formatActivityDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown date" : date.toLocaleString();
}

export function LeadActivityTimeline({ leadId }: { leadId: string }) {
  const queryClient = useQueryClient();
  const [type, setType] = React.useState<LeadInteractionType>("NOTE");
  const [channel, setChannel] = React.useState("OTHER");
  const [subject, setSubject] = React.useState("");
  const [content, setContent] = React.useState("");
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const { data: activities = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["lead-interactions", leadId],
    queryFn: () => leadService.getLeadInteractions(leadId, 50),
    enabled: Boolean(leadId),
  });

  const createMutation = useMutation({
    mutationFn: (dto: CreateLeadInteractionDto) => leadService.createLeadInteraction(leadId, dto),
    onSuccess: async () => {
      setSubject("");
      setContent("");
      setFeedback("Activity saved to the Lead timeline.");
      await queryClient.invalidateQueries({ queryKey: ["lead-interactions", leadId] });
    },
    onError: (mutationError: unknown) => setFeedback(getApiErrorMessage(mutationError)),
  });

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const notes = content.trim();
    if (!notes) {
      setFeedback("Add a short note describing what actually happened.");
      return;
    }
    setFeedback(null);
    createMutation.mutate({
      type,
      channel: channel || undefined,
      subject: subject.trim() || undefined,
      content: notes,
    });
  };

  return (
    <Card className="overflow-hidden border border-[#e2e8e4] bg-white shadow-sm">
      <CardHeader className="border-b border-[#edf0ee] px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-gray-900">
              <Activity className="size-4 text-[#3478a8]" />
              Activity timeline
            </CardTitle>
            <p className="mt-1 text-xs text-gray-500">
              Record real calls, emails, meetings, messages and notes. WF01 and WF10 use this history as evidence.
            </p>
          </div>
          <span className="rounded-full border border-[#dbe8df] bg-[#f4faf6] px-3 py-1 text-xs font-semibold text-[#315d43]">
            {activities.length} activities
          </span>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
        <section className="space-y-4" aria-label="Lead activity history">
          {activities.length === 0 && !isLoading && !isError ? (
            <div className="rounded-xl border border-dashed border-amber-200 bg-amber-50/70 p-5">
              <p className="text-sm font-semibold text-amber-950">No recorded activities yet</p>
              <p className="mt-1 text-xs leading-5 text-amber-900">
                A newly created Lead normally has no Interaction history. Record an actual activity before running WF01. Without one, qualification is sent to human review.
              </p>
            </div>
          ) : null}
          {isLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-gray-500"><Loader2 className="size-4 animate-spin" />Loading activity history…</div>
          ) : null}
          {isError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">
              <p>{getApiErrorMessage(error)}</p>
              <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>Try again</Button>
            </div>
          ) : null}
          {activities.map((item) => (
            <article key={item.id} className="relative border-l-2 border-[#dce9e1] pb-5 pl-5 last:pb-0">
              <span className="absolute -left-[9px] top-0 flex size-4 items-center justify-center rounded-full bg-white text-[#3478a8] ring-2 ring-[#dce9e1]">
                <ActivityIcon type={item.type} />
              </span>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-gray-900">{item.subject || activityTypes.find((x) => x.value === item.type)?.label || item.type}</p>
                  <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wide text-gray-500">
                    {item.type.replaceAll("_", " ")}{item.channel ? ` · ${item.channel.replaceAll("_", " ")}` : ""}
                  </p>
                </div>
                <time className="text-[11px] text-gray-500">{formatActivityDate(item.occurredAt)}</time>
              </div>
              {item.content ? <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-700">{item.content}</p> : null}
            </article>
          ))}
          {!isLoading && !isError && activities.length > 0 ? (
            <p className="text-[11px] text-gray-400">Showing the latest {activities.length} recorded activities.</p>
          ) : null}
        </section>

        <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-[#e6ece8] bg-[#fbfdfb] p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-gray-900"><Plus className="size-4" />Log activity</div>
          <label className="block space-y-1.5 text-xs font-semibold text-gray-700">
            Activity type
            <select className="h-10 w-full rounded-[0.7rem] border border-[var(--app-line)] bg-white px-3 text-sm font-normal text-[var(--app-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]/20" value={type} onChange={(event) => setType(event.target.value as LeadInteractionType)}>
              {activityTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-gray-700">
            Channel
            <select className="h-10 w-full rounded-[0.7rem] border border-[var(--app-line)] bg-white px-3 text-sm font-normal text-[var(--app-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]/20" value={channel} onChange={(event) => setChannel(event.target.value)}>
              {channels.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
            </select>
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-gray-700">
            Subject <span className="font-normal text-gray-400">(optional)</span>
            <Input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={255} placeholder="e.g. Discovery call" />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-gray-700">
            Notes <span className="font-normal text-gray-400">(required)</span>
            <Textarea value={content} onChange={(event) => setContent(event.target.value)} maxLength={10000} rows={4} placeholder="Record what actually happened and the agreed next step…" required />
          </label>
          {feedback ? <p className={createMutation.isError ? "text-xs text-red-600" : "text-xs text-emerald-700"} role="status">{feedback}</p> : null}
          <Button type="submit" size="sm" className="w-full" disabled={createMutation.isPending || !content.trim()}>
            {createMutation.isPending ? <><Loader2 className="size-4 animate-spin" />Saving activity…</> : <><Plus className="size-4" />Save activity</>}
          </Button>
          <p className="text-[10px] leading-4 text-gray-400">The timestamp and creator are recorded by the backend. Only enter notes that are appropriate to retain in the CRM.</p>
        </form>
      </CardContent>
    </Card>
  );
}
