"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, BrainCircuit, FileSearch, ShieldCheck } from "lucide-react";
import { leadService } from "@/services/lead.service";
import { getCustomers } from "@/services/customer.service";
import { getApiErrorMessage } from "@/services/api-client";
import { getReviewTasks } from "@/services/review.service";
import { createIdempotencyKey, t12WorkflowService } from "@/services/t12-workflow.service";
import type { NextBestActionRecommendation } from "@/types/t12-workflows";
import {
  getNextBestActionRecommendationId,
  getNextBestActionReviewPollingInterval,
  NEXT_BEST_ACTION_REVIEW_POLL_TIMEOUT_MS,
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
  const reviewTaskQuery = useQuery({
    queryKey: ["next-best-action-review-task", acceptedRun?.workflowRunId],
    queryFn: async () => {
      if (!acceptedRun) return null;
      const tasks = await getReviewTasks();
      return tasks.find((task) => task.workflowRunId === acceptedRun.workflowRunId) ?? null;
    },
    enabled: Boolean(acceptedRun && acceptedRun.entityType === "Lead"),
    retry: false,
    refetchInterval: (query) =>
      getNextBestActionReviewPollingInterval({
        queryStatus: query.state.status,
        recommendationId: getNextBestActionRecommendationId(query.state.data),
        requestedAt: acceptedRun?.requestedAt ?? 0,
      }),
  });

  const reviewTask = reviewTaskQuery.data ?? null;
  const automaticRecommendationId = getNextBestActionRecommendationId(reviewTask);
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
      setReviewTaskPollingTimedOut(false);
      setAcceptedRun({
        workflowRunId: result.workflowRunId,
        status: result.status,
        entityType: input.entityType,
        requestedAt: input.requestedAt,
      });
    },
  });

  const recommendation = recommendationQuery.data as NextBestActionRecommendation | undefined;
  const workflowOutput = reviewTask?.workflowRun?.outputPayload ?? null;
  const workflowStatus = reviewTask?.workflowRun?.status ?? acceptedRun?.status;
  const [reviewTaskPollingTimedOut, setReviewTaskPollingTimedOut] = useState(false);

  useEffect(() => {
    if (
      !acceptedRun ||
      acceptedRun.entityType !== "Lead" ||
      automaticRecommendationId ||
      reviewTaskQuery.isError
    ) {
      return;
    }

    const remainingMs = Math.max(
      0,
      acceptedRun.requestedAt +
        NEXT_BEST_ACTION_REVIEW_POLL_TIMEOUT_MS -
        Date.now(),
    );
    const timeoutId = window.setTimeout(
      () => setReviewTaskPollingTimedOut(true),
      remainingMs,
    );

    return () => window.clearTimeout(timeoutId);
  }, [
    acceptedRun,
    automaticRecommendationId,
    reviewTaskQuery.isError,
  ]);

  const submitRequest = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!entityId) return;
    setAcceptedRun(null);
    setReviewTaskPollingTimedOut(false);
    setLookupId("");
    setRecommendationInput("");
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
                      setReviewTaskPollingTimedOut(false);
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
                      setReviewTaskPollingTimedOut(false);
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
                      {acceptedRun.entityType === "Lead"
                        ? "WF10 request accepted. This page is checking the review queue and will load the recommendation automatically when it is persisted."
                        : "WF10 request accepted. Customer approvals are delivered to the Customer creator's notification inbox."}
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
                  </div>

                  {acceptedRun.entityType === "Lead" ? (
                    <>
                      {reviewTaskQuery.isFetching && !automaticRecommendationId && (
                        <p className={styles.loadingState}>
                          Waiting for WF10 to create its ReviewTask and publish the recommendation ID…
                        </p>
                      )}
                      {reviewTaskQuery.isError && (
                        <div className={styles.errorPanel} role="alert">
                          Could not refresh the Review Queue: {getApiErrorMessage(reviewTaskQuery.error)}
                        </div>
                      )}
                      {reviewTask && (
                        <div className={styles.fieldStack}>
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
                          {workflowOutput?.notificationFound === true && (
                            <div className={styles.successPanel}>
                              <ShieldCheck size={17} />
                              <span>The backend also confirmed that the Lead owner notification was created.</span>
                            </div>
                          )}
                          {workflowOutput?.notificationFound === false && (
                            <div className={styles.infoPanel}>
                              The ReviewTask exists, but the backend did not create an owner notification.
                            </div>
                          )}
                        </div>
                      )}
                      {reviewTaskPollingTimedOut && (
                        <div className={styles.infoPanel}>
                          The request was accepted, but no matching ReviewTask with a recommendation ID appeared within 90 seconds. Refresh the Review Queue or use the manual recommendation lookup below when you have its ID.
                        </div>
                      )}
                    </>
                  ) : (
                    <div className={styles.infoPanel}>
                      Customer WF10 runs notify the Customer creator without creating a ReviewTask. The recommendation cannot be resolved automatically from this browser flow yet; use the manual lookup below when its recommendation ID is available.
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
                Lead approval runs are matched automatically through their ReviewTask. Use the ID lookup for older runs or Customer flows.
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
                    <h3 className={styles.sectionTitle}>{recommendation.status.toLowerCase().replaceAll("_", " ")}</h3>
                  </div>
                  <span className={recommendation.requiresHumanApproval ? styles.statusAmber : styles.statusGreen}>
                    {recommendation.requiresHumanApproval ? "Human approval required" : "No approval gate"}
                  </span>
                </div>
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
            For Lead runs that require human approval, the page now matches the accepted workflowRunId to its ReviewTask, reads the recommendationId from the scoped WorkflowRun response, and loads the recommendation automatically. Customer runs do not create ReviewTasks, so the manual lookup remains as a fallback for that branch. The browser never calls machine-authenticated n8n endpoints.
          </span>
        </div>
      </main>
    </>
  );
}
