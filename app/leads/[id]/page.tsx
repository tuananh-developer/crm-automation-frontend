"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  Building2,
  Clock3,
  Edit3,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  User,
  UserCheck,
  UserPlus,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/workspace/PageHeading";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScoreBadge } from "@/components/leads/ScoreBadge";
import { LeadStatusBadge } from "@/components/leads/LeadStatusBadge";
import { EnrichmentCard } from "@/components/leads/EnrichmentCard";
import { LeadScoreCard } from "@/components/leads/LeadScoreCard";
import { AiQualificationCard } from "@/components/leads/AiQualificationCard";
import { ConvertLeadModal } from "@/components/leads/ConvertLeadModal";
import { EditLeadModal } from "@/components/leads/EditLeadModal";
import { LeadActiveSequencesWidget } from "@/components/follow-ups/LeadActiveSequencesWidget";
import { LeadEnrollmentModal } from "@/components/follow-ups/LeadEnrollmentModal";
import { LeadActivityTimeline } from "@/components/leads/LeadActivityTimeline";
import { FollowUpExecutionTimeline } from "@/components/follow-ups/FollowUpExecutionTimeline";
import { leadService } from "@/services/lead.service";
import {
  evaluateTimedPollingInterval,
  isWorkflowRunActive,
  MAX_POLL_DURATION_MS,
  POLL_INTERVAL_MS,
} from "@/lib/workflow-polling";

export default function LeadDetailPage() {
  const params = useParams();
  const leadId = params.id as string;
  const [isEnrollModalOpen, setIsEnrollModalOpen] = React.useState(false);
  const [isConvertModalOpen, setIsConvertModalOpen] = React.useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = React.useState(false);
  const [isEnrichmentPollingTimedOut, setIsEnrichmentPollingTimedOut] =
    React.useState(false);
  const enrichmentPollStartedAtRef = React.useRef<number | null>(null);
  const prevEnrichmentStatusRef = React.useRef<string | null>(null);

  // 1. Fetch Lead Details
  const {
    data: lead,
    isLoading: isLeadLoading,
    error: leadError,
    refetch: refetchLead,
  } = useQuery({
    queryKey: ["lead-detail", leadId],
    queryFn: () => leadService.getLeadById(leadId),
    enabled: !!leadId,
  });

  // 2. Fetch Latest AI Enrichment (UC03) with bounded auto-polling while PENDING/RUNNING
  const {
    data: latestEnrichment,
    isLoading: isEnrichmentLoading,
    refetch: refetchEnrichment,
  } = useQuery({
    queryKey: ["lead-enrichment", leadId],
    queryFn: () => leadService.getLatestEnrichment(leadId),
    enabled: !!leadId,
    refetchInterval: (query) => {
      const result = evaluateTimedPollingInterval({
        queryStatus: query.state.status,
        workflowStatus: query.state.data?.status,
        isActive: isWorkflowRunActive,
        startedAtMs: enrichmentPollStartedAtRef.current,
        maxDurationMs: MAX_POLL_DURATION_MS,
        intervalMs: POLL_INTERVAL_MS,
      });
      enrichmentPollStartedAtRef.current = result.nextStartedAtMs;
      if (result.timedOut) {
        setTimeout(() => setIsEnrichmentPollingTimedOut(true), 0);
      }
      return result.nextInterval;
    },
  });

  // Refresh Lead profile automatically once enrichment finishes
  React.useEffect(() => {
    const prev = prevEnrichmentStatusRef.current;
    const curr = latestEnrichment?.status ?? null;
    prevEnrichmentStatusRef.current = curr;

    if (
      prev &&
      isWorkflowRunActive(prev) &&
      (curr === "SUCCESS" || curr === "PARTIAL")
    ) {
      refetchLead();
    }
  }, [latestEnrichment?.status, refetchLead]);

  const handleEnrichmentTriggered = () => {
    enrichmentPollStartedAtRef.current = null;
    setIsEnrichmentPollingTimedOut(false);
  };

  const handleRetryEnrichmentCheck = () => {
    enrichmentPollStartedAtRef.current = null;
    setIsEnrichmentPollingTimedOut(false);
    refetchEnrichment();
  };

  // 3. Fetch Latest AI Lead Score (UC04)
  const {
    data: latestScore,
    isLoading: isScoreLoading,
    refetch: refetchScore,
  } = useQuery({
    queryKey: ["lead-score", leadId],
    queryFn: () => leadService.getLatestScore(leadId),
    enabled: !!leadId,
  });

  // 4. Fetch Score History (UC04)
  const {
    data: scoreHistory = [],
    isLoading: isHistoryLoading,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ["lead-scores-history", leadId],
    queryFn: () => leadService.getScoreHistory(leadId),
    enabled: !!leadId,
  });

  const handleRefreshAll = () => {
    enrichmentPollStartedAtRef.current = null;
    setIsEnrichmentPollingTimedOut(false);
    refetchLead();
    refetchEnrichment();
    refetchScore();
    refetchHistory();
    refetchEnrollment();
  };

  // 5. Fetch Follow-up Enrollment for this lead (UC06)
  const {
    data: enrollment,
    isLoading: isEnrollmentLoading,
    error: enrollmentError,
    refetch: refetchEnrollment,
  } = useQuery({
    queryKey: ["lead-enrollment", leadId],
    queryFn: () => leadService.getActiveEnrollmentByLeadId(leadId),
    enabled: !!leadId,
  });

  if (isLeadLoading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <Loader2 className="size-8 animate-spin text-emerald-600 mb-3" />
        <h3 className="text-base font-bold text-gray-800">
          Loading Lead Intelligence...
        </h3>
        <p className="text-xs text-gray-500 mt-1">
          Fetching firmographics, contact signals, and AI predictive scores.
        </p>
      </div>
    );
  }

  if (leadError || !lead) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
        <div className="rounded-full bg-red-100 p-3 text-red-600 mb-3">
          <Building2 className="size-6" />
        </div>
        <h3 className="text-base font-bold text-gray-800">Lead Not Found</h3>
        <p className="text-xs text-gray-500 mt-1 max-w-sm">
          The requested lead (ID: {leadId}) could not be retrieved from the
          system.
        </p>
        <Button asChild size="sm" className="mt-4 text-xs">
          <Link href="/leads">Back to Leads Directory</Link>
        </Button>
      </div>
    );
  }

  const numericScore = latestScore?.score
    ? Math.round(Number(latestScore.score))
    : null;

  return (
    <div className="space-y-6">
      <PageHeading
        eyebrow="CRM / LEAD PROFILE"
        title={[lead.firstName, lead.lastName].filter(Boolean).join(" ") || "Lead profile"}
        description={[
          lead.jobTitle || "Business Lead",
          lead.companyName,
          lead.industry,
        ].filter(Boolean).join(" · ")}
      >
        <LeadStatusBadge status={lead.status} />
        {numericScore !== null ? (
          <ScoreBadge score={numericScore} label={latestScore?.label} size="md" />
        ) : null}
        <Button type="button" size="sm" variant="outline" onClick={handleRefreshAll}>
          <RefreshCw />
          Refresh
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setIsEditModalOpen(true)}>
          <Edit3 />
          Edit lead
        </Button>
        {lead.status === "QUALIFIED" ? (
          <Button type="button" size="sm" onClick={() => setIsConvertModalOpen(true)}>
            <UserCheck />
            Convert to customer
          </Button>
        ) : null}
        <Button type="button" size="sm" onClick={() => setIsEnrollModalOpen(true)}>
          <UserPlus />
          Enroll in sequence
        </Button>
        <Button asChild type="button" size="sm" variant="outline">
          <Link href="/follow-ups">
            <Clock3 />
            All cadences
          </Link>
        </Button>
      </PageHeading>

      <section className="rounded-xl border border-[#e2e8e4] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#eaf3f9] text-lg font-bold text-[#3478a8]">
            {lead.firstName?.charAt(0) || ""}
            {lead.lastName?.charAt(0) || ""}
          </div>
          <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <div className="flex min-w-0 items-center gap-2 text-sm text-[#344154]">
              <Mail className="size-4 shrink-0 text-[#6b7788]" />
              <span className="truncate">{lead.email}</span>
            </div>
            {lead.phone ? (
              <div className="flex min-w-0 items-center gap-2 text-sm text-[#344154]">
                <Phone className="size-4 shrink-0 text-[#6b7788]" />
                <span>{lead.phone}</span>
              </div>
            ) : null}
            {lead.owner ? (
              <div className="flex min-w-0 items-center gap-2 text-sm text-[#344154]">
                <User className="size-4 shrink-0 text-[#6b7788]" />
                <span>Owner: {lead.owner.name}</span>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* FE-07 UC05: Active Follow-up Cadences & Sequences Widget */}
      <LeadActiveSequencesWidget lead={lead} />

      <LeadActivityTimeline leadId={leadId} />

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left Column: Enrichment Card (UC03) & Basic Profile */}
        <div className="space-y-6">
          <EnrichmentCard
            lead={lead}
            enrichment={latestEnrichment || null}
            isLoading={isEnrichmentLoading}
            isPollingTimedOut={isEnrichmentPollingTimedOut}
            onEnrichmentTriggered={handleEnrichmentTriggered}
            onCheckAgain={handleRetryEnrichmentCheck}
          />

          {/* Lead Details & Notes Card */}
          <Card className="border border-[#e2e8e4] bg-white shadow-sm">
            <CardHeader className="border-b border-[#edf0ee] px-6 py-4">
              <CardTitle className="text-sm font-bold text-gray-900">
                Lead Source &amp; CRM Context
              </CardTitle>
            </CardHeader>
            <CardContent className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="font-semibold text-gray-400 uppercase text-[10px]">
                    Acquisition Channel
                  </span>
                  <p className="mt-1 font-semibold text-gray-900">
                    {lead.source?.name || "Direct / Webform"}
                  </p>
                </div>
                <div>
                  <span className="font-semibold text-gray-400 uppercase text-[10px]">
                    Created At
                  </span>
                  <p className="mt-1 text-gray-700">
                    {new Date(lead.createdAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                </div>
              </div>

              {lead.notes && (
                <div className="border-t border-gray-100 pt-3">
                  <span className="font-semibold text-gray-400 uppercase text-[10px]">
                    Internal Notes
                  </span>
                  <p className="mt-1 text-gray-700 italic bg-gray-50 p-2.5 rounded-lg border border-gray-100">
                    &ldquo;{lead.notes}&rdquo;
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: AI Lead Qualification (UC02) & Scoring Card (UC04) */}
        <div className="space-y-6">
          <AiQualificationCard lead={lead} onRefresh={handleRefreshAll} />

          <LeadScoreCard
            lead={lead}
            latestScore={latestScore || null}
            historyScores={scoreHistory}
            isLoading={isScoreLoading || isHistoryLoading}
          />
        </div>
      </div>

      {/* Enroll in Sequence Modal */}
      <LeadEnrollmentModal
        lead={lead}
        isOpen={isEnrollModalOpen}
        onClose={() => setIsEnrollModalOpen(false)}
      />

      {/* Convert to Customer Modal (UC08) */}
      <ConvertLeadModal
        lead={lead}
        isOpen={isConvertModalOpen}
        onClose={() => setIsConvertModalOpen(false)}
        onSuccess={() => handleRefreshAll()}
      />

      {/* Edit Lead Modal */}
      <EditLeadModal
        lead={lead}
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onSuccess={() => handleRefreshAll()}
      />

      {/* Follow-up Execution History (UC06) */}
      <div className="space-y-6">
        {isEnrollmentLoading ? (
          <Card className="border border-[#e2e8e4] bg-white shadow-sm">
            <CardContent className="flex items-center justify-center gap-3 px-5 py-14 text-sm text-gray-500">
              <Loader2 className="size-5 animate-spin text-[#173b2b]" />
              Đang tải enrollment follow-up…
            </CardContent>
          </Card>
        ) : enrollmentError ? (
          <Card className="border border-red-200 bg-red-50 shadow-sm">
            <CardContent className="flex flex-col items-center gap-3 px-5 py-14 text-center">
              <div className="rounded-xl bg-red-100 p-3 text-red-600">
                <AlertCircle className="size-5" />
              </div>
              <div>
                <p className="font-semibold text-red-800">Không tải được enrollment</p>
                <p className="mt-1 max-w-md text-sm text-red-700">
                  {enrollmentError instanceof Error
                    ? enrollmentError.message
                    : "Lỗi không xác định"}
                </p>
              </div>
              <Button type="button" variant="outline" onClick={() => refetchEnrollment()}>
                Thử lại
              </Button>
            </CardContent>
          </Card>
        ) : !enrollment ? (
          <Card className="border border-[#edf4ef] bg-[#f6fdf9] shadow-sm">
            <CardContent className="flex flex-col items-center gap-3 px-5 py-14 text-center">
              <div className="rounded-xl bg-[#d1f2e8] p-3 text-[#173b2b]">
                <Clock3 className="size-5" />
              </div>
              <div>
                <p className="font-semibold text-[#173b2b]">Chưa có follow-up enrollment</p>
                <p className="mt-1 text-sm text-gray-500 max-w-md">
                  Lead này chưa được đăng ký vào sequence follow-up nào.
                </p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <FollowUpExecutionTimeline
            enrollmentId={enrollment.id}
            title="Lịch sử thực hiện Follow-up"
          />
        )}
      </div>
    </div>
  );
}
