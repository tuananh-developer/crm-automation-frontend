"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, BrainCircuit, FileSearch, ShieldCheck } from "lucide-react";
import { leadService } from "@/services/lead.service";
import { getCustomers } from "@/services/customer.service";
import { getApiErrorMessage } from "@/services/api-client";
import { getReviewTask } from "@/services/review.service";
import { createIdempotencyKey, t12WorkflowService } from "@/services/t12-workflow.service";
import type {
  NextBestActionRecommendation,
  NextBestActionReviewDecision,
} from "@/types/t12-workflows";
import {
  getNextBestActionStatusPollingInterval,
  isNextBestActionWorkflowTerminal,
  NEXT_BEST_ACTION_STATUS_POLL_TIMEOUT_MS,
} from "@/lib/next-best-action-run";
import { PageHeading, PageHeadingMetric } from "@/components/workspace/PageHeading";
import styles from "@/components/workspace/workspace.module.css";

const actionNames: Record<string, string> = {
  REVIEW_LEAD_PROFILE: "Review profile completeness",
  SCHEDULE_DISCOVERY_CALL: "Recommend a discovery call",
  PREPARE_FOLLOW_UP: "Prepare a follow-up",
  REQUEST_HUMAN_REVIEW: "Request human review",
  REVIEW_ACCOUNT_CONTEXT: "Review account context",
};

const recommendationStatusLabels: Record<string, string> = {
  RECOMMENDED: "recommended",
  PENDING_APPROVAL: "pending approval",
  APPROVED: "approved for manual follow-up",
  REJECTED: "rejected by reviewer",
  MODIFICATION_REQUESTED: "changes requested",
  REVIEWED: "reviewed",
};

const reviewDecisionLabels: Record<string, string> = {
  APPROVE: "Approved",
  REJECT: "Rejected",
  MODIFY: "Changes requested",
};

function getHumanReviewOutcome(decision: string): string {
  switch (decision) {
    case "APPROVE":
      return "The recommendation set is approved for manual follow-up. No CRM action was executed automatically.";
    case "REJECT":
      return "The recommendation set was rejected. No CRM action was executed.";
    case "MODIFY":
      return "The reviewer requested changes. The saved AI recommendation was not rewritten or re-run automatically.";
    default:
      return "The human review decision has been recorded.";
  }
}

export default function NextBestActionsPage() {
  const [entityType, setEntityType] = useState<"Lead" | "Customer">("Lead");
  const [entityId, setEntityId] = useState("");
  const [acceptedRun, setAcceptedRun] = useState<{
    workflowRunId: string;
    status: string;
    entityType: "Lead" | "Customer";
    requestedAt: number;
  } | null>(null);
  const [recommendationInput, setRecommendationInput] = useState("");
  const [lookupId, setLookupId] = useState("");
  const [workflowPollingTimedOut, setWorkflowPollingTimedOut] = useState(false);
  const [customerReviewDecision, setCustomerReviewDecision] =
    useState<NextBestActionReviewDecision | null>(null);
  const [customerReviewComment, setCustomerReviewComment] = useState("");
  const [customerReviewError, setCustomerReviewError] = useState<string | null>(null);
  const leadsQuery = useQuery({
    queryKey: ["leads", "next-best-action"],
    queryFn: () => leadService.getLeads({ limit: 100, page: 1 }),
    enabled: entityType === "Lead",
  });
  const customersQuery = useQuery({
    queryKey: ["customers", "next-best-action"],
    queryFn: () => getCustomers({ limit: 100, page: 1 }),
    enabled: entityType === "Customer",
  });
  const workflowStatusQuery = useQuery({
    queryKey: ["next-best-action-request-status", acceptedRun?.workflowRunId],
    queryFn: () => {
      if (!acceptedRun) {
        throw new Error("A workflow run ID is required.");
      }
      return t12WorkflowService.getNextBestActionRequestStatus(
        acceptedRun.workflowRunId,
      );
    },
    enabled: Boolean(acceptedRun),
    retry: 2,
    refetchInterval: (query) =>
      getNextBestActionStatusPollingInterval({
        queryStatus: query.state.status,
        workflowStatus: query.state.data?.status ?? acceptedRun?.status,
        timedOut: workflowPollingTimedOut,
      }),
  });

  const workflowRunStatus = workflowStatusQuery.data;
  const automaticRecommendationId = workflowRunStatus?.recommendationId ?? null;
  const reviewTaskQuery = useQuery({
    queryKey: ["next-best-action-review-task", workflowRunStatus?.reviewTaskId],
    queryFn: () => {
      if (!workflowRunStatus?.reviewTaskId) {
        throw new Error("A review task ID is required.");
      }
      return getReviewTask(workflowRunStatus.reviewTaskId);
    },
    enabled: Boolean(workflowRunStatus?.reviewTaskId),
    retry: false,
  });
  const reviewTask = reviewTaskQuery.data ?? null;
  const activeRecommendationId = lookupId || automaticRecommendationId;
  const recommendationQuery = useQuery({
    queryKey: ["next-best-action-recommendation", activeRecommendationId],
    queryFn: () => {
      if (!activeRecommendationId) {
        throw new Error("A recommendation ID is required.");
      }
      return t12WorkflowService.getNextBestAction(activeRecommendationId);
    },
    enabled: Boolean(activeRecommendationId),
    retry: false,
  });

  const entityOptions = useMemo(() => {
    if (entityType === "Lead") {
      return (leadsQuery.data?.data ?? []).map((lead) => ({
        id: lead.id,
        label: `${[lead.firstName, lead.lastName].filter(Boolean).join(" ")} / ${lead.companyName || lead.email}`,
      }));
    }
    return (customersQuery.data?.data ?? []).map((customer) => ({
      id: customer.id,
      label: `${customer.name} / ${customer.companyName || customer.email}`,
    }));
  }, [entityType, leadsQuery.data?.data, customersQuery.data?.data]);

  const requestMutation = useMutation({
    mutationFn: (input: {
      entityType: "Lead" | "Customer";
      entityId: string;
      requestedAt: number;
    }) =>
      t12WorkflowService.requestNextBestAction(
        { entityType: input.entityType, entityId: input.entityId },
        createIdempotencyKey(),
      ),
    onSuccess: (result, input) => {
      setWorkflowPollingTimedOut(false);
      setAcceptedRun({
        workflowRunId: result.workflowRunId,
        status: result.status,
        entityType: input.entityType,
        requestedAt: input.requestedAt,
      });
    },
  });

  const recommendation = recommendationQuery.data as NextBestActionRecommendation | undefined;
  const workflowStatus = workflowRunStatus?.status ?? acceptedRun?.status;
  const customerReviewMutation = useMutation({
    mutationFn: (input: {
      decision: NextBestActionReviewDecision;
      reviewComment?: string;
    }) => {
      if (!acceptedRun) {
        throw new Error("A workflow run is required to resolve Customer review.");
      }
      return t12WorkflowService.resolveCustomerNextBestActionReview(
        acceptedRun.workflowRunId,
        input,
      );
    },
    onSuccess: async () => {
      setCustomerReviewDecision(null);
      setCustomerReviewComment("");
      setCustomerReviewError(null);
      await Promise.all([
        workflowStatusQuery.refetch(),
        recommendationQuery.refetch(),
      ]);
    },
  });
  const isCustomerReviewReady =
    acceptedRun?.entityType === "Customer" &&
    workflowStatus === "PARTIAL" &&
    !workflowRunStatus?.reviewTaskId &&
    recommendation?.status === "PENDING_APPROVAL";

  const submitCustomerReview = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!customerReviewDecision) {
      setCustomerReviewError("Select a review decision before submitting.");
      return;
    }
    const reviewComment = customerReviewComment.trim();
    if (customerReviewDecision !== "APPROVE" && !reviewComment) {
      setCustomerReviewError("A reviewer note is required for REJECT and MODIFY.");
      return;
    }
    setCustomerReviewError(null);
    customerReviewMutation.mutate({
      decision: customerReviewDecision,
      reviewComment: reviewComment || undefined,
    });
  };

  useEffect(() => {
    if (
      !acceptedRun ||
      isNextBestActionWorkflowTerminal(workflowStatus) ||
      workflowStatusQuery.isError
    ) {
      return;
    }

    const remainingMs = Math.max(
      0,
      acceptedRun.requestedAt +
        NEXT_BEST_ACTION_STATUS_POLL_TIMEOUT_MS -
        Date.now(),
    );
    const timeoutId = window.setTimeout(
      () => setWorkflowPollingTimedOut(true),
      remainingMs,
    );

    return () => window.clearTimeout(timeoutId);
  }, [acceptedRun, workflowStatus, workflowStatusQuery.isError]);

  const submitRequest = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!entityId) return;
    setAcceptedRun(null);
    setWorkflowPollingTimedOut(false);
    setLookupId("");
    setRecommendationInput("");
    setCustomerReviewDecision(null);
    setCustomerReviewComment("");
    setCustomerReviewError(null);
    requestMutation.mutate({
      entityType,
      entityId,
      requestedAt: Date.now(),
    });
  };

  const submitLookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLookupId(recommendationInput.trim());
  };

  return (
    <>

      <main id="main-content" tabIndex={-1} className={styles.screen}>
        <PageHeading
          eyebrow="WORKFLOWS / DECISION SUPPORT"
          title="Find the next best action."
          description="Review recommendations against CRM evidence. Keep every consequential action under human control."
        >
          <PageHeadingMetric label="Control model" value="Human" note="approval remains explicit" />
        </PageHeading>

        <div className={styles.twoColumn}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2 className={styles.panelTitle}>Request an analysis</h2>
                <p className={styles.panelHint}>A request is scoped to exactly one record.</p>
              </div>
              <BrainCircuit size={20} />
            </div>
            <form className={styles.panelBody} onSubmit={submitRequest}>
              <div className={styles.fieldStack}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Record type</span>
                  <select
                    className={styles.selectInput}
                    value={entityType}
                    disabled={requestMutation.isPending}
                    onChange={(event) => {
                      setEntityType(event.target.value as "Lead" | "Customer");
                      setEntityId("");
                      setAcceptedRun(null);
                      setWorkflowPollingTimedOut(false);
                      setLookupId("");
                      setRecommendationInput("");
                    }}
                  >
                    <option value="Lead">Lead</option>
                    <option value="Customer">Customer</option>
                  </select>
                </label>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Record</span>
                  <select
                    className={styles.selectInput}
                    value={entityId}
                    disabled={requestMutation.isPending}
                    onChange={(event) => {
                      setEntityId(event.target.value);
                      setAcceptedRun(null);
                      setWorkflowPollingTimedOut(false);
                      setLookupId("");
                      setRecommendationInput("");
                    }}
                    required
                  >
                    <option value="">Choose a {entityType.toLowerCase()}</option>
                    {entityOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                  <span className={styles.fieldHelp}>
                    {entityType === "Lead" ? "Only records visible to your account are returned." : "Only customers in your access scope are returned."}
                  </span>
                </label>
                <button className={styles.primaryButton} type="submit" disabled={!entityId || requestMutation.isPending}>
                  <BrainCircuit size={16} />
                  {requestMutation.isPending ? "Submitting request…" : "Request next best actions"}
                </button>
              </div>
            </form>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2 className={styles.panelTitle}>Workflow receipt</h2>
                <p className={styles.panelHint}>The request ID is returned by the backend immediately.</p>
              </div>
              <span className={styles.status}>202 Accepted</span>
            </div>
            <div className={styles.panelBody}>
              {requestMutation.isError && (
                <div className={styles.errorPanel} role="alert">{getApiErrorMessage(requestMutation.error)}</div>
              )}
              {acceptedRun ? (
                <div className={styles.fieldStack}>
                  <div className={styles.successPanel}>
                    <ShieldCheck size={17} />
                    <span>
                      WF10 request accepted. This page is tracking the workflow and will load the recommendation automatically when it is persisted.
                    </span>
                  </div>
                  <div>
                    <span className={styles.meta}>Workflow run ID</span>
                    <p className={styles.codeText}>{acceptedRun.workflowRunId}</p>
                  </div>
                  <div>
                    <span className={styles.meta}>Workflow status</span>
                    <p className={styles.rowTitle}>
                      {workflowStatus?.toLowerCase().replaceAll("_", " ") ?? "pending"}
                    </p>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => {
                        setWorkflowPollingTimedOut(false);
                        void workflowStatusQuery.refetch();
                      }}
                      disabled={workflowStatusQuery.isFetching}
                    >
                      {workflowStatusQuery.isFetching ? "Refreshing…" : "Refresh status"}
                    </button>
                  </div>
                  {workflowStatusQuery.isError && (
                    <div className={styles.errorPanel} role="alert">
                      Could not refresh WF10 status: {getApiErrorMessage(workflowStatusQuery.error)}
                    </div>
                  )}
                  {workflowStatus === "FAILED" && (
                    <div className={styles.errorPanel} role="alert">
                      WF10 failed: {workflowRunStatus?.errorMessage || "The workflow failed without a returned error message."}
                    </div>
                  )}

                  {!automaticRecommendationId && !isNextBestActionWorkflowTerminal(workflowStatus) && (
                    <p className={styles.loadingState}>
                      WF10 is processing this request. The page will load the recommendation as soon as the backend persists it.
                    </p>
                  )}
                  {workflowStatus === "PARTIAL" && !automaticRecommendationId && (
                    <div className={styles.infoPanel}>
                      WF10 completed its approval workflow, but the backend did not return a recommendation ID. Check the workflow execution logs.
                    </div>
                  )}
                  {workflowStatus === "SUCCESS" && !automaticRecommendationId && (
                    <div className={styles.infoPanel}>
                      WF10 completed without returning a recommendation ID.
                    </div>
                  )}
                  {workflowPollingTimedOut && !isNextBestActionWorkflowTerminal(workflowStatus) && (
                    <div className={styles.infoPanel}>
                      WF10 is still active after 3 minutes. Automatic polling has paused; use Refresh status to check it again.
                    </div>
                  )}
                  {workflowRunStatus?.humanReview && (
                    <div className={styles.infoPanel}>
                      <ShieldCheck size={17} />
                      <span>
                        Review completed:{" "}
                        <strong>
                          {reviewDecisionLabels[workflowRunStatus.humanReview.decision] ??
                            workflowRunStatus.humanReview.decision}
                        </strong>
                        .{" "}
                        {getHumanReviewOutcome(
                          workflowRunStatus.humanReview.decision,
                        )}
                        {workflowRunStatus.humanReview.reviewComment
                          ? ` Reviewer note: ${workflowRunStatus.humanReview.reviewComment}`
                          : ""}
                      </span>
                    </div>
                  )}
                  {acceptedRun.entityType === "Lead" ? (
                    <div className={styles.fieldStack}>
                      {reviewTaskQuery.isFetching && (
                        <p className={styles.loadingState}>Loading the human review task…</p>
                      )}
                      {reviewTaskQuery.isError && (
                        <div className={styles.errorPanel} role="alert">
                          Could not load the ReviewTask: {getApiErrorMessage(reviewTaskQuery.error)}
                        </div>
                      )}
                      {reviewTask && (
                        <>
                          <div className={styles.successPanel}>
                            <ShieldCheck size={17} />
                            <span>
                              Human review task created. Review status:{" "}
                              {reviewTask.status.toLowerCase().replaceAll("_", " ")}.
                            </span>
                          </div>
                          <div>
                            <span className={styles.meta}>ReviewTask ID</span>
                            <p className={styles.codeText}>{reviewTask.id}</p>
                          </div>
                          <Link
                            className={styles.secondaryButton}
                            href={`/review?task=${encodeURIComponent(reviewTask.id)}`}
                          >
                            Open review task
                          </Link>
                        </>
                      )}
                      {workflowRunStatus?.notificationFound === true && (
                        <div className={styles.successPanel}>
                          <ShieldCheck size={17} />
                          <span>The backend confirmed that the Lead owner notification was created.</span>
                        </div>
                      )}
                      {workflowRunStatus?.notificationFound === false && workflowStatus === "PARTIAL" && (
                        <div className={styles.infoPanel}>
                          The workflow completed its approval gate, but no owner notification was confirmed.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className={styles.fieldStack}>
                      {workflowRunStatus?.notificationFound === true && (
                        <div className={styles.successPanel}>
                          <ShieldCheck size={17} />
                          <span>The backend confirmed that the Customer creator notification was created.</span>
                        </div>
                      )}
                      {workflowRunStatus?.notificationFound === false && workflowStatus === "PARTIAL" && (
                        <div className={styles.infoPanel}>
                          The workflow completed its approval gate, but no Customer notification was confirmed.
                        </div>
                      )}
                      {isCustomerReviewReady && (
                        <form className={styles.fieldStack} onSubmit={submitCustomerReview}>
                          <div className={styles.infoPanel}>
                            This Customer recommendation set needs an explicit owner/Admin decision. One decision applies to the whole set; approval authorizes manual follow-up only and does not send messages or schedule meetings.
                          </div>
                          <div className={styles.fieldStack}>
                            <span className={styles.fieldLabel}>Human review decision</span>
                            <div className={styles.lookupForm}>
                              {(["APPROVE", "REJECT", "MODIFY"] as const).map((decision) => (
                                <button
                                  key={decision}
                                  type="button"
                                  aria-pressed={customerReviewDecision === decision}
                                  className={
                                    customerReviewDecision === decision
                                      ? styles.primaryButton
                                      : styles.secondaryButton
                                  }
                                  onClick={() => {
                                    setCustomerReviewDecision(decision);
                                    setCustomerReviewError(null);
                                  }}
                                >
                                  {decision === "APPROVE"
                                    ? "Approve"
                                    : decision === "REJECT"
                                      ? "Reject"
                                      : "Request changes"}
                                </button>
                              ))}
                            </div>
                          </div>
                          <label className={styles.field}>
                            <span className={styles.fieldLabel}>
                              Reviewer note {customerReviewDecision === "APPROVE" ? "(optional)" : "(required)"}
                            </span>
                            <textarea
                              className={styles.textInput}
                              rows={3}
                              value={customerReviewComment}
                              onChange={(event) => setCustomerReviewComment(event.target.value)}
                              placeholder="Explain the decision or requested changes."
                            />
                          </label>
                          {customerReviewError && (
                            <div className={styles.errorPanel} role="alert">
                              {customerReviewError}
                            </div>
                          )}
                          {customerReviewMutation.isError && (
                            <div className={styles.errorPanel} role="alert">
                              {getApiErrorMessage(customerReviewMutation.error)}
                            </div>
                          )}
                          <button
                            type="submit"
                            className={styles.primaryButton}
                            disabled={!customerReviewDecision || customerReviewMutation.isPending}
                          >
                            {customerReviewMutation.isPending
                              ? "Saving decision…"
                              : "Submit human decision"}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className={styles.emptyState}>
                  <FileSearch size={22} />
                  <strong>No analysis requested in this session</strong>
                  <p>Select a record and start WF10. The backend will create the workflow run and dispatch it to n8n.</p>
                </div>
              )}
            </div>
          </section>
        </div>

        <section className={styles.panel} style={{ marginTop: "1.2rem" }}>
          <div className={styles.panelHeader}>
            <div>
              <h2 className={styles.panelTitle}>Recommendation details</h2>
              <p className={styles.panelHint}>
                Recommendations are loaded automatically from the authorized WF10 request status. The ID lookup remains available for older runs.
              </p>
            </div>
          </div>
          <div className={styles.panelBody}>
            <form className={styles.lookupForm} onSubmit={submitLookup}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Recommendation ID (manual fallback)</span>
                <input
                  className={styles.textInput}
                  value={recommendationInput}
                  onChange={(event) => setRecommendationInput(event.target.value)}
                  placeholder="Paste a recommendation UUID"
                  required
                />
              </label>
              <button type="submit" className={styles.secondaryButton} disabled={!recommendationInput.trim() || recommendationQuery.isFetching}>
                <FileSearch size={15} /> Load by ID
              </button>
            </form>
            {automaticRecommendationId && !lookupId && (
              <p className={styles.fieldHelp}>
                Recommendation ID resolved automatically from workflow run {acceptedRun?.workflowRunId}.
              </p>
            )}
            {recommendationQuery.isFetching && <p className={styles.loadingState}>Loading recommendation…</p>}
            {recommendationQuery.isError && <div className={styles.errorPanel} role="alert">{getApiErrorMessage(recommendationQuery.error)}</div>}
            {recommendation && (
              <div className={styles.recommendationResult}>
                <div className={styles.resultTopline}>
                  <div>
                    <span className={styles.meta}>Recommendation / {recommendation.entityType}</span>
                    <h3 className={styles.sectionTitle}>
                      {recommendationStatusLabels[recommendation.status] ??
                        recommendation.status.toLowerCase().replaceAll("_", " ")}
                    </h3>
                  </div>
                  <span className={
                    recommendation.status === "APPROVED"
                      ? styles.statusGreen
                      : recommendation.status === "REJECTED"
                        ? styles.statusAmber
                        : recommendation.status === "MODIFICATION_REQUESTED" ||
                            recommendation.status === "PENDING_APPROVAL"
                          ? styles.statusAmber
                          : styles.statusBlue
                  }>
                    {recommendation.status === "APPROVED"
                      ? "Approved · manual follow-up"
                      : recommendation.status === "REJECTED"
                        ? "Rejected"
                        : recommendation.status === "MODIFICATION_REQUESTED"
                          ? "Changes requested"
                          : recommendation.requiresHumanApproval
                            ? "Human approval required"
                            : "No approval gate"}
                  </span>
                </div>
                {recommendation.status === "APPROVED" && (
                  <div className={styles.infoPanel}>
                    Approved recommendations remain decision support. The owner still performs any follow-up manually; WF10 does not send messages or schedule meetings.
                  </div>
                )}
                {recommendation.status === "REJECTED" && (
                  <div className={styles.infoPanel}>
                    The reviewer rejected this recommendation set. No action was executed.
                  </div>
                )}
                {recommendation.status === "MODIFICATION_REQUESTED" && (
                  <div className={styles.infoPanel}>
                    A change was requested. The original AI output is preserved; create a new WF10 request after the CRM evidence or instructions have been updated.
                  </div>
                )}
                {recommendation.recommendations.map((item) => (
                  <article className={styles.recommendationCard} key={item.actionCode}>
                    <div className={styles.recommendationHeader}>
                      <div>
                        <span className={styles.meta}>Rank {item.rank}</span>
                        <h4 className={styles.rowTitle}>{actionNames[item.actionCode] ?? item.actionCode.replaceAll("_", " ").toLowerCase()}</h4>
                      </div>
                      <span className={styles.statusBlue}>{Math.round(item.confidence * 100)}% confidence</span>
                    </div>
                    <p className={styles.recommendationExplain}>{item.explanation}</p>
                    <div className={styles.recommendationEvidence}>
                      {item.requiresApproval && <span className={styles.statusAmber}>Approval gate</span>}
                      {item.evidenceIds.map((id) => <span className={styles.evidenceToken} key={id}>{id}</span>)}
                      {item.evidenceIds.length === 0 && <span className={styles.fieldHelp}>No evidence IDs returned.</span>}
                    </div>
                  </article>
                ))}
                <p className={styles.meta}>Run {recommendation.workflowRunId} / {new Date(recommendation.createdAt).toLocaleString()}</p>
              </div>
            )}
          </div>
        </section>

        <div className={styles.infoPanel} style={{ marginTop: "1.2rem" }}>
          <ArrowUpRight size={17} />
          <span>
            The page reads WF10 status from an authenticated, owner-scoped backend endpoint. A human decision closes the review lifecycle and updates the recommendation. Approval records permission for manual follow-up only; the browser never calls machine-authenticated n8n endpoints and WF10 never executes external actions automatically.
          </span>
        </div>
      </main>
    </>
  );
}
