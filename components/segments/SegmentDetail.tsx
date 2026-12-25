"use client";

import {
  Building2,
  Loader2,
  Mail,
  Pencil,
  Play,
  Power,
  PowerOff,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { SegmentStatusBadge } from "./SegmentStatusBadge";
import { PageHeading } from "@/components/workspace/PageHeading";
import {
  describeCriteria,
  formatDateTime,
  getSegmentAssignmentType,
} from "./segment-utils";
import { ASSIGNMENT_TYPE_LABELS } from "@/types/segment";
import type { Segment } from "@/types/segment";

type SegmentDetailProps = {
  segment: Segment;
  customerCount?: number;
  isMutating?: boolean;
  isWorkflowRunning?: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
  onEvaluate: () => void;
  onRunWorkflow?: () => void;
};

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        {label}
      </p>
      <div className="text-sm text-[#17221c]">{children}</div>
    </div>
  );
}

export function SegmentDetail({
  segment,
  customerCount,
  isMutating = false,
  isWorkflowRunning = false,
  onEdit,
  onToggle,
  onDelete,
  onEvaluate,
  onRunWorkflow,
}: SegmentDetailProps) {
  const assignmentType = getSegmentAssignmentType(segment.criteria);

  return (
    <div className="space-y-6">
      <PageHeading
        eyebrow="CRM / SEGMENT PROFILE"
        title={segment.name}
        description={segment.description || "No description provided."}
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isMutating}
          onClick={onToggle}
        >
          {segment.isActive ? <PowerOff /> : <Power />}
          {segment.isActive ? "Deactivate" : "Activate"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isMutating}
          onClick={onEdit}
        >
          <Pencil />
          Edit
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isMutating}
          onClick={onEvaluate}
          title="Direct backend RULE evaluation (does not trigger n8n WF07)"
        >
          <Sparkles />
          Evaluate (RULE)
        </Button>
        {onRunWorkflow ? (
          <Button
            type="button"
            size="sm"
            disabled={isMutating || !segment.isActive || isWorkflowRunning}
            onClick={onRunWorkflow}
            title={
              !segment.isActive
                ? "Activate this segment before running WF07"
                : "Run the full n8n WF07 workflow with statistics and AI insights"
            }
          >
            {isWorkflowRunning ? (
              <Loader2 className="animate-spin" />
            ) : (
              <Play />
            )}
            {isWorkflowRunning ? "WF07 Running…" : "Run WF07"}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={isMutating}
          onClick={onDelete}
        >
          <Trash2 />
          Delete
        </Button>
      </PageHeading>

      <Card>
        <CardContent className="grid gap-5 p-5 sm:grid-cols-2 lg:grid-cols-3">

          <DetailRow label="Assignment type">
            <Badge tone={assignmentType === "AI" ? "info" : "neutral"}>
              {assignmentType === "AI" ? (
                <Sparkles className="size-3" />
              ) : (
                <Users className="size-3" />
              )}
              {ASSIGNMENT_TYPE_LABELS[assignmentType] ?? assignmentType}
            </Badge>
          </DetailRow>

          <DetailRow label="Status">
            <SegmentStatusBadge isActive={segment.isActive} />
          </DetailRow>

          <DetailRow label="Criteria">
            <span className="block max-w-sm text-xs text-gray-600">
              {describeCriteria(segment.criteria)}
            </span>
          </DetailRow>

          <DetailRow label="Created at">
            {formatDateTime(segment.createdAt)}
          </DetailRow>

          <DetailRow label="Updated at">
            {formatDateTime(segment.updatedAt)}
          </DetailRow>

          <DetailRow label="Created by">
            <span className="inline-flex items-center gap-2">
              <Mail className="size-3.5 text-gray-400" />
              {segment.creator?.name ?? segment.createdBy}
              {segment.creator?.email ? (
                <span className="text-xs text-gray-400">
                  {segment.creator.email}
                </span>
              ) : null}
            </span>
          </DetailRow>

          {typeof customerCount === "number" ? (
            <DetailRow label="Customers">
              <span className="inline-flex items-center gap-2">
                <Building2 className="size-3.5 text-gray-400" />
                {customerCount}
              </span>
            </DetailRow>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}