"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { useOptionalAuth } from "@/components/providers/AuthProvider";
import { getApiErrorMessage } from "@/services/api-client";
import {
  activateSegment,
  createSegmentWorkflowIdempotencyKey,
  deactivateSegment,
  deleteSegment,
  evaluateCustomer,
  evaluateSegmentCustomers,
  getSegment,
  getSegmentCustomers,
  getSegmentWorkflowSummary,
  triggerSegmentWorkflow,
} from "@/services/segment.service";
import { ConfirmDialog } from "@/components/segments/ConfirmDialog";
import { CustomerSegmentTable } from "@/components/segments/CustomerSegmentTable";
import { EvaluateCustomerDialog } from "@/components/segments/EvaluateCustomerDialog";
import { EvaluateResultList } from "@/components/segments/EvaluateResult";
import { SegmentDetail } from "@/components/segments/SegmentDetail";
import { SegmentWorkflowSummaryCard } from "@/components/segments/SegmentWorkflowSummaryCard";
import {
  ErrorState,
  LoadingState,
  Notice,
} from "@/components/segments/States";
import {
  evaluatePollingInterval,
  isWorkflowRunActive,
  MAX_POLL_ATTEMPTS,
  POLL_INTERVAL_MS,
} from "@/lib/workflow-polling";
import type {
  SegmentAssignmentType,
  SegmentEvaluationResult,
} from "@/types/segment";

export default function SegmentDetailPage() {
  const params = useParams<{ id: string }>();
  const segmentId = params.id;
  const router = useRouter();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState("");
  const [assignmentFilter, setAssignmentFilter] = React.useState<
    "ALL" | SegmentAssignmentType
  >("ALL");
  const [page, setPage] = React.useState(1);
  const [notice, setNotice] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);
  const [confirmAction, setConfirmAction] = React.useState<
    "activate" | "deactivate" | "delete" | null
  >(null);
  const [isEvaluateOpen, setEvaluateOpen] = React.useState(false);
  const [evaluationResults, setEvaluationResults] = React.useState<
    SegmentEvaluationResult[]
  >([]);
  const wf07PollAttemptsRef = React.useRef(0);
  const wf07PendingKeyRef = React.useRef<string | null>(null);
  const lastWf07StatusRef = React.useRef<string | null>(null);
  const [wf07PollingTimedOut, setWf07PollingTimedOut] = React.useState(false);
  const [wf07TriggerError, setWf07TriggerError] = React.useState<string | null>(
    null,
  );

  const auth = useOptionalAuth();
  const user = auth?.user;
  const segmentQuery = useQuery({
    queryKey: ["segments", segmentId],
    queryFn: () => getSegment(segmentId),
    enabled: Boolean(segmentId),
  });

  const canAccessWf07 =
    Boolean(segmentQuery.data) &&
    Boolean(user) &&
    !auth?.isLoading &&
    (user.role !== "SALES" || segmentQuery.data.createdBy === user.id);

  const wf07SummaryQuery = useQuery({
    queryKey: ["segments", segmentId, "wf07-summary"],
    queryFn: () => getSegmentWorkflowSummary(segmentId),
    enabled: Boolean(segmentId) && canAccessWf07,
    refetchInterval: (query) => {
      const result = evaluatePollingInterval({
        queryStatus: query.state.status,
        workflowStatus: query.state.data?.status,
        isActive: isWorkflowRunActive,
        pollAttempts: wf07PollAttemptsRef.current,
        maxAttempts: MAX_POLL_ATTEMPTS,
        intervalMs: POLL_INTERVAL_MS,
      });
      wf07PollAttemptsRef.current = result.nextAttempts;
      if (result.timedOut) {
        setTimeout(() => setWf07PollingTimedOut(true), 0);
      }
      return result.nextInterval;
    },
  });

  React.useEffect(() => {
    const nextStatus = wf07SummaryQuery.data?.status ?? null;
    const prevStatus = lastWf07StatusRef.current;
    lastWf07StatusRef.current = nextStatus;
    if (
      prevStatus &&
      isWorkflowRunActive(prevStatus) &&
      nextStatus &&
      !isWorkflowRunActive(nextStatus)
    ) {
      void queryClient.invalidateQueries({ queryKey: ["segments", segmentId] });
      void queryClient.invalidateQueries({
        queryKey: ["segments", segmentId, "customers"],
      });
    }
  }, [wf07SummaryQuery.data?.status, queryClient, segmentId]);

  const wf07TriggerMutation = useMutation({
    mutationFn: () => {
      if (!wf07PendingKeyRef.current) {
        wf07PendingKeyRef.current = createSegmentWorkflowIdempotencyKey();
      }
      return triggerSegmentWorkflow(segmentId, wf07PendingKeyRef.current);
    },
    onMutate: () => {
      setWf07TriggerError(null);
    },
    onSuccess: () => {
      wf07PendingKeyRef.current = null;
      wf07PollAttemptsRef.current = 0;
      setWf07PollingTimedOut(false);
      setWf07TriggerError(null);
      void queryClient.invalidateQueries({
        queryKey: ["segments", segmentId, "wf07-summary"],
      });
    },
    onError: (err: unknown) => {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 400 || status === 409) {
        wf07PendingKeyRef.current = null;
      }
      setWf07TriggerError(
        getApiErrorMessage(err) || "Unable to trigger WF07 workflow.",
      );
    },
  });

  const handleRefreshWf07 = () => {
    wf07PollAttemptsRef.current = 0;
    setWf07PollingTimedOut(false);
    void wf07SummaryQuery.refetch();
    void customersQuery.refetch();
  };

  // `GET /segments/:id/customers` only whitelists page/limit/search/isActive,
  // so the assignment type filter is applied on the returned rows.
  const customerParams = React.useMemo(
    () => ({
      page,
      limit: 10,
      search: search.trim() || undefined,
    }),
    [page, search],
  );

  const customersQuery = useQuery({
    queryKey: ["segments", segmentId, "customers", customerParams],
    queryFn: () => getSegmentCustomers(segmentId, customerParams),
    enabled: Boolean(segmentId),
  });

  const invalidateSegmentQueries = () =>
    queryClient.invalidateQueries({ queryKey: ["segments"] });

  const toggleMutation = useMutation({
    mutationFn: (nextState: boolean) =>
      nextState ? activateSegment(segmentId) : deactivateSegment(segmentId),
    onSuccess: async (segment) => {
      await invalidateSegmentQueries();
      setNotice({
        tone: "success",
        message: `Segment '${segment.name}' is now ${
          segment.isActive ? "ACTIVE" : "INACTIVE"
        }.`,
      });
      setConfirmAction(null);
    },
    onError: (error) => {
      setNotice({ tone: "danger", message: getApiErrorMessage(error) });
      setConfirmAction(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteSegment(segmentId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["segments"] });
      router.push("/segments");
      router.refresh();
    },
    onError: (error) => {
      setNotice({ tone: "danger", message: getApiErrorMessage(error) });
      setConfirmAction(null);
    },
  });

  const evaluateMutation = useMutation({
    mutationFn: ({
      customerIds,
      assignmentType,
    }: {
      customerIds: string[];
      assignmentType: SegmentAssignmentType;
    }) =>
      Promise.all(
        customerIds.map((customerId) =>
          evaluateCustomer(segmentId, { customerId, assignmentType }),
        ),
      ),
    onSuccess: async (results) => {
      setEvaluationResults(results);
      await invalidateSegmentQueries();
      setNotice({
        tone: "success",
        message: `Evaluated ${results.length} customer(s) against this segment.`,
      });
    },
  });

  const evaluateAllMutation = useMutation({
    mutationFn: (assignmentType: SegmentAssignmentType) =>
      evaluateSegmentCustomers(segmentId, { assignmentType }),
    onSuccess: async (response) => {
      await invalidateSegmentQueries();
      setNotice({
        tone: "success",
        message:
          response.message ||
          (response.status === "PROCESSING"
            ? `Đã gửi yêu cầu phân khúc AI cho ${response.total} khách hàng. Hệ thống đang xử lý ngầm qua workflow.`
            : `Đã quét toàn bộ: ${response.matched}/${response.total} khách hàng phù hợp và đã được thêm vào phân khúc!`),
      });
      if (response.status !== "PROCESSING") {
        setEvaluateOpen(false);
      }
    },
    onError: (error) => {
      setNotice({ tone: "danger", message: getApiErrorMessage(error) });
    },
  });

  if (segmentQuery.isLoading) {
    return <LoadingState label="Loading segment…" />;
  }

  if (segmentQuery.isError) {
    return (
      <ErrorState
        message={getApiErrorMessage(segmentQuery.error)}
        onRetry={() => segmentQuery.refetch()}
      />
    );
  }

  const segment = segmentQuery.data;

  if (!segment) {
    return (
      <EmptySegment
        onBack={() => router.push("/segments")}
      />
    );
  }

  return (
    <div className="space-y-6">
      <nav className="text-sm text-gray-500">
        <Link href="/segments" className="font-medium hover:text-[#173b2b]">
          Segments
        </Link>
        <span className="mx-2">/</span>
        <span className="text-[#17221c]">{segment.name}</span>
      </nav>

      {notice ? <Notice tone={notice.tone}>{notice.message}</Notice> : null}

      <SegmentDetail
        segment={segment}
        customerCount={
          segmentQuery.data?.customerCount ?? customersQuery.data?.meta?.total
        }
        isMutating={toggleMutation.isPending || deleteMutation.isPending}
        isWorkflowRunning={
          wf07TriggerMutation.isPending ||
          isWorkflowRunActive(wf07SummaryQuery.data?.status)
        }
        onEdit={() => router.push(`/segments/${segmentId}/edit`)}
        onToggle={() =>
          setConfirmAction(segment.isActive ? "deactivate" : "activate")
        }
        onDelete={() => setConfirmAction("delete")}
        onEvaluate={() => setEvaluateOpen(true)}
        onRunWorkflow={canAccessWf07 ? () => wf07TriggerMutation.mutate() : undefined}
      />

      {canAccessWf07 ? (
        <SegmentWorkflowSummaryCard
          isActiveSegment={segment.isActive}
          workflowData={wf07SummaryQuery.data}
          isLoading={wf07SummaryQuery.isLoading}
          isFetching={wf07SummaryQuery.isFetching}
          isError={wf07SummaryQuery.isError}
          errorMessage={
          wf07SummaryQuery.isError
            ? getApiErrorMessage(wf07SummaryQuery.error)
            : null
        }
        triggerError={wf07TriggerError}
        isTriggering={wf07TriggerMutation.isPending}
        isPollingTimedOut={wf07PollingTimedOut}
        onRun={() => wf07TriggerMutation.mutate()}
        onRefresh={handleRefreshWf07}
        />
      ) : null}

      {evaluationResults.length > 0 ? (
        <div className="space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500">
            Latest evaluation result
          </h3>
          <EvaluateResultList
            results={evaluationResults}
            segmentNames={{ [segment.id]: segment.name }}
          />
        </div>
      ) : null}

      <CustomerSegmentTable
        assignments={customersQuery.data?.data ?? []}
        meta={customersQuery.data?.meta}
        isLoading={customersQuery.isLoading}
        error={
          customersQuery.isError
            ? getApiErrorMessage(customersQuery.error)
            : null
        }
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        assignmentFilter={assignmentFilter}
        onAssignmentFilterChange={(value) => {
          setAssignmentFilter(value);
          setPage(1);
        }}
        page={page}
        onPageChange={setPage}
        onRetry={() => customersQuery.refetch()}
      />

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction === "delete"
            ? "Delete segment"
            : confirmAction === "activate"
              ? "Activate segment"
              : "Deactivate segment"
        }
        description={`Segment '${segment.name}'`}
        confirmLabel={
          confirmAction === "delete"
            ? "Delete"
            : confirmAction === "activate"
              ? "Activate"
              : "Deactivate"
        }
        destructive={confirmAction === "delete"}
        pending={toggleMutation.isPending || deleteMutation.isPending}
        onConfirm={() => {
          if (confirmAction === "delete") {
            deleteMutation.mutate();
            return;
          }
          toggleMutation.mutate(confirmAction === "activate");
        }}
        onClose={() => setConfirmAction(null)}
      />

      {isEvaluateOpen ? (
        <EvaluateCustomerDialog
          open
          onClose={() => setEvaluateOpen(false)}
          segments={[segment]}
          initialSegmentId={segmentId}
          isEvaluating={
            evaluateMutation.isPending || evaluateAllMutation.isPending
          }
          onEvaluate={async ({ customerIds, assignmentType }) => {
            try {
              return await evaluateMutation.mutateAsync({
                customerIds,
                assignmentType,
              });
            } catch (error) {
              throw new Error(getApiErrorMessage(error));
            }
          }}
          onEvaluateAll={async (assignmentType) => {
            return await evaluateAllMutation.mutateAsync(assignmentType);
          }}
        />
      ) : null}
    </div>
  );
}

function EmptySegment({ onBack }: { onBack: () => void }) {
  return (
    <div className="rounded-2xl border border-[#e2e8e4] bg-white px-5 py-14 text-center">
      <p className="font-semibold text-[#17221c]">Segment not found</p>
      <button
        type="button"
        onClick={onBack}
        className="mt-3 text-sm font-semibold text-[#173b2b] underline"
      >
        Back to segments
      </button>
    </div>
  );
}