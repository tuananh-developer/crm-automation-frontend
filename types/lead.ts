export type LeadStatus =
  | "NEW"
  | "QUALIFYING"
  | "QUALIFIED"
  | "NURTURING"
  | "CONVERTED"
  | "LOST";

export type EnrichmentStatus = "PENDING" | "SUCCESS" | "PARTIAL" | "FAILED";

export type ScoreLabel = "HOT" | "WARM" | "COLD";

export interface LeadSource {
  id: string;
  name: string;
  description?: string | null;
  isActive?: boolean;
}

export interface LeadOwner {
  id: string;
  name: string;
  email: string;
  role?: string;
}

export type LeadInteractionType = "EMAIL" | "CALL" | "MEETING" | "MESSAGE" | "NOTE" | "FORM_SUBMIT" | "PAGE_VIEW";

export interface LeadInteraction {
  id: string;
  leadId: string;
  type: LeadInteractionType;
  channel?: string | null;
  subject?: string | null;
  content?: string | null;
  occurredAt: string;
  createdBy?: string | null;
  createdAt: string;
}

export interface CreateLeadInteractionDto {
  type: LeadInteractionType;
  channel?: string;
  subject?: string;
  content: string;
  occurredAt?: string;
}

export interface Lead {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  companyName: string;
  companyWebsite?: string | null;
  jobTitle?: string | null;
  companySize?: number | null;
  industry?: string | null;
  status: LeadStatus;
  sourceId?: string | null;
  ownerId?: string | null;
  source?: LeadSource | null;
  owner?: LeadOwner | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeadEnrichment {
  id: string;
  leadId: string;
  workflowRunId?: string | null;
  provider: string;
  externalRequestId?: string | null;
  status: EnrichmentStatus;
  companyName?: string | null;
  companyWebsite?: string | null;
  companyIndustry?: string | null;
  companySize?: number | null;
  contactJobTitle?: string | null;
  contactLinkedinUrl?: string | null;
  rawResponse?: Record<string, unknown> | null;
  errorMessage?: string | null;
  enrichedAt: string;
  createdAt: string;
}

export interface ScoringFeatures {
  companyFit?: number;
  intentScore?: number;
  industryMatch?: number;
  companySizeWeight?: number;
  titleSeniority?: number;
  engagementScore?: number;
  budgetSignals?: number;
  [key: string]: unknown;
}

export interface LeadScore {
  id: string;
  leadId: string;
  workflowRunId?: string | null;
  score: number | string;
  label: ScoreLabel;
  reason?: string | null;
  modelProvider?: string | null;
  modelName?: string | null;
  modelVersion?: string | null;
  scoringFeatures?: ScoringFeatures | null;
  inputSnapshot?: Record<string, unknown> | null;
  outputSnapshot?: Record<string, unknown> | null;
  createdAt: string;
}

export interface TriggerEnrichmentDto {
  provider?: string;
}

export interface TriggerScoringDto {
  modelProvider?: string;
  modelName?: string;
}

export interface LeadsListResponse {
  data: Lead[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface CreateLeadDto {
  firstName: string;
  lastName?: string;
  email: string;
  phone?: string;
  companyName?: string;
  companyWebsite?: string;
  jobTitle?: string;
  companySize?: number;
  industry?: string;
  sourceId: string;
  ownerId?: string;
  notes?: string;
}

export interface UpdateLeadDto {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  companyName?: string;
  companyWebsite?: string;
  jobTitle?: string;
  companySize?: number;
  industry?: string;
  status?: LeadStatus;
  sourceId?: string;
  ownerId?: string | null;
  notes?: string;
}

export interface CreateLeadSourceDto {
  name: string;
  description?: string;
  isActive?: boolean;
}

export type QualificationStatus = "QUALIFIED" | "UNQUALIFIED" | "NEEDS_REVIEW";

export interface LeadQualification {
  id: string;
  leadId: string;
  status: QualificationStatus;
  intent?: string | null;
  confidence?: number | null;
  reason?: string | null;
  modelProvider?: string | null;
  modelName?: string | null;
  modelVersion?: string | null;
  inputSnapshot?: Record<string, unknown> | null;
  outputSnapshot?: Record<string, unknown> | null;
  workflowRunId?: string | null;
  createdAt: string;
}

export interface TriggerQualificationDto {
  metadata?: Record<string, unknown>;
}

export type WorkflowRunStatus =
  | "PENDING"
  | "RUNNING"
  | "SUCCESS"
  | "PARTIAL"
  | "FAILED"
  | "CANCELLED";

export interface WorkflowRunStatusResponse {
  id: string;
  workflowName: string;
  status: WorkflowRunStatus;
  leadId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  errorMessage: string | null;
}

export interface ConvertLeadDto {
  userId: string;
}

export interface ConvertLeadResult {
  lead: Lead;
  customer: {
    id: string;
    name: string;
    email: string;
    phone?: string | null;
    companyName?: string | null;
    status: string;
  };
  customerCreated: boolean;
  matchedBy: "EMAIL" | "PHONE" | null;
  message: string;
}

export interface LeadQueryParams {
  search?: string;
  status?: LeadStatus | "ALL";
  sourceId?: string;
  ownerId?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: "ASC" | "DESC";
}

