export type FeedbackSentiment = 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';
export type FeedbackUrgency = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type FeedbackStatus =
  | 'NEW'
  | 'PROCESSED'
  | 'ESCALATED'
  | 'RESOLVED'
  | 'FAILED';

export interface CustomerFeedbackItem {
  id: string;
  customerId: string;
  source: string;
  content: string;
  rating?: number | null;
  sentiment?: FeedbackSentiment | null;
  category?: string | null;
  urgency?: FeedbackUrgency | null;
  status: FeedbackStatus;
  errorMessage?: string | null;
  receivedAt: string;
  createdAt: string;
  rawAIOutput?: Record<string, unknown> | null;
}

export interface CreateFeedbackPayload {
  customerId: string;
  source?: string;
  content: string;
  rating?: number;
}

export type FeedbackSurveyStatus = 'ACTIVE' | 'USED' | 'EXPIRED';

export interface CreateFeedbackSurveyPayload {
  sendEmail?: boolean;
  recipientEmail?: string;
  expiresInDays?: number;
}

export interface CreateFeedbackSurveyResponse {
  surveyId: string;
  surveyUrl: string;
  recipientEmail: string | null;
  expiresAt: string;
  emailSent: boolean;
  emailSentAt: string | null;
  emailError: string | null;
  createdAt: string;
}

export interface FeedbackSurveyListItem {
  id: string;
  customerId: string;
  recipientEmail: string | null;
  emailSentAt: string | null;
  expiresAt: string;
  usedAt: string | null;
  feedbackId: string | null;
  createdAt: string;
  status: FeedbackSurveyStatus;
}

export interface PublicFeedbackSurveyInfo {
  status: FeedbackSurveyStatus;
  customerName: string;
  companyName: string | null;
  expiresAt: string;
  usedAt: string | null;
}

export interface SubmitPublicFeedbackPayload {
  content: string;
  rating?: number;
}
