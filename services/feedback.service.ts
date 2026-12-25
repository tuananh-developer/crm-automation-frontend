import axios from "axios";
import { API_BASE_URL, apiClient } from "./api-client";
import type {
  CreateFeedbackPayload,
  CreateFeedbackSurveyPayload,
  CreateFeedbackSurveyResponse,
  CustomerFeedbackItem,
  FeedbackSurveyListItem,
  PublicFeedbackSurveyInfo,
  SubmitPublicFeedbackPayload,
} from "@/types/feedback";

const publicSurveyClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
  timeout: 20000,
});

/**
 * WF14: Customer Feedback & Survey Link API service.
 */
export async function getCustomerFeedback(
  customerId: string,
): Promise<CustomerFeedbackItem[]> {
  const response = await apiClient.get<CustomerFeedbackItem[]>(
    `/customers/${encodeURIComponent(customerId)}/feedback`,
  );
  return response.data;
}

export async function createFeedback(
  payload: CreateFeedbackPayload,
): Promise<{ message: string; feedbackId: string; workflowRunId: string }> {
  const response = await apiClient.post<{
    message: string;
    feedbackId: string;
    workflowRunId: string;
  }>("/feedback", payload);
  return response.data;
}

export async function createFeedbackSurvey(
  customerId: string,
  payload: CreateFeedbackSurveyPayload,
): Promise<CreateFeedbackSurveyResponse> {
  const response = await apiClient.post<CreateFeedbackSurveyResponse>(
    `/customers/${encodeURIComponent(customerId)}/feedback/surveys`,
    payload,
  );
  return response.data;
}

export async function getCustomerFeedbackSurveys(
  customerId: string,
): Promise<FeedbackSurveyListItem[]> {
  const response = await apiClient.get<FeedbackSurveyListItem[]>(
    `/customers/${encodeURIComponent(customerId)}/feedback/surveys`,
  );
  return response.data;
}

export async function getPublicFeedbackSurvey(
  token: string,
): Promise<PublicFeedbackSurveyInfo> {
  const response = await publicSurveyClient.get<PublicFeedbackSurveyInfo>(
    `/public/feedback-surveys/${encodeURIComponent(token)}`,
  );
  return response.data;
}

export async function submitPublicFeedbackSurvey(
  token: string,
  payload: SubmitPublicFeedbackPayload,
): Promise<{ message: string; feedbackId: string; receivedAt: string }> {
  const response = await publicSurveyClient.post<{
    message: string;
    feedbackId: string;
    receivedAt: string;
  }>(`/public/feedback-surveys/${encodeURIComponent(token)}`, payload);
  return response.data;
}

