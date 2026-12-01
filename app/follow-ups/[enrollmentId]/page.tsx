"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { FollowUpExecutionTimeline } from "@/components/follow-ups/FollowUpExecutionTimeline";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/workspace/PageHeading";

/**
 * /follow-ups/[enrollmentId] — "Execution History" tab for one enrollment.
 * Meant to be embedded as a tab in a Lead / Enrollment detail page.
 */
export default function FollowUpEnrollmentHistoryPage() {
  const params = useParams<{ enrollmentId: string }>();
  const enrollmentId = params.enrollmentId;

  return (
    <div className="space-y-5">
      <PageHeading
        eyebrow="OPERATIONS / DELIVERY AUDIT"
        title="Execution history"
        description={`Inspect delivery attempts, outcomes, and retry eligibility for enrollment ${enrollmentId.slice(0, 8)}.`}
      >
        <Button asChild variant="outline">
          <Link href="/follow-ups">
            <ChevronLeft />
            All follow-up cadences
          </Link>
        </Button>
      </PageHeading>

      <FollowUpExecutionTimeline
        enrollmentId={enrollmentId}
        title="Execution timeline"
      />
    </div>
  );
}