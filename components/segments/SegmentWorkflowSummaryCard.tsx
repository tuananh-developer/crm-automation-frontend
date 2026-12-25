"use client";

import * as React from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatDateTime } from "@/components/segments/segment-utils";
import {
  isWorkflowRunActive,
  isWorkflowRunFailed,
} from "@/lib/workflow-polling";
import type { SegmentWorkflowSummaryResponse } from "@/types/segment";
import type { BadgeTone } from "@/components/ui/badge";

type SegmentWorkflowSummaryCardProps = {
  isActiveSegment: boolean;
  workflowData: SegmentWorkflowSummaryResponse | null | undefined;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  errorMessage?: string | null;
  triggerError?: string | null;
  isTriggering: boolean;
  isPollingTimedOut: boolean;
  onRun: () => void;
  onRefresh: () => void;
};

function getRunStatusMeta(status?: string | null): {
  label: string;
  tone: BadgeTone;
} {
  const normalized = (status ?? "").toUpperCase();
  if (normalized === "SUCCESS") return { label: "Success", tone: "success" };
  if (normalized === "PARTIAL") return { label: "Partial", tone: "warning" };
  if (normalized === "RUNNING") return { label: "Running", tone: "info" };
  if (normalized === "PENDING") return { label: "Pending", tone: "info" };
  if (normalized === "FAILED") return { label: "Failed", tone: "danger" };
  if (normalized === "CANCELLED") return { label: "Cancelled", tone: "danger" };
  return { label: status ?? "Not run yet", tone: "neutral" };
}

function formatConfidencePercent(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const pct = value <= 1 ? value * 100 : value;
  return `${Math.round(pct)}%`;
}

export function SegmentWorkflowSummaryCard({
  isActiveSegment,
  workflowData,
  isLoading,
  isFetching,
  isError,
  errorMessage,
  triggerError,
  isTriggering,
  isPollingTimedOut,
  onRun,
  onRefresh,
}: SegmentWorkflowSummaryCardProps) {
  const status = workflowData?.status;
  const active = isWorkflowRunActive(status);
  const failed = isWorkflowRunFailed(status);
  const statusMeta = getRunStatusMeta(status);
  const summary = workflowData?.summary ?? null;
  const stats = summary?.statistics ?? null;
  const aiInsights = summary?.aiInsights ?? [];
  const rejectedInsights = summary?.rejectedInsights ?? 0;

  return (
    <Card data-testid="wf07-summary-card">
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="size-4 text-[var(--app-accent)]" />
              <h3 className="font-bold text-[#17221c]">
                WF07 — Customer Segmentation Workflow
              </h3>
              <Badge tone={statusMeta.tone}>
                {active ? <Loader2 className="size-3 animate-spin" /> : null}
                {statusMeta.label}
              </Badge>
            </div>
            <p className="text-xs text-gray-500">
              Runs the full n8n WF07 workflow with persisted statistics,
              validated AI insights, and anomaly checks. Separate from direct
              backend RULE evaluation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={isFetching}
            >
              <RefreshCw
                className={isFetching ? "animate-spin" : undefined}
              />
              Refresh
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={onRun}
              disabled={!isActiveSegment || isTriggering || active}
              title={
                !isActiveSegment
                  ? "Activate this segment before running WF07"
                  : undefined
              }
            >
              {isTriggering || active ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Play />
              )}
              {isTriggering
                ? "Starting WF07…"
                : active
                  ? "WF07 Running…"
                  : "Run WF07"}
            </Button>
          </div>
        </div>

        {!isActiveSegment ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            This segment is inactive. Activate it before triggering a full WF07
            workflow run.
          </p>
        ) : null}

        {triggerError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{triggerError}</span>
          </div>
        ) : null}

        {isError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              Unable to load WF07 workflow summary:{" "}
              {errorMessage || "Unknown error"}
            </span>
          </div>
        ) : null}

        {failed ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              {workflowData?.errorMessage ||
                "WF07 execution failed. Check backend workflow logs and retry."}
            </span>
          </div>
        ) : null}

        {isPollingTimedOut && active ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            WF07 is still processing. Auto-polling paused — click Refresh to
            check the latest status.
          </p>
        ) : null}

        {isLoading ? (
          <div className="flex items-center gap-2 py-2 text-sm text-gray-500">
            <Loader2 className="size-4 animate-spin text-[var(--app-accent)]" />
            Loading WF07 execution summary…
          </div>
        ) : !workflowData ? (
          <p className="rounded-xl border border-dashed border-[#d7e4db] bg-[var(--app-canvas)] px-4 py-5 text-center text-xs text-gray-500">
            No WF07 workflow run has been recorded for this segment yet. Direct
            RULE evaluation updates the table below without creating a WF07
            execution summary.
          </p>
        ) : (
          <div className="space-y-4 border-t border-[#edf0ee] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono">
                  Run ID: {workflowData.workflowRunId.slice(0, 8)}
                </span>
                {workflowData.startedAt ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3.5" />
                    Started: {formatDateTime(workflowData.startedAt)}
                  </span>
                ) : null}
                {workflowData.finishedAt || summary?.receivedAt ? (
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="size-3.5" />
                    Completed:{" "}
                    {formatDateTime(
                      workflowData.finishedAt ?? summary?.receivedAt ?? "",
                    )}
                  </span>
                ) : null}
              </div>

              {summary ? (
                <Badge tone={summary.anomalyDetected ? "danger" : "success"}>
                  <ShieldAlert className="size-3" />
                  {summary.anomalyDetected ? "Anomaly detected" : "No anomaly"}
                </Badge>
              ) : null}
            </div>

            {stats ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-xl border border-[#e2e8e4] bg-[var(--app-canvas)] p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Total
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-[#17221c]">
                    {stats.total}
                  </p>
                </div>
                <div className="rounded-xl border border-[#e2e8e4] bg-[var(--app-canvas)] p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Processed
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-[#17221c]">
                    {stats.processed}
                  </p>
                </div>
                <div className="rounded-xl border border-[#e2e8e4] bg-[var(--app-canvas)] p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Matched
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-emerald-700">
                    {stats.matched}
                  </p>
                </div>
                <div className="rounded-xl border border-[#e2e8e4] bg-[var(--app-canvas)] p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Unmatched
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-gray-700">
                    {stats.unmatched}
                  </p>
                </div>
                <div className="rounded-xl border border-[#e2e8e4] bg-[var(--app-canvas)] p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Match rate
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-[#17221c]">
                    {stats.matchRate}
                  </p>
                </div>
              </div>
            ) : active ? (
              <p className="text-xs text-gray-500">
                Waiting for WF07 callback statistics and validated AI insights…
              </p>
            ) : null}

            {summary ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    <Bot className="size-3.5 text-[var(--app-accent)]" />
                    Validated AI insights ({aiInsights.length})
                  </p>
                  {rejectedInsights > 0 ? (
                    <Badge tone="warning">
                      Rejected insights: {rejectedInsights}
                    </Badge>
                  ) : null}
                </div>

                {aiInsights.length > 0 ? (
                  <ul className="space-y-2">
                    {aiInsights.map((item, idx) => (
                      <li
                        key={`${workflowData.workflowRunId}-insight-${idx}`}
                        className="rounded-xl border border-[#e2e8e4] bg-white p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="flex-1 font-medium text-[#17221c]">
                            {item.insight}
                          </p>
                          <Badge tone="info">
                            {formatConfidencePercent(item.confidence)}
                          </Badge>
                        </div>
                        <p className="mt-1 text-gray-500">
                          Evidence: {item.evidence}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-gray-500">
                    No validated AI insights were returned for this run
                    {rejectedInsights > 0
                      ? ` (${rejectedInsights} unverified insight(s) rejected).`
                      : "."}
                  </p>
                )}
              </div>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
