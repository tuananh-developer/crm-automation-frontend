"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

import { ReviewInbox } from "@/components/review/ReviewInbox";
import { PageHeading } from "@/components/workspace/PageHeading";

function ReviewInboxFromUrl() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const taskId = searchParams.get("task");

  const handleTaskIdChange = React.useCallback(
    (nextTaskId: string | null) => {
      const params = new URLSearchParams(searchParams.toString());

      if (nextTaskId) {
        params.set("task", nextTaskId);
      } else {
        params.delete("task");
      }

      const query = params.toString();
      router.replace(query ? `/review?${query}` : "/review", { scroll: false });
    },
    [router, searchParams],
  );

  return (\n    <div className="space-y-6">\n      <PageHeading\n        title="Review queue"\n        description="Resolve pending decisions with clear ownership, evidence, and an auditable outcome."\n      />\n      <ReviewInbox taskId={taskId} onTaskIdChange={handleTaskIdChange} />\n    </div>\n  );
}

export default function ReviewPage() {
  return (
    <React.Suspense
      fallback={
        <div
          className="flex items-center justify-center gap-3 py-16 text-sm text-gray-500"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="size-5 animate-spin text-[#173b2b]" />
          Đang tải Review Center…
        </div>
      }
    >
      <ReviewInboxFromUrl />
    </React.Suspense>
  );
}
