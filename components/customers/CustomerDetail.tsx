"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Building2,
  CheckCircle2,
  FileText,
  Globe,
  HeartPulse,
  Layers,
  Loader2,
  Mail,
  Phone,
  Play,
  RefreshCw,
  ShieldAlert,
  Star,
  TriangleAlert,
  UserRound,
  Users,
  BrainCircuit,
  MessageSquare,
} from "lucide-react";
import { Customer360Tab } from "./Customer360Tab";
import { CustomerConversationsTab } from "./CustomerConversationsTab";
import { CustomerFeedbackTab } from "./CustomerFeedbackTab";

import { getApiErrorMessage } from "@/services/api-client";
import { PageHeading } from "@/components/workspace/PageHeading";
import {
  createChurnMonitoringIdempotencyKey,
  getChurnWorkflowStatus,
  getCustomer,
  getCustomerChurnAssessments,
  getCustomerHealthSnapshots,
  triggerChurnMonitoring,
  updateCustomerStrategicStatus,
} from "@/services/customer.service";
import {
  evaluatePollingInterval,
  isWorkflowRunActive,
  isWorkflowRunFailed,
  MAX_POLL_ATTEMPTS,
  POLL_INTERVAL_MS,
} from "@/lib/workflow-polling";
import { listContracts } from "@/services/renewal.service";
import { ASSIGNMENT_TYPE_LABELS } from "@/types/segment";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  formatConfidence,
  formatDateTime,
  toConfidenceNumber,
} from "@/components/segments/segment-utils";
import type {
  AccountHealthSnapshot,
  CustomerChurnAssessment,
  CustomerDetail,
  CustomerSegmentMembership,
} from "@/types/customer";
import type { CustomerContract } from "@/types/renewal";

function Row({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Mail;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-gray-400" />
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          {label}
        </p>
        <div className="mt-0.5 break-words text-sm text-[#17221c]">{value}</div>
      </div>
    </div>
  );
}

function SegmentMembershipCard({
  membership,
}: {
  membership: CustomerSegmentMembership;
}) {
  const label =
    ASSIGNMENT_TYPE_LABELS[
      membership.assignmentType as keyof typeof ASSIGNMENT_TYPE_LABELS
    ] ?? membership.assignmentType;
  const confidence = toConfidenceNumber(membership.confidence);

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-[var(--app-accent)]" />
            <span className="font-bold text-[#17221c]">
              {membership.segment?.name ?? membership.segmentId.slice(0, 8)}
            </span>
          </div>

          <Badge tone={membership.assignmentType === "AI" ? "info" : "neutral"}>
            {label}
          </Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Confidence
            </p>
            <p className="mt-0.5 text-sm text-[#17221c]">
              {formatConfidence(membership.confidence)}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Assigned at
            </p>
            <p className="mt-0.5 text-sm text-[#17221c]">
              {formatDateTime(membership.assignedAt)}
            </p>
          </div>
        </div>

        {confidence !== null ? (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e2e8e4]">
            <div
              className="h-full rounded-full bg-[var(--app-accent)]"
              style={{
                width: `${Math.min(100, Math.max(0, confidence <= 1 ? confidence * 100 : confidence))}%`,
              }}
            />
          </div>
        ) : null}

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Reason
          </p>
          <p className="mt-0.5 text-sm break-words text-[#17221c]">
            {membership.assignedReason ?? "No reason recorded."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
          {membership.segment?.isActive === false ? (
            <Badge tone="warning">Segment đang tắt</Badge>
          ) : null}
          {membership.assignedByUser?.name ? (
            <span>Assigned by: {membership.assignedByUser.name}</span>
          ) : null}
          <Link
            href={`/segments/${membership.segmentId}`}
            className="font-semibold text-[var(--app-accent)] underline-offset-2 hover:underline"
          >
            Open segment
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

function churnRiskTone(level: string): BadgeTone {
  const normalized = level.toUpperCase();
  if (normalized === "HIGH") return "danger";
  if (normalized === "MEDIUM") return "warning";
  if (normalized === "LOW") return "success";
  return "neutral";
}

function healthStatusTone(status: string): BadgeTone {
  const normalized = status.toUpperCase();
  if (normalized === "HEALTHY" || normalized === "GOOD") return "success";
  if (normalized === "AT_RISK") return "warning";
  if (normalized === "CRITICAL") return "danger";
  return "neutral";
}

function contractStatusTone(status: string): BadgeTone {
  const normalized = status.toUpperCase();
  if (normalized === "ACTIVE" || normalized === "RENEWED") return "success";
  if (normalized === "PENDING_RENEWAL") return "warning";
  if (normalized === "EXPIRED" || normalized === "CANCELLED") return "danger";
  return "info";
}

function formatContractAmount(amount: string | number | null): string {
  if (amount === null || amount === undefined || amount === "") return "—";
  const num = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(num)) return String(amount);
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(num);
}

function ChurnAssessmentCard({
  assessment,
}: {
  assessment: CustomerChurnAssessment;
}) {
  const evidenceItems = Array.isArray(assessment.evidence)
    ? assessment.evidence
    : [];
  const aiExplanationObj = assessment.metadata?.aiExplanation as
    | { summary?: string }
    | undefined;
  const explanation =
    typeof aiExplanationObj?.summary === "string" &&
    aiExplanationObj.summary.trim()
      ? aiExplanationObj.summary
      : typeof assessment.metadata?.explanation === "string"
        ? assessment.metadata.explanation
        : null;
  const coverageEntries =
    assessment.coverage && typeof assessment.coverage === "object"
      ? Object.entries(assessment.coverage)
      : [];
  const tasks = Array.isArray(assessment.tasks) ? assessment.tasks : [];

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-[var(--app-accent)]" />
            <span className="font-bold text-[#17221c]">
              Score:{" "}
              {assessment.score !== null && assessment.score !== undefined
                ? `${assessment.score} / 100`
                : "Insufficient data"}
            </span>
          </div>

          <Badge tone={churnRiskTone(assessment.riskLevel)}>
            {assessment.riskLevel}
          </Badge>
        </div>

        {assessment.score !== null && assessment.score !== undefined ? (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e2e8e4]">
            <div
              className="h-full rounded-full bg-[var(--app-accent)]"
              style={{
                width: `${Math.min(100, Math.max(0, assessment.score))}%`,
              }}
            />
          </div>
        ) : null}

        <div className="grid gap-3 text-xs text-gray-500 sm:grid-cols-3">
          <div>
            <p className="font-semibold uppercase tracking-wide">As of date</p>
            <p className="mt-0.5 text-sm text-[#17221c]">
              {assessment.asOfDate ?? "—"}
            </p>
          </div>
          <div>
            <p className="font-semibold uppercase tracking-wide">
              Policy version
            </p>
            <p className="mt-0.5 text-sm text-[#17221c]">
              {assessment.policyVersion || "v1"}
            </p>
          </div>
          <div>
            <p className="font-semibold uppercase tracking-wide">Assessed at</p>
            <p className="mt-0.5 text-sm text-[#17221c]">
              {formatDateTime(assessment.assessedAt)}
            </p>
          </div>
        </div>

        {explanation ? (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              AI Explanation
            </p>
            <p className="mt-1 text-sm text-[#17221c]">{explanation}</p>
          </div>
        ) : null}

        {coverageEntries.length > 0 ? (
          <div className="space-y-1.5 border-t border-[#edf0ee] pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Data Coverage
            </p>
            <div className="flex flex-wrap gap-1.5">
              {coverageEntries.map(([key, value]) => (
                <span
                  key={`${assessment.id}-cov-${key}`}
                  className="inline-flex items-center gap-1 rounded-md border border-[#e2e8e4] bg-[var(--app-canvas)] px-2 py-0.5 text-xs text-gray-700"
                >
                  <span className="font-semibold">{key}:</span>
                  <span>{typeof value === "object" ? JSON.stringify(value) : String(value)}</span>
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div className="border-t border-[#edf0ee] pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Retention Task
          </p>
          {tasks.length > 0 ? (
            <ul className="mt-1.5 space-y-1.5">
              {tasks.map((task) => (
                <li
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-[#17221c]">
                      {task.taskType} task created
                    </span>
                    {task.notes ? (
                      <p className="mt-0.5 break-words text-gray-600">
                        {task.notes}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone="warning">{task.priority}</Badge>
                    <Badge tone="info">{task.status}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-gray-500">
              No retention task created (retention gate did not pass).
            </p>
          )}
        </div>

        {evidenceItems.length > 0 ? (
          <div className="space-y-1.5 border-t border-[#edf0ee] pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Canonical DB Evidence ({evidenceItems.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {evidenceItems.map((item, idx) => (
                <span
                  key={`${assessment.id}-ev-${idx}`}
                  className="inline-flex items-center gap-1 rounded-md border border-[#e2e8e4] bg-[var(--app-canvas)] px-2 py-1 text-xs text-[#17221c]"
                >
                  <span className="font-semibold">
                    {String(item.source ?? "signal")}:
                  </span>
                  <span>{String(item.signal ?? "metric")}</span>
                  {item.value !== undefined && item.value !== null ? (
                    <span className="font-mono text-gray-600">
                      ({String(item.value)})
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function HealthSnapshotCard({ snapshot }: { snapshot: AccountHealthSnapshot }) {
  const breakdown = snapshot.breakdown ?? {};
  const missingData = Array.isArray(snapshot.missingData)
    ? snapshot.missingData
    : [];

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <HeartPulse className="size-4 text-[var(--app-accent)]" />
            <span className="font-bold text-[#17221c]">
              Health Score: {snapshot.score} / 100
            </span>
          </div>

          <Badge tone={healthStatusTone(snapshot.status)}>
            {snapshot.status}
          </Badge>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e2e8e4]">
          <div
            className="h-full rounded-full bg-[var(--app-accent)]"
            style={{
              width: `${Math.min(100, Math.max(0, snapshot.score))}%`,
            }}
          />
        </div>

        <div className="grid gap-3 rounded-xl border border-[#edf0ee] bg-[var(--app-canvas)] p-3 text-xs sm:grid-cols-4">
          <div>
            <p className="font-semibold uppercase tracking-wide text-gray-500">
              Engagement (30%)
            </p>
            <p className="mt-0.5 text-sm font-semibold text-[#17221c]">
              {breakdown.engagement ?? "—"}
            </p>
          </div>
          <div>
            <p className="font-semibold uppercase tracking-wide text-gray-500">
              Feedback (25%)
            </p>
            <p className="mt-0.5 text-sm font-semibold text-[#17221c]">
              {breakdown.feedback ?? "—"}
            </p>
          </div>
          <div>
            <p className="font-semibold uppercase tracking-wide text-gray-500">
              Open Issues (25%)
            </p>
            <p className="mt-0.5 text-sm font-semibold text-[#17221c]">
              {breakdown.openIssues ?? "—"}
            </p>
          </div>
          <div>
            <p className="font-semibold uppercase tracking-wide text-gray-500">
              Follow-ups (20%)
            </p>
            <p className="mt-0.5 text-sm font-semibold text-[#17221c]">
              {breakdown.followUpCompletion ?? "—"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
          <span>Assessed at: {formatDateTime(snapshot.assessedAt)}</span>
          {missingData.length > 0 ? (
            <span>Missing inputs: {missingData.join(", ")}</span>
          ) : (
            <span>Full component coverage</span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function CustomerContractCard({ contract }: { contract: CustomerContract }) {
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="size-4 text-[var(--app-accent)]" />
            <span className="font-bold text-[#17221c]">
              {contract.contractNumber}
            </span>
          </div>

          <Badge tone={contractStatusTone(contract.status)}>
            {contract.status}
          </Badge>
        </div>

        <div className="grid gap-3 text-xs text-gray-500 sm:grid-cols-3">
          <div>
            <p className="font-semibold uppercase tracking-wide">Value</p>
            <p className="mt-0.5 text-sm font-semibold text-[#17221c]">
              {formatContractAmount(contract.amount)}
            </p>
          </div>
          <div>
            <p className="font-semibold uppercase tracking-wide">
              Renewal date
            </p>
            <p className="mt-0.5 text-sm text-[#17221c]">
              {contract.renewalDate
                ? formatDateTime(contract.renewalDate)
                : "—"}
            </p>
          </div>
          <div>
            <p className="font-semibold uppercase tracking-wide">End date</p>
            <p className="mt-0.5 text-sm text-[#17221c]">
              {formatDateTime(contract.endDate)}
            </p>
          </div>
        </div>

        <div className="flex justify-end">
          <Button asChild variant="outline" size="sm">
            <Link href={`/renewals?contractId=${encodeURIComponent(contract.id)}`}>
              Quản lý gia hạn &amp; phê duyệt (WF13)
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export type CustomerDetailTab = "360" | "conversations" | "feedback" | "overview";

function CustomerDetailView({ customer }: { customer: CustomerDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = React.useState<CustomerDetailTab>("360");

  const strategicStatusMutation = useMutation({
    mutationFn: (isStrategic: boolean) =>
      updateCustomerStrategicStatus(customer.id, isStrategic),
    onSuccess: (result) => {
      queryClient.setQueryData<CustomerDetail>(
        ["customers", customer.id],
        (current) =>
          current ? { ...current, isStrategic: result.isStrategic } : current,
      );
      void queryClient.invalidateQueries({
        queryKey: ["customers", customer.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["customers"],
      });
    },
  });

  const churnQuery = useQuery({
    queryKey: ["customers", customer.id, "churn-assessments"],
    queryFn: () => getCustomerChurnAssessments(customer.id),
  });

  const churnPollAttemptsRef = React.useRef(0);
  const churnPendingKeyRef = React.useRef<string | null>(null);
  const lastChurnStatusRef = React.useRef<string | null>(null);
  const [churnPollingTimedOut, setChurnPollingTimedOut] = React.useState(false);
  const [churnTriggerError, setChurnTriggerError] = React.useState<string | null>(
    null,
  );

  const churnWorkflowQuery = useQuery({
    queryKey: ["customers", customer.id, "churn-workflow-status"],
    queryFn: () => getChurnWorkflowStatus(customer.id),
    refetchInterval: (query) => {
      const result = evaluatePollingInterval({
        queryStatus: query.state.status,
        workflowStatus: query.state.data?.status,
        isActive: isWorkflowRunActive,
        pollAttempts: churnPollAttemptsRef.current,
        maxAttempts: MAX_POLL_ATTEMPTS,
        intervalMs: POLL_INTERVAL_MS,
      });
      churnPollAttemptsRef.current = result.nextAttempts;
      if (result.timedOut) {
        setTimeout(() => setChurnPollingTimedOut(true), 0);
      }
      return result.nextInterval;
    },
  });

  React.useEffect(() => {
    const nextStatus = churnWorkflowQuery.data?.status ?? null;
    const prevStatus = lastChurnStatusRef.current;
    lastChurnStatusRef.current = nextStatus;
    if (
      prevStatus &&
      isWorkflowRunActive(prevStatus) &&
      nextStatus &&
      !isWorkflowRunActive(nextStatus)
    ) {
      void queryClient.invalidateQueries({
        queryKey: ["customers", customer.id, "churn-assessments"],
      });
    }
  }, [churnWorkflowQuery.data?.status, customer.id, queryClient]);

  const triggerChurnMutation = useMutation({
    mutationFn: () => {
      if (!churnPendingKeyRef.current) {
        churnPendingKeyRef.current = createChurnMonitoringIdempotencyKey();
      }
      return triggerChurnMonitoring(customer.id, churnPendingKeyRef.current);
    },
    onMutate: () => {
      setChurnTriggerError(null);
    },
    onSuccess: () => {
      churnPendingKeyRef.current = null;
      churnPollAttemptsRef.current = 0;
      setChurnPollingTimedOut(false);
      setChurnTriggerError(null);
      void queryClient.invalidateQueries({
        queryKey: ["customers", customer.id, "churn-workflow-status"],
      });
    },
    onError: (err: unknown) => {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 400 || status === 409) {
        churnPendingKeyRef.current = null;
      }
      setChurnTriggerError(
        getApiErrorMessage(err) || "Unable to trigger WF06 churn monitoring.",
      );
    },
  });

  const churnWorkflow = churnWorkflowQuery.data ?? null;
  const churnWorkflowActive = isWorkflowRunActive(churnWorkflow?.status);
  const churnWorkflowFailed = isWorkflowRunFailed(churnWorkflow?.status);

  const handleRefreshChurn = () => {
    churnPollAttemptsRef.current = 0;
    setChurnPollingTimedOut(false);
    void churnWorkflowQuery.refetch();
    void churnQuery.refetch();
  };

  const healthQuery = useQuery({
    queryKey: ["customers", customer.id, "health-snapshots"],
    queryFn: () => getCustomerHealthSnapshots(customer.id),
  });

  const contractsQuery = useQuery({
    queryKey: ["customer-contracts", { customerId: customer.id }],
    queryFn: () => listContracts({ customerId: customer.id }),
  });

  const churnAssessments = churnQuery.data ?? [];
  const healthSnapshots = healthQuery.data ?? [];
  const contracts = contractsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="ghost" onClick={() => router.push("/customers")}>
          <ArrowLeft />
          Customer directory
        </Button>
      </div>

      <PageHeading
        eyebrow="CRM / CUSTOMER PROFILE"
        title={customer.name}
        description={[customer.companyName, customer.email].filter(Boolean).join(" · ") || "Customer profile"}
      >
        {customer.isStrategic ? (
          <Badge tone="warning">
            <Star className="size-3 fill-current" />
            Strategic Account
          </Badge>
        ) : null}
        <Badge tone={customer.status === "CONVERTED" ? "success" : "neutral"}>
          {customer.status ?? "STATUS NOT SET"}
        </Badge>
        <Badge tone="info">
          <Layers className="size-3.5" />
          {customer.segmentCount} segment
        </Badge>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={strategicStatusMutation.isPending}
          onClick={() => strategicStatusMutation.mutate(!customer.isStrategic)}
        >
          {strategicStatusMutation.isPending
            ? "Updating…"
            : customer.isStrategic
              ? "Remove strategic flag"
              : "Mark as strategic"}
        </Button>
      </PageHeading>

      <Card>
        <CardContent className="space-y-4 p-5">
          {strategicStatusMutation.isError ? (
            <p className="text-sm text-red-600" role="alert">
              Không thể cập nhật trạng thái Strategic:{" "}
              {getApiErrorMessage(strategicStatusMutation.error)}
            </p>
          ) : null}

          <div className="grid gap-3 border-t border-[#edf0ee] pt-3 text-xs sm:grid-cols-2 md:grid-cols-4">
            <Row icon={Mail} label="Email" value={customer.email} />
            <Row icon={Phone} label="Điện thoại" value={customer.phone ?? "—"} />
            <Row icon={Building2} label="Công ty" value={customer.companyName ?? "—"} />
            <Row icon={UserRound} label="Chức danh" value={customer.jobTitle ?? "—"} />
            <Row icon={UserRound} label="Customer ID" value={<span className="font-mono text-xs">{customer.id}</span>} />
          </div>
        </CardContent>
      </Card>

      {/* Interactive Tabs Navigation (Consistent Enterprise UI) */}
      <div
        role="tablist"
        aria-label="Customer Intelligence Tabs"
        className="flex flex-wrap items-center gap-1.5 border-b border-[#e2e8e4] pb-px text-sm"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "360"}
          data-testid="tab-customer-360"
          onClick={() => setActiveTab("360")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 font-bold transition-colors ${
            activeTab === "360"
              ? "border-[var(--app-accent)] text-[var(--app-accent)]"
              : "border-transparent text-gray-500 hover:text-gray-900"
          }`}
        >
          <BrainCircuit className="size-4" />
          AI Customer 360 (WF05)
          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
            AI
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "conversations"}
          data-testid="tab-customer-conversations"
          onClick={() => setActiveTab("conversations")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 font-bold transition-colors ${
            activeTab === "conversations"
              ? "border-[var(--app-accent)] text-[var(--app-accent)]"
              : "border-transparent text-gray-500 hover:text-gray-900"
          }`}
        >
          <FileText className="size-4" />
          AI conversation summaries (WF09)
          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
            AI
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "feedback"}
          data-testid="tab-customer-feedback"
          onClick={() => setActiveTab("feedback")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 font-bold transition-colors ${
            activeTab === "feedback"
              ? "border-[var(--app-accent)] text-[var(--app-accent)]"
              : "border-transparent text-gray-500 hover:text-gray-900"
          }`}
        >
          <MessageSquare className="size-4" />
          Customer feedback & CSAT (WF14)
          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
            AI
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "overview"}
          data-testid="tab-customer-overview"
          onClick={() => setActiveTab("overview")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 font-bold transition-colors ${
            activeTab === "overview"
              ? "border-[var(--app-accent)] text-[var(--app-accent)]"
              : "border-transparent text-gray-500 hover:text-gray-900"
          }`}
        >
          <UserRound className="size-4" />
          Hồ sơ, Phân khúc &amp; Sức khỏe
        </button>
      </div>

      {/* Tab Panels */}
      {activeTab === "360" && (
        <section aria-label="AI Customer 360 Panel">
          <Customer360Tab customerId={customer.id} />
        </section>
      )}

      {activeTab === "conversations" && (
        <section aria-label="Customer Conversations Panel">
          <CustomerConversationsTab customerId={customer.id} />
        </section>
      )}

      {activeTab === "feedback" && (
        <section aria-label="Customer Feedback Panel">
          <CustomerFeedbackTab
            customerId={customer.id}
            customerEmail={customer.email}
          />
        </section>
      )}

      {activeTab === "overview" && (
        <section aria-label="Customer Profile and Segments Panel" className="space-y-6">
          <Card>
            <CardContent className="space-y-5 p-5">
              <h3 className="font-bold text-[#17221c]">Organization & contact details</h3>
              <div className="grid gap-4 border-t border-[#edf0ee] pt-4 sm:grid-cols-2">
                <Row icon={Mail} label="Email" value={customer.email} />
                <Row icon={Phone} label="Điện thoại" value={customer.phone ?? "—"} />
                <Row icon={UserRound} label="Chức danh" value={customer.jobTitle ?? "—"} />
                <Row icon={Building2} label="Công ty" value={customer.companyName ?? "—"} />
                <Row
                  icon={Globe}
                  label="Website"
                  value={
                    customer.companyWebsite ? (
                      <a
                        href={customer.companyWebsite}
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-2 text-[var(--app-accent)]"
                      >
                        {customer.companyWebsite}
                      </a>
                    ) : (
                      "—"
                    )
                  }
                />
                <Row icon={Users} label="Quy mô công ty" value={customer.companySize ? `${customer.companySize} nhân viên` : "—"} />
                <Row icon={Users} label="Ngành nghề" value={customer.industry ?? "—"} />
                <Row icon={UserRound} label="Người tạo" value={customer.creator?.name ?? customer.createdBy} />
              </div>

              {customer.notes ? (
                <div className="border-t border-[#edf0ee] pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Ghi chú
                  </p>
                  <p className="mt-1 text-sm break-words text-[#17221c]">
                    {customer.notes}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-5">
              <h3 className="font-bold text-[#17221c]">Converted leads</h3>

              {customer.convertedLeads?.length ? (
                <ul className="space-y-2">
                  {customer.convertedLeads.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e2e8e4] bg-[var(--app-canvas)] px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#17221c]">
                          {[item.firstName, item.lastName].filter(Boolean).join(" ")}
                        </p>
                        <p className="break-all text-xs text-gray-500">
                          {item.email} · Lead ID {item.id.slice(0, 8)}
                        </p>
                      </div>
                      <Badge tone="neutral">{item.status}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-gray-500">
                  This customer is not linked to a lead.
                </p>
              )}
            </CardContent>
          </Card>

          <div className="space-y-3">
            <h3 className="font-bold text-[#17221c]">
              Current customer segments ({customer.segmentCount})
            </h3>

            {customer.customerSegments?.length ? (
              <ul className="space-y-3">
                {customer.customerSegments.map((membership) => (
                  <li key={membership.segmentId}>
                    <SegmentMembershipCard membership={membership} />
                  </li>
                ))}
              </ul>
            ) : (
              <Card>
                <CardContent className="px-5 py-8 text-center">
                  <p className="text-sm text-gray-500">
                    This customer is not assigned to a segment. Run a segment evaluation to assign it.
                  </p>
                  <Button asChild variant="outline" className="mt-3">
                    <Link href="/segments">Mở Segments</Link>
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>

          {/* WF06 - Churn Risk Monitoring History */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldAlert className="size-4 text-[var(--app-accent)]" />
            <h3 className="font-bold text-[#17221c]">
              Churn risk history — Monitoring (WF06) (
              {churnAssessments.length})
            </h3>
            {churnWorkflow ? (
              <Badge
                tone={
                  churnWorkflow.status === "SUCCESS"
                    ? "success"
                    : churnWorkflowFailed
                      ? "danger"
                      : churnWorkflowActive
                        ? "info"
                        : "neutral"
                }
              >
                {churnWorkflowActive ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : churnWorkflow.status === "SUCCESS" ? (
                  <CheckCircle2 className="size-3" />
                ) : null}
                {churnWorkflow.status}
              </Badge>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">Canonical Backend Policy</Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRefreshChurn}
              disabled={churnWorkflowQuery.isFetching || churnQuery.isFetching}
            >
              <RefreshCw
                className={
                  churnWorkflowQuery.isFetching || churnQuery.isFetching
                    ? "animate-spin"
                    : undefined
                }
              />
              Refresh
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => triggerChurnMutation.mutate()}
              disabled={triggerChurnMutation.isPending || churnWorkflowActive}
            >
              {triggerChurnMutation.isPending || churnWorkflowActive ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Play />
              )}
              {triggerChurnMutation.isPending
                ? "Starting WF06…"
                : churnWorkflowActive
                  ? "WF06 Running…"
                  : "Run WF06"}
            </Button>
          </div>
        </div>

        {churnTriggerError ? (
          <Card className="border-red-200 bg-red-50/70">
            <CardContent className="p-3 text-xs text-red-700" role="alert">
              {churnTriggerError}
            </CardContent>
          </Card>
        ) : null}

        {churnWorkflowFailed ? (
          <Card className="border-red-200 bg-red-50/70">
            <CardContent className="p-3 text-xs text-red-700" role="alert">
              {churnWorkflow?.errorMessage ||
                "WF06 execution failed. Check workflow logs and retry."}
            </CardContent>
          </Card>
        ) : null}

        {churnPollingTimedOut && churnWorkflowActive ? (
          <Card className="border-amber-200 bg-amber-50/70">
            <CardContent className="p-3 text-xs text-amber-800">
              WF06 is still processing. Auto-polling paused — click Refresh to
              check the latest status.
            </CardContent>
          </Card>
        ) : null}

        {churnWorkflow && churnWorkflow.status === "SUCCESS" ? (
          <Card className="border-emerald-200 bg-emerald-50/50">
            <CardContent className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs text-emerald-900">
              <span>
                Latest WF06 run completed
                {churnWorkflow.finishedAt
                  ? ` at ${formatDateTime(churnWorkflow.finishedAt)}`
                  : ""}
                .
              </span>
              {churnWorkflow.retentionTaskCreated ? (
                <Badge tone="warning">
                  Retention task created
                  {churnWorkflow.retentionTask?.priority
                    ? ` · ${churnWorkflow.retentionTask.priority}`
                    : ""}
                </Badge>
              ) : (
                <Badge tone="neutral">
                  No retention task created (gate did not pass)
                </Badge>
              )}
            </CardContent>
          </Card>
        ) : null}

        {churnQuery.isLoading ? (
          <Card>
            <CardContent className="flex items-center gap-2 p-5 text-sm text-gray-500">
              <Loader2 className="size-4 animate-spin text-[var(--app-accent)]" />
              Đang tải lịch sử đánh giá churn…
            </CardContent>
          </Card>
        ) : churnAssessments.length > 0 ? (
          <ul className="space-y-3">
            {churnAssessments.map((assessment) => (
              <li key={assessment.id}>
                <ChurnAssessmentCard assessment={assessment} />
              </li>
            ))}
          </ul>
        ) : (
          <Card>
            <CardContent className="px-5 py-6 text-center text-sm text-gray-500">
              Chưa có bản ghi đánh giá rủi ro rời bỏ (Churn Assessment) nào cho
              khách hàng này. Khi workflow WF06 chạy định kỳ, điểm rủi ro (0–100
              hoặc INSUFFICIENT_DATA) và bằng chứng tương tác sẽ hiển thị tại
              đây.
            </CardContent>
          </Card>
        )}
      </div>

      {/* WF15 - Strategic Account Health Snapshots */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="size-4 text-[var(--app-accent)]" />
            <h3 className="font-bold text-[#17221c]">
              Strategic account health (WF15) (
              {healthSnapshots.length})
            </h3>
          </div>
          <Badge tone={customer.isStrategic ? "warning" : "neutral"}>
            {customer.isStrategic
              ? "Strategic Cohort (30/25/25/20)"
              : "Standard Account"}
          </Badge>
        </div>

        {healthQuery.isLoading ? (
          <Card>
            <CardContent className="flex items-center gap-2 p-5 text-sm text-gray-500">
              <Loader2 className="size-4 animate-spin text-[var(--app-accent)]" />
              Đang tải lịch sử Account Health…
            </CardContent>
          </Card>
        ) : healthQuery.isError ? (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
              <p className="text-sm text-red-600" role="alert">
                Không tải được lịch sử Account Health:{" "}
                {getApiErrorMessage(healthQuery.error)}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void healthQuery.refetch()}
              >
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : healthSnapshots.length > 0 ? (
          <ul className="space-y-3">
            {healthSnapshots.map((snapshot) => (
              <li key={snapshot.id}>
                <HealthSnapshotCard snapshot={snapshot} />
              </li>
            ))}
          </ul>
        ) : (
          <Card>
            <CardContent className="px-5 py-6 text-center text-sm text-gray-500">
              {customer.isStrategic
                ? "This strategic account has no health snapshot yet. WF15 creates snapshots during its weekly scan."
                : "This account is not marked as strategic. WF15 evaluates accounts with isStrategic = true."}
            </CardContent>
          </Card>
        )}
      </div>

      {/* WF13 - Customer Contracts & Renewal Management */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="size-4 text-[var(--app-accent)]" />
            <h3 className="font-bold text-[#17221c]">
              Hợp đồng &amp; Gia hạn — Renewal Management (WF13) (
              {contracts.length})
            </h3>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link
              href={`/renewals?customerId=${encodeURIComponent(customer.id)}`}
            >
              Mở Contract Renewals Workbench
            </Link>
          </Button>
        </div>

        {contractsQuery.isLoading ? (
          <Card>
            <CardContent className="flex items-center gap-2 p-5 text-sm text-gray-500">
              <Loader2 className="size-4 animate-spin text-[var(--app-accent)]" />
              Đang tải danh sách hợp đồng…
            </CardContent>
          </Card>
        ) : contracts.length > 0 ? (
          <ul className="space-y-3">
            {contracts.map((contract) => (
              <li key={contract.id}>
                <CustomerContractCard contract={contract} />
              </li>
            ))}
          </ul>
        ) : (
          <Card>
            <CardContent className="px-5 py-6 text-center">
              <p className="text-sm text-gray-500">
                This customer has no registered contracts yet.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-3">
                <Link
                  href={`/renewals?customerId=${encodeURIComponent(customer.id)}`}
                >
                  Create contract
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
        </section>
      )}
    </div>
  );
}

export function CustomerDetailPanel() {
  const params = useParams<{ id: string }>();
  const customerId = params.id;

  const query = useQuery({
    queryKey: ["customers", customerId],
    queryFn: () => getCustomer(customerId),
    enabled: Boolean(customerId),
  });

  if (query.isLoading) {
    return (
      <div
        className="flex items-center justify-center gap-3 py-16 text-sm text-gray-500"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="size-5 animate-spin text-[var(--app-accent)]" />
        Đang tải khách hàng…
      </div>
    );
  }

  if (query.isError) {
    return (
      <div
        className="flex flex-col items-center gap-3 py-16 text-center"
        role="alert"
      >
        <div className="rounded-xl bg-red-50 p-3 text-red-600">
          <TriangleAlert className="size-5" />
        </div>
        <div>
          <p className="font-semibold text-[#17221c]">
            Unable to load customer
          </p>
          <p className="mt-1 max-w-md text-sm text-gray-500">
            {getApiErrorMessage(query.error)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => query.refetch()}>
            <RefreshCw />
            Retry
          </Button>
          <Button asChild variant="ghost">
            <Link href="/customers">
              <ArrowLeft />
              Danh sách
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!query.data) {
    return (
      <div className="py-16 text-center text-sm text-gray-500">
        No customer data available.
      </div>
    );
  }

  return <CustomerDetailView key={query.data.id} customer={query.data} />;
}
