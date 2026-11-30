import { apiClient, createIdempotencyKey } from "./api-client";
import type {
  ActionItem,
  ConversationTranscriptItem,
  CreateTranscriptPayload,
} from "@/types/conversation";

export function createTranscriptIdempotencyKey(): string {
  return createIdempotencyKey("wf09");
}

/**
 * T12-WF09: Conversation Intelligence & Summarizer API service.
 */
export async function createTranscript(
  payload: CreateTranscriptPayload,
  idempotencyKey?: string,
): Promise<{
  message: string;
  transcriptId: string;
  workflowRunId: string;
  processingStatus: string;
}> {
  const resolvedHeaderKey = payload.idempotencyKey
    ? undefined
    : idempotencyKey?.trim().slice(0, 120) ||
      (!payload.meetingId && !payload.sourceEventId
        ? createTranscriptIdempotencyKey()
        : undefined);

  const response = await apiClient.post<{
    message: string;
    transcriptId: string;
    workflowRunId: string;
    processingStatus: string;
  }>(
    "/conversation-transcripts",
    payload,
    resolvedHeaderKey
      ? { headers: { "Idempotency-Key": resolvedHeaderKey } }
      : undefined,
  );
  return response.data;
}

export async function getTranscriptSummary(
  transcriptId: string,
): Promise<ConversationTranscriptItem> {
  const response = await apiClient.get<ConversationTranscriptItem>(
    `/conversation-transcripts/${encodeURIComponent(transcriptId)}/summary`,
  );
  return response.data;
}

export async function updateActionItem(
  itemId: string,
  data: Partial<ActionItem>,
): Promise<ActionItem> {
  const response = await apiClient.patch<ActionItem>(
    `/conversation-action-items/${encodeURIComponent(itemId)}`,
    data,
  );
  return response.data;
}

