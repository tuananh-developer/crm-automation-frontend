"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  Bot,
  CheckCircle2,
  Clock3,
  Cpu,
  HelpCircle,
  Loader2,
  RefreshCw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { leadService } from "@/services/lead.service";
import { getApiErrorMessage } from "@/services/api-client";
import {
  evaluatePollingInterval,
  getPersistedQualificationRunId,
  isWorkflowRunActive,
  isWorkflowRunFailed,
  MAX_POLL_ATTEMPTS,
  POLL_INTERVAL_MS,
  setPersistedQualificationRunId,
} from "@/lib/workflow-polling";
import type { Lead, QualificationStatus } from "@/types/lead";
import styles from "./ai-qualification-card.module.css";

export interface AiQualificationCardProps {
  lead: Lead;
  onRefresh?: () => void;
}

function StatusMark({ status }: { status?: QualificationStatus }) {
  switch (status) {
    case "QUALIFIED":
      return (
        <span className={styles.statusQualified}>
          <CheckCircle2 aria-hidden="true" />
          Qualified
        </span>
      );
    case "UNQUALIFIED":
      return (
        <span className={styles.statusUnqualified}>
          <XCircle aria-hidden="true" />
          Unqualified
        </span>
      );
    case "NEEDS_REVIEW":
      return (
        <span className={styles.statusReview}>
          <AlertTriangle aria-hidden="true" />
          Needs human review
        </span>
      );
    default:
      return (
        <span className={styles.statusUnknown}>
          <HelpCircle aria-hidden="true" />
          Not evaluated
        </span>
      );
  }
}

export function AiQualificationCard({
  lead,
  onRefresh,
}: AiQualificationCardProps) {
  const queryClient = useQueryClient();
  const [showHistory, setShowHistory] = React.useState(false);
  const [workflowRunId, setWorkflowRunId] = React.useState<string | null>(() =>
    getPersistedQualificationRunId(lead.id),
  );
  const [isPollingTimedOut, setIsPollingTimedOut] = React.useState(false);
  const pollAttemptsRef = React.useRef(0);

  const updateWorkflowRunId = React.useCallback(
    (nextRunId: string | null) => {
      setPersistedQualificationRunId(lead.id, nextRunId);
      setWorkflowRunId(nextRunId);
      pollAttemptsRef.current = 0;
      setIsPollingTimedOut(false);
    },
    [lead.id],
  );

  const {
    data: workflowRun,
    isLoading: isWorkflowRunLoading,
    isError: isWorkflowRunError,
    error: workflowRunError,
    refetch: refetchWorkflowRun,
    isFetching: isWorkflowRunFetching,
  } = useQuery({
    queryKey: ["workflow-run", workflowRunId],
    queryFn: () => leadService.getWorkflowRun(workflowRunId!),
    enabled: Boolean(workflowRunId),
    refetchInterval: (query) => {
      const result = evaluatePollingInterval({
        queryStatus: query.state.status,
        workflowStatus: query.state.data?.status,
        isActive: isWorkflowRunActive,
        pollAttempts: pollAttemptsRef.current,
        maxAttempts: MAX_POLL_ATTEMPTS,
        intervalMs: POLL_INTERVAL_MS,
      });

      pollAttemptsRef.current = result.nextAttempts;
      if (result.timedOut) {
        setTimeout(() => setIsPollingTimedOut(true), 0);
      }
      return result.nextInterval;
    },
  });

  const refreshWorkflowStatus = () => {
    pollAttemptsRef.current = 0;
    setIsPollingTimedOut(false);
    void refetchWorkflowRun();
  };

  const {
    data: qualification,
    isLoading: isQualLoading,
    isError: isQualError,
    error: qualificationError,
    refetch: refetchQualification,
  } = useQuery({
    queryKey: ["lead-qualification", lead.id],
    queryFn: () => leadService.getLatestQualification(lead.id),
  });

  const {
    data: history = [],
    isLoading: isHistoryLoading,
    isError: isHistoryError,
    error: historyError,
  } = useQuery({
    queryKey: ["lead-qualification-history", lead.id],
    queryFn: () => leadService.getQualificationHistory(lead.id),
    enabled: showHistory,
  });

  const triggerMutation = useMutation({
    mutationFn: () => leadService.triggerQualification(lead.id),
    onSuccess: (data) => {
      updateWorkflowRunId(data.workflowRunId);
      void queryClient.invalidateQueries({
        queryKey: ["lead-qualification", lead.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["lead-qualification-history", lead.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["lead-detail", lead.id],
      });
      onRefresh?.();
    },
  });

  React.useEffect(() => {
    if (
      !workflowRun ||
      !["SUCCESS", "PARTIAL", "FAILED", "CANCELLED"].includes(workflowRun.status)
    ) {
      return;
    }

    void queryClient.invalidateQueries({
      queryKey: ["lead-qualification", lead.id],
    });
    void queryClient.invalidateQueries({
      queryKey: ["lead-qualification-history", lead.id],
    });
    void queryClient.invalidateQueries({
      queryKey: ["lead-detail", lead.id],
    });
    onRefresh?.();
  }, [workflowRun?.id, workflowRun?.status, lead.id, onRefresh, queryClient]);

  const rawConfidence = Number(qualification?.confidence);
  const confidencePercentage =
    qualification?.confidence !== null &&
    qualification?.confidence !== undefined &&
    Number.isFinite(rawConfidence)
      ? Math.round(rawConfidence * 100)
      : null;
  const confidenceWidth =
    confidencePercentage === null
      ? "0%"
      : `${Math.min(100, Math.max(0, confidencePercentage))}%`;

  const isWorkflowActive = isWorkflowRunActive(workflowRun?.status);
  const isAssessmentInProgress =
    triggerMutation.isPending || isWorkflowRunLoading || isWorkflowActive;
  const runStatusLabel =
    workflowRun?.status === "PENDING"
      ? "Queued"
      : workflowRun?.status === "RUNNING"
        ? "AI is working"
        : "Checking status";

  const runAssessment = () => triggerMutation.mutate();

  return (
    <section className={styles.panel} data-wf01-qualification aria-labelledby="wf01-qualification-title">
      <header className={styles.header}>
        <div className={styles.heading}>
          <div className={styles.icon} aria-hidden="true">
            <Bot />
          </div>
          <div className={styles.headingText}>
            <h3 id="wf01-qualification-title">AI lead qualification</h3>
            <p>Decision, confidence and the reasoning behind this assessment.</p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={runAssessment}
          disabled={isAssessmentInProgress || isQualLoading}
          aria-busy={isAssessmentInProgress}
          className={styles.runButton}
        >
          {isAssessmentInProgress ? (
            <>
              <Loader2 className={styles.spin} aria-hidden="true" />
              {triggerMutation.isPending ? "Sending request" : runStatusLabel}
            </>
          ) : (
            <>
              <RefreshCw aria-hidden="true" />
              Run assessment
            </>
          )}
        </Button>
      </header>

      <div className={styles.body}>
        {isWorkflowRunLoading && (
          <div className={styles.workflowInfo} role="status" aria-live="polite">
            <Loader2 className={styles.spin} aria-hidden="true" />
            <div>
              <strong>Restoring assessment status</strong>
              <p>Checking the latest workflow run for this lead.</p>
            </div>
          </div>
        )}

        {workflowRun?.status === "PENDING" && (
          <div className={styles.workflowInfo} role="status" aria-live="polite" data-testid="wf01-workflow-pending">
            <Loader2 className={styles.spin} aria-hidden="true" />
            <div>
              <strong>Request accepted — waiting for a worker</strong>
              <p>The assessment is queued and will start automatically.</p>
            </div>
          </div>
        )}

        {workflowRun?.status === "RUNNING" && (
          <div className={styles.workflowInfo} role="status" aria-live="polite" data-testid="wf01-workflow-running">
            <Loader2 className={styles.spin} aria-hidden="true" />
            <div>
              <strong>AI is evaluating this lead</strong>
              <p>Workflow execution is in progress. This panel updates automatically.</p>
            </div>
          </div>
        )}

        {isPollingTimedOut && isWorkflowActive && (
          <div className={styles.workflowWarning} role="status" data-testid="wf01-polling-timeout">
            <AlertTriangle aria-hidden="true" />
            <div>
              <strong>Assessment is taking longer than expected</strong>
              <p>Automatic checks paused after about one minute. The workflow may still be running.</p>
              <button
                type="button"
                className={styles.inlineAction}
                onClick={refreshWorkflowStatus}
                disabled={isWorkflowRunFetching}
              >
                <RefreshCw className={isWorkflowRunFetching ? styles.spin : ""} aria-hidden="true" />
                Check status now
              </button>
            </div>
          </div>
        )}

        {isWorkflowRunError && !workflowRun && (
          <div className={styles.errorState} role="alert" data-testid="wf01-workflow-status-error">
            <AlertCircle aria-hidden="true" />
            <div>
              <strong>Could not retrieve assessment status</strong>
              <p>{getApiErrorMessage(workflowRunError)}</p>
              <button type="button" onClick={refreshWorkflowStatus} className={styles.inlineAction} disabled={isWorkflowRunFetching}>
                Check again
              </button>
            </div>
          </div>
        )}

        {isWorkflowRunError && workflowRun && (
          <div className={styles.workflowWarning} role="status" data-testid="wf01-workflow-refresh-error">
            <AlertCircle aria-hidden="true" />
            <div>
              <strong>Could not refresh the latest status</strong>
              <p>
                Last known status: {workflowRun.status}. {getApiErrorMessage(workflowRunError)}
              </p>
              <button
                type="button"
                onClick={refreshWorkflowStatus}
                className={styles.inlineAction}
                disabled={isWorkflowRunFetching}
              >
                <RefreshCw className={isWorkflowRunFetching ? styles.spin : ""} aria-hidden="true" />
                Check again
              </button>
            </div>
          </div>
        )}

        {workflowRun && isWorkflowRunFailed(workflowRun.status) && (
          <div className={styles.workflowFailure} role="alert" data-testid="wf01-workflow-failed">
            <AlertCircle aria-hidden="true" />
            <div>
              <strong>{workflowRun.status === "CANCELLED" ? "Assessment was cancelled" : "Assessment failed"}</strong>
              <p>{workflowRun.errorMessage || "The workflow could not complete. Review the n8n execution details before trying again."}</p>
            </div>
          </div>
        )}

        {(workflowRun?.status === "SUCCESS" || workflowRun?.status === "PARTIAL") && !qualification && (
          <div className={styles.workflowSuccess} role="status" data-testid="wf01-workflow-completed">
            <CheckCircle2 aria-hidden="true" />
            <div>
              <strong>{workflowRun.status === "PARTIAL" ? "Assessment completed with warnings" : "Assessment completed"}</strong>
              <p>The latest qualification result is being loaded.</p>
            </div>
          </div>
        )}

        {isQualLoading ? (
          <div className={styles.loadingState} role="status" aria-live="polite">
            <div className={styles.skeletonLine} />
            <div className={styles.skeletonValue} />
            <div className={styles.skeletonLineShort} />
            <span>Loading the latest qualification result</span>
          </div>
        ) : isQualError ? (
          <div className={styles.errorState} role="alert">
            <AlertCircle aria-hidden="true" />
            <div>
              <strong>Qualification could not be loaded</strong>
              <p>{getApiErrorMessage(qualificationError)}</p>
              <button type="button" onClick={() => refetchQualification()} className={styles.inlineAction}>
                Try again
              </button>
            </div>
          </div>
        ) : !qualification ? (
          <div className={styles.emptyState}>
            <div className={styles.emptyMark} aria-hidden="true">
              <Bot />
            </div>
            <div className={styles.emptyCopy}>
              <strong>No assessment has been recorded</strong>
              <p>Run qualification to evaluate this lead against the current sales-readiness criteria.</p>
            </div>
            <Button
              type="button"
              onClick={runAssessment}
              disabled={isAssessmentInProgress}
              aria-busy={isAssessmentInProgress}
              className={styles.emptyButton}
            >
              {isAssessmentInProgress ? (
                <>
                  <Loader2 className={styles.spin} aria-hidden="true" />
                  {triggerMutation.isPending ? "Sending request" : runStatusLabel}
                </>
              ) : (
                <>
                  <Sparkles aria-hidden="true" />
                  Assess this lead
                </>
              )}
            </Button>
          </div>
        ) : (
          <div className={styles.result}>
            <div className={styles.decisionRow}>
              <div className={styles.decision}>
                <span className={styles.sectionLabel}>Decision</span>
                <StatusMark status={qualification.status} />
                {qualification.intent && (
                  <p className={styles.intent}>
                    <span>Detected intent</span>
                    <strong>{qualification.intent}</strong>
                  </p>
                )}
              </div>

              <div className={styles.confidence}>
                <div className={styles.confidenceTop}>
                  <span className={styles.sectionLabel}>Model confidence</span>
                  <strong className={styles.confidenceValue}>
                    {confidencePercentage !== null ? `${confidencePercentage}%` : "Not available"}
                  </strong>
                </div>
                {confidencePercentage !== null ? (
                  <>
                    <div
                      className={styles.meter}
                      role="progressbar"
                      aria-label="Qualification confidence"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.min(100, Math.max(0, confidencePercentage))}
                    >
                      <span style={{ width: confidenceWidth, backgroundColor: "var(--wf01-meter-fill)" }} />
                    </div>
                    <p className={styles.threshold}>Auto-qualification threshold: 80%</p>
                  </>
                ) : (
                  <p className={styles.threshold}>The model did not return a confidence value.</p>
                )}
              </div>
            </div>

            {qualification.reason && (
              <div className={styles.reason}>
                <div className={styles.reasonHeading}>
                  <Sparkles aria-hidden="true" />
                  <strong>Why this decision</strong>
                </div>
                <p>{qualification.reason}</p>
              </div>
            )}

            <div className={styles.metadata}>
              <div className={styles.metadataGroup}>
                <span>
                  <Cpu aria-hidden="true" />
                  {qualification.modelProvider || "Google Gemini"}
                </span>
                {qualification.modelVersion && <span>Version {qualification.modelVersion}</span>}
                <span>
                  <Clock3 aria-hidden="true" />
                  {new Date(qualification.createdAt).toLocaleString([], {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowHistory((current) => !current)}
                aria-expanded={showHistory}
                className={styles.historyToggle}
              >
                {showHistory ? "Hide history" : "View history"}
                <ArrowDown className={showHistory ? styles.chevronOpen : ""} aria-hidden="true" />
              </button>
            </div>

            {showHistory && (
              <div className={styles.history} aria-label="Qualification history">
                <div className={styles.historyHeading}>
                  <strong>Previous assessments</strong>
                  <span>{history.length} records</span>
                </div>
                {isHistoryLoading ? (
                  <p className={styles.historyMessage} role="status">Loading assessment history…</p>
                ) : isHistoryError ? (
                  <p className={styles.historyError} role="alert">
                    {getApiErrorMessage(historyError)}
                  </p>
                ) : history.length === 0 ? (
                  <p className={styles.historyMessage}>There are no earlier assessments for this lead.</p>
                ) : (
                  <ul className={styles.historyList}>
                    {history.map((item) => (
                      <li key={item.id}>
                        <StatusMark status={item.status} />
                        <span className={styles.historyReason}>
                          {item.reason || item.intent || "No explanation returned"}
                        </span>
                        <time dateTime={item.createdAt}>
                          {new Date(item.createdAt).toLocaleDateString()}
                        </time>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {triggerMutation.isError && (
          <div className={styles.mutationError} role="alert">
            <AlertCircle aria-hidden="true" />
            <span>{getApiErrorMessage(triggerMutation.error)}</span>
          </div>
        )}
      </div>
    </section>
  );
}
