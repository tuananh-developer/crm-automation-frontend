"use client";

import Link from "next/link";
import { Suspense, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { getApiErrorMessage } from "@/services/api-client";
import { getCustomers } from "@/services/customer.service";
import {
  approveRenewalAttempt,
  createContract,
  createRenewalAttempt,
  getDueContracts,
  listApprovalTasks,
  listContracts,
  listRenewalAttempts,
  updateRenewalAttempt,
} from "@/services/renewal.service";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PageHeading, PageHeadingMetric } from "@/components/workspace/PageHeading";
import type { CustomerContract, RenewalAttempt } from "@/types/renewal";

type ContractFilterMode = "ALL" | "DUE" | "PENDING_RENEWAL";
type AttemptFilterMode = "ALL" | "PENDING_APPROVAL" | "APPROVED" | "SENT" | "ISSUES";

function formatMoney(amount: string | number | null): string {
  if (amount === null || amount === undefined || amount === "") return "—";
  const value = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(value)) return String(amount);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function splitRenewalEmail(content: string | null, contractNumber: string) {
  const raw = content?.trim() ?? "";
  const match = /^Subject:\s*(.+)\r?\n(?:\r?\n)?/i.exec(raw);
  return {
    subject: match?.[1]?.trim() || `Contract Renewal Proposal — ${contractNumber}`,
    body: match ? raw.slice(match[0].length).trim() : raw,
  };
}

function matchesAttemptFilter(status: string, filter: AttemptFilterMode): boolean {
  const value = status.toUpperCase();
  if (filter === "ALL") return true;
  if (filter === "PENDING_APPROVAL") {
    return value === "DRAFT" || value === "PENDING_APPROVAL" || value === "PENDING";
  }
  if (filter === "APPROVED") {
    return value === "APPROVED" || value === "PROCESSING";
  }
  if (filter === "SENT") return value === "SENT";
  return ["FAILED", "RETRYABLE_FAILURE", "PERMANENT_FAILURE", "UNKNOWN"].includes(value);
}

function computeUrgencyLabel(renewalDate: string | null): {
  level: string;
  days: number | null;
  tone: BadgeTone;
} {
  if (!renewalDate) return { level: "UNSCHEDULED", days: null, tone: "neutral" };
  const target = new Date(renewalDate);
  if (Number.isNaN(target.getTime())) {
    return { level: "UNKNOWN", days: null, tone: "neutral" };
  }
  const diffDays = Math.ceil(
    (target.getTime() - Date.now()) / (24 * 60 * 60 * 1000),
  );
  if (diffDays < 0) return { level: "EXPIRED", days: diffDays, tone: "danger" };
  if (diffDays <= 7) return { level: "CRITICAL", days: diffDays, tone: "danger" };
  if (diffDays <= 30) return { level: "HIGH", days: diffDays, tone: "warning" };
  if (diffDays <= 60) return { level: "MEDIUM", days: diffDays, tone: "info" };
  return { level: "LOW", days: diffDays, tone: "neutral" };
}

function contractStatusTone(status: string): BadgeTone {
  const upper = status.toUpperCase();
  if (upper === "ACTIVE" || upper === "RENEWED") return "success";
  if (upper === "PENDING_RENEWAL") return "warning";
  if (upper === "EXPIRED" || upper === "CANCELLED") return "danger";
  return "info";
}

function attemptStatusTone(status: string): BadgeTone {
  const upper = status.toUpperCase();
  if (upper === "APPROVED" || upper === "SENT") return "success";
  if (
    upper === "DRAFT" ||
    upper === "PROCESSING" ||
    upper === "PENDING_APPROVAL" ||
    upper === "PENDING"
  ) {
    return "warning";
  }
  if (
    upper === "FAILED" ||
    upper === "PERMANENT_FAILURE" ||
    upper === "RETRYABLE_FAILURE" ||
    upper === "UNKNOWN"
  ) {
    return "danger";
  }
  return "info";
}

function formatStatusLabel(status: string): string {
  const label = status.toLowerCase().replaceAll("_", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function createIdempotencyKey(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}:${crypto.randomUUID()}`;
  }
  return `${prefix}:${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function RenewalsWorkbenchContent() {
  const searchParams = useSearchParams();
  const initialCustomerId = searchParams.get("customerId") ?? "";
  const initialContractId = searchParams.get("contractId") ?? "";

  const queryClient = useQueryClient();

  const [filterMode, setFilterMode] = useState<ContractFilterMode>("ALL");
  const [dueWindowDays, setDueWindowDays] = useState<number>(30);
  const [contractSearch, setContractSearch] = useState<string>("");
  const [attemptFilter, setAttemptFilter] = useState<AttemptFilterMode>("ALL");
  const [showCreateForm, setShowCreateForm] = useState<boolean>(
    Boolean(initialCustomerId),
  );
  const [showDraftForm, setShowDraftForm] = useState<boolean>(false);

  const [selectedContractId, setSelectedContractId] = useState<string>(
    initialContractId,
  );
  const [selectedAttemptId, setSelectedAttemptId] = useState<string>("");

  // Email draft editor state (preserved from main)
  const [isEditingEmail, setIsEditingEmail] = useState<boolean>(false);
  const [emailSubject, setEmailSubject] = useState<string>("");
  const [emailBody, setEmailBody] = useState<string>("");

  // New contract form state
  const [customerId, setCustomerId] = useState<string>(initialCustomerId);
  const [contractNumber, setContractNumber] = useState<string>("");
  const [contractStatus, setContractStatus] = useState<string>("ACTIVE");
  const [startDate, setStartDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [endDate, setEndDate] = useState<string>(() => {
    const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    return nextYear.toISOString().slice(0, 10);
  });
  const [renewalDate, setRenewalDate] = useState<string>(() => {
    const inTwoWeeks = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    return inTwoWeeks.toISOString().slice(0, 10);
  });
  const [amount, setAmount] = useState<string>("12000");

  // New renewal draft form state
  const [draftRecommendation, setDraftRecommendation] = useState<string>("");
  const [draftContent, setDraftContent] = useState<string>("");

  // Approval attestation state
  const [consentGranted, setConsentGranted] = useState<boolean>(false);
  const [consentEvidenceReference, setConsentEvidenceReference] =
    useState<string>("");
  const [templateApproved, setTemplateApproved] = useState<boolean>(false);
  const [policyApproved, setPolicyApproved] = useState<boolean>(false);
  const [approvalComment, setApprovalComment] = useState<string>("");

  const customersQuery = useQuery({
    queryKey: ["customers", "renewals-workbench"],
    queryFn: () => getCustomers({ limit: 100, page: 1 }),
  });

  const contractsQuery = useQuery({
    queryKey: ["customer-contracts", filterMode, dueWindowDays],
    queryFn: () =>
      filterMode === "DUE"
        ? getDueContracts(dueWindowDays)
        : listContracts(),
  });

  const customersMap = useMemo(() => {
    const map = new Map<
      string,
      { name: string; companyName: string | null; email: string }
    >();
    for (const c of customersQuery.data?.data ?? []) {
      map.set(c.id, {
        name: c.name,
        companyName: c.companyName,
        email: c.email,
      });
    }
    return map;
  }, [customersQuery.data?.data]);

  const rawContracts = useMemo(
    () => contractsQuery.data ?? [],
    [contractsQuery.data],
  );

  const filteredContracts = useMemo(() => {
    const query = contractSearch.trim().toLowerCase();
    return rawContracts.filter((contract) => {
      if (
        filterMode === "PENDING_RENEWAL" &&
        contract.status.toUpperCase() !== "PENDING_RENEWAL"
      ) {
        return false;
      }
      if (!query) return true;
      const customerInfo = customersMap.get(contract.customerId);
      return (
        contract.contractNumber.toLowerCase().includes(query) ||
        (customerInfo?.name ?? "").toLowerCase().includes(query) ||
        (customerInfo?.companyName ?? "").toLowerCase().includes(query) ||
        (customerInfo?.email ?? "").toLowerCase().includes(query)
      );
    });
  }, [rawContracts, filterMode, contractSearch, customersMap]);

  const activeContract: CustomerContract | null = useMemo(() => {
    if (filteredContracts.length === 0) return null;
    if (selectedContractId) {
      const found = filteredContracts.find((c) => c.id === selectedContractId);
      if (found) return found;
    }
    return filteredContracts[0];
  }, [filteredContracts, selectedContractId]);

  const attemptsQuery = useQuery({
    queryKey: ["renewal-attempts", activeContract?.id],
    queryFn: () => listRenewalAttempts(activeContract!.id),
    enabled: Boolean(activeContract?.id),
  });

  const approvalTasksQuery = useQuery({
    queryKey: ["renewal-approval-tasks", activeContract?.id],
    queryFn: () => listApprovalTasks(activeContract!.id),
    enabled: Boolean(activeContract?.id),
  });

  const attempts = useMemo(
    () =>
      (attemptsQuery.data ?? []).filter(
        (attempt) => !attempt.idempotencyKey?.startsWith("audit-"),
      ),
    [attemptsQuery.data],
  );

  const attemptCounts = useMemo(
    () => ({
      ALL: attempts.length,
      PENDING_APPROVAL: attempts.filter((a) =>
        matchesAttemptFilter(a.status, "PENDING_APPROVAL"),
      ).length,
      APPROVED: attempts.filter((a) =>
        matchesAttemptFilter(a.status, "APPROVED"),
      ).length,
      SENT: attempts.filter((a) => a.status.toUpperCase() === "SENT").length,
      ISSUES: attempts.filter((a) => matchesAttemptFilter(a.status, "ISSUES"))
        .length,
    }),
    [attempts],
  );

  const filteredAttempts = useMemo(
    () =>
      attempts.filter((attempt) =>
        matchesAttemptFilter(attempt.status, attemptFilter),
      ),
    [attempts, attemptFilter],
  );

  const activeAttempt: RenewalAttempt | null = useMemo(() => {
    if (filteredAttempts.length === 0) return null;
    if (selectedAttemptId) {
      const found = filteredAttempts.find((a) => a.id === selectedAttemptId);
      if (found) return found;
    }
    return filteredAttempts[0];
  }, [filteredAttempts, selectedAttemptId]);

  const linkedApprovalTasks = useMemo(
    () =>
      (approvalTasksQuery.data ?? []).filter(
        (task) => task.metadata?.draftId === activeAttempt?.id,
      ),
    [approvalTasksQuery.data, activeAttempt?.id],
  );

  const emailDraftIsLocked = Boolean(
    activeAttempt &&
      (["SENT", "PROCESSING", "UNKNOWN"].includes(
        activeAttempt.status.toUpperCase(),
      ) ||
        activeAttempt.validationResult?.deliveryClaim),
  );

  const createContractMutation = useMutation({
    mutationFn: () =>
      createContract({
        customerId,
        contractNumber: contractNumber.trim(),
        status: contractStatus,
        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate).toISOString(),
        renewalDate: renewalDate
          ? new Date(renewalDate).toISOString()
          : undefined,
        amount: amount.trim() ? Number(amount) : undefined,
      }),
    onSuccess: (created) => {
      setContractNumber("");
      setSelectedContractId(created.id);
      setShowCreateForm(false);
      void queryClient.invalidateQueries({ queryKey: ["customer-contracts"] });
    },
  });

  const createAttemptMutation = useMutation({
    mutationFn: () => {
      const urgencyInfo = computeUrgencyLabel(activeContract!.renewalDate);
      return createRenewalAttempt(activeContract!.id, {
        contractId: activeContract!.id,
        customerId: activeContract!.customerId,
        renewalDate: activeContract!.renewalDate ?? undefined,
        urgency: urgencyInfo.level,
        recommendation:
          draftRecommendation.trim() ||
          `Propose renewal for contract ${activeContract!.contractNumber} prior to ${formatDate(activeContract!.renewalDate)}.`,
        draftContent:
          draftContent.trim() ||
          `Dear Customer, your contract ${activeContract!.contractNumber} is scheduled for renewal on ${formatDate(activeContract!.renewalDate)} with value ${formatMoney(activeContract!.amount)}. Please review our renewal terms.`,
        idempotencyKey: createIdempotencyKey(
          `renewal:${activeContract!.id}:draft`,
        ),
      });
    },
    onSuccess: (created) => {
      setDraftRecommendation("");
      setDraftContent("");
      setShowDraftForm(false);
      setAttemptFilter("ALL");
      setIsEditingEmail(false);
      setSelectedAttemptId(created.id);
      void queryClient.invalidateQueries({
        queryKey: ["renewal-attempts", activeContract?.id],
      });
    },
  });

  const updateAttemptMutation = useMutation({
    mutationFn: (input: { attemptId: string; draftContent: string }) =>
      updateRenewalAttempt(input.attemptId, {
        draftContent: input.draftContent,
      }),
    onSuccess: () => {
      setIsEditingEmail(false);
      setAttemptFilter("PENDING_APPROVAL");
      setConsentGranted(false);
      setConsentEvidenceReference("");
      setTemplateApproved(false);
      setPolicyApproved(false);
      setApprovalComment("");
      void queryClient.invalidateQueries({
        queryKey: ["renewal-attempts", activeContract?.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["renewal-approval-tasks", activeContract?.id],
      });
    },
  });

  const approveAttemptMutation = useMutation({
    mutationFn: (attemptId: string) =>
      approveRenewalAttempt(attemptId, {
        consentGranted,
        consentEvidenceReference: consentEvidenceReference.trim(),
        templateApproved,
        policyApproved,
        comment: approvalComment.trim() || undefined,
      }),
    onSuccess: () => {
      setApprovalComment("");
      setAttemptFilter("APPROVED");
      setConsentGranted(false);
      setConsentEvidenceReference("");
      setTemplateApproved(false);
      setPolicyApproved(false);
      void queryClient.invalidateQueries({
        queryKey: ["renewal-attempts", activeContract?.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["renewal-approval-tasks", activeContract?.id],
      });
    },
  });

  const handleCreateContract = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!customerId || !contractNumber.trim() || !startDate || !endDate) return;
    createContractMutation.mutate();
  };

  const handleCreateAttempt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeContract) return;
    createAttemptMutation.mutate();
  };

  const beginEmailEdit = () => {
    if (!activeAttempt || emailDraftIsLocked) return;
    const parsed = splitRenewalEmail(
      activeAttempt.draftContent,
      activeContract?.contractNumber ?? "",
    );
    setEmailSubject(parsed.subject);
    setEmailBody(parsed.body);
    setIsEditingEmail(true);
    updateAttemptMutation.reset();
  };

  const saveEmailEdit = () => {
    if (!activeAttempt || !emailSubject.trim() || !emailBody.trim()) return;
    updateAttemptMutation.mutate({
      attemptId: activeAttempt.id,
      draftContent: `Subject: ${emailSubject.trim()}\n\n${emailBody.trim()}`,
    });
  };

  const activeUrgency = activeContract
    ? computeUrgencyLabel(activeContract.renewalDate)
    : null;

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6"
    >
      <PageHeading
        eyebrow="OPERATIONS / CONTRACT LIFECYCLE"
        title="Contract Renewals Workbench"
        description="Monitor contracts approaching renewal windows, filter pending approval vs. sent proposals, edit email drafts, and record audited consent, template, and policy approvals (WF13)."
      >
        <PageHeadingMetric
          label="Outreach policy"
          value="Fail-closed"
          note="consent, template & policy verified"
        />
      </PageHeading>

      {/* Top Action Bar & Collapsible Contract Registration */}
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-base font-bold text-[#17221c]">
                Contract Register ({filteredContracts.length})
              </h2>
              <p className="text-sm text-gray-500">
                Select a contract to review renewal drafts, pending approvals,
                and sent outreach.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void contractsQuery.refetch()}
                disabled={contractsQuery.isFetching}
              >
                <RefreshCw
                  className={
                    contractsQuery.isFetching ? "animate-spin" : undefined
                  }
                />
                Refresh
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setShowCreateForm((prev) => !prev)}
              >
                <Plus />
                New Contract
                {showCreateForm ? (
                  <ChevronUp className="size-4" />
                ) : (
                  <ChevronDown className="size-4" />
                )}
              </Button>
            </div>
          </div>

          {showCreateForm ? (
            <form
              onSubmit={handleCreateContract}
              className="space-y-4 rounded-xl border border-[#e2e8e4] bg-[var(--app-canvas)] p-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#17221c]">
                  Register a customer contract
                </h3>
                <span className="text-xs text-gray-500">
                  Scanned daily by WF13
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="new-contract-customer">Customer account</Label>
                  <Select
                    id="new-contract-customer"
                    value={customerId}
                    onChange={(event) => setCustomerId(event.target.value)}
                    required
                  >
                    <option value="">Choose a customer…</option>
                    {(customersQuery.data?.data ?? []).map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name} · {customer.companyName || customer.email}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-contract-number">Contract number</Label>
                  <Input
                    id="new-contract-number"
                    placeholder="CTR-2026-001"
                    value={contractNumber}
                    onChange={(event) => setContractNumber(event.target.value)}
                    maxLength={100}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-contract-status">Status</Label>
                  <Select
                    id="new-contract-status"
                    value={contractStatus}
                    onChange={(event) => setContractStatus(event.target.value)}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="PENDING_RENEWAL">PENDING_RENEWAL</option>
                    <option value="RENEWED">RENEWED</option>
                    <option value="EXPIRED">EXPIRED</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-contract-start">Start date</Label>
                  <Input
                    id="new-contract-start"
                    type="date"
                    value={startDate}
                    onChange={(event) => setStartDate(event.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-contract-end">End date</Label>
                  <Input
                    id="new-contract-end"
                    type="date"
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-contract-renewal">
                    Scheduled renewal date
                  </Label>
                  <Input
                    id="new-contract-renewal"
                    type="date"
                    value={renewalDate}
                    onChange={(event) => setRenewalDate(event.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-contract-amount">Contract value (USD)</Label>
                  <Input
                    id="new-contract-amount"
                    type="number"
                    min={0}
                    step="0.01"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder="12000"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCreateForm(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    !customerId ||
                    !contractNumber.trim() ||
                    createContractMutation.isPending
                  }
                >
                  {createContractMutation.isPending ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <FileText />
                  )}
                  {createContractMutation.isPending
                    ? "Saving contract…"
                    : "Create contract"}
                </Button>
              </div>

              {createContractMutation.isError ? (
                <p className="text-sm font-medium text-red-600" role="alert">
                  {getApiErrorMessage(createContractMutation.error)}
                </p>
              ) : null}
            </form>
          ) : null}

          {/* Contract Filters */}
          <div className="flex flex-col gap-3 border-t border-[#edf0ee] pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "ALL", label: "All contracts" },
                  { id: "DUE", label: "Due for renewal" },
                  { id: "PENDING_RENEWAL", label: "Pending renewal" },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  size="sm"
                  variant={filterMode === tab.id ? "default" : "outline"}
                  onClick={() => setFilterMode(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}

              {filterMode === "DUE" ? (
                <Select
                  className="w-48"
                  aria-label="Renewal window days"
                  value={String(dueWindowDays)}
                  onChange={(event) =>
                    setDueWindowDays(Number(event.target.value) || 30)
                  }
                >
                  <option value="7">Next 7 days (CRITICAL)</option>
                  <option value="14">Next 14 days</option>
                  <option value="30">Next 30 days (HIGH)</option>
                  <option value="60">Next 60 days (MEDIUM)</option>
                  <option value="90">Next 90 days</option>
                </Select>
              ) : null}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" />
              <Input
                className="pl-9"
                placeholder="Search contract # or customer…"
                value={contractSearch}
                onChange={(event) => setContractSearch(event.target.value)}
              />
            </div>
          </div>

          {/* Contract Selector Strip */}
          {contractsQuery.isLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-gray-500">
              <Loader2 className="size-4 animate-spin text-[var(--app-accent)]" />
              Loading customer contracts…
            </div>
          ) : contractsQuery.isError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              {getApiErrorMessage(contractsQuery.error)}
            </div>
          ) : filteredContracts.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#d7e4db] bg-[var(--app-canvas)] px-4 py-8 text-center">
              <CalendarClock className="size-6 text-gray-400" />
              <p className="text-sm font-semibold text-[#17221c]">
                No contracts match this filter
              </p>
              <p className="text-xs text-gray-500">
                Switch filter mode, clear search, or register a new contract.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredContracts.map((contract) => {
                const customerInfo = customersMap.get(contract.customerId);
                const urgency = computeUrgencyLabel(contract.renewalDate);
                const isSelected = activeContract?.id === contract.id;

                return (
                  <button
                    key={contract.id}
                    type="button"
                    onClick={() => {
                      setSelectedContractId(contract.id);
                      setSelectedAttemptId("");
                      setIsEditingEmail(false);
                    }}
                    className={`flex flex-col justify-between gap-2 rounded-xl border p-4 text-left transition ${
                      isSelected
                        ? "border-[var(--app-accent)] bg-emerald-50/40 ring-2 ring-[var(--app-accent)]/20"
                        : "border-[#e2e8e4] bg-white hover:border-[#173b2b]/40 hover:bg-[#f9fbfa]"
                    }`}
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#17221c]">
                          {contract.contractNumber}
                        </p>
                        <p className="truncate text-sm text-gray-600">
                          {customerInfo?.name ??
                            `Customer ${contract.customerId.slice(0, 8)}`}
                        </p>
                      </div>
                      <Badge tone={contractStatusTone(contract.status)}>
                        {formatStatusLabel(contract.status)}
                      </Badge>
                    </div>

                    <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-[#edf0ee] pt-2 text-xs text-gray-600">
                      <span className="font-semibold text-[#17221c]">
                        {formatMoney(contract.amount)}
                      </span>
                      <span>
                        Renewal: {formatDate(contract.renewalDate)} ·{" "}
                        <span className="font-semibold">{urgency.level}</span>
                        {urgency.days !== null ? ` (${urgency.days}d)` : ""}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Active Contract Renewal Drafts & Audited Approval Gate */}
      {activeContract ? (
        <Card>
          <CardContent className="space-y-6 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#edf0ee] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {activeContract.contractNumber}
                  </span>
                  <Badge tone={contractStatusTone(activeContract.status)}>
                    {formatStatusLabel(activeContract.status)}
                  </Badge>
                  {activeUrgency ? (
                    <Badge tone={activeUrgency.tone}>
                      {activeUrgency.level}
                      {activeUrgency.days !== null
                        ? ` · ${activeUrgency.days}d`
                        : ""}
                    </Badge>
                  ) : null}
                </div>
                <h2 className="text-lg font-bold text-[#17221c]">
                  Renewal Drafts &amp; Audited Approval Gate (WF13)
                </h2>
                <p className="text-sm text-gray-500">
                  Value:{" "}
                  <strong className="text-[#17221c]">
                    {formatMoney(activeContract.amount)}
                  </strong>{" "}
                  · Term: {formatDate(activeContract.startDate)} →{" "}
                  {formatDate(activeContract.endDate)} · Renewal:{" "}
                  {formatDate(activeContract.renewalDate)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowDraftForm((prev) => !prev)}
                >
                  <Plus />
                  New Draft
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/customers/${activeContract.customerId}`}>
                    Customer Profile
                    <ArrowUpRight />
                  </Link>
                </Button>
              </div>
            </div>

            {showDraftForm ? (
              <form
                onSubmit={handleCreateAttempt}
                className="space-y-4 rounded-xl border border-[#e2e8e4] bg-[var(--app-canvas)] p-4"
              >
                <h3 className="text-sm font-bold text-[#17221c]">
                  Record a new renewal proposal draft
                </h3>
                <div className="space-y-1.5">
                  <Label htmlFor="draft-rec">
                    Renewal strategy / recommendation
                  </Label>
                  <Input
                    id="draft-rec"
                    placeholder="Offer 12-month renewal with priority SLA support"
                    value={draftRecommendation}
                    onChange={(event) =>
                      setDraftRecommendation(event.target.value)
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="draft-msg">
                    Draft outreach message (must reference{" "}
                    {activeContract.contractNumber})
                  </Label>
                  <Textarea
                    id="draft-msg"
                    rows={4}
                    placeholder={`Include contract number ${activeContract.contractNumber} in the message body for grounding verification.`}
                    value={draftContent}
                    onChange={(event) => setDraftContent(event.target.value)}
                  />
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowDraftForm(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={createAttemptMutation.isPending}
                  >
                    {createAttemptMutation.isPending ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <Plus />
                    )}
                    {createAttemptMutation.isPending
                      ? "Recording draft…"
                      : "Save renewal draft"}
                  </Button>
                </div>
                {createAttemptMutation.isError ? (
                  <p className="text-sm font-medium text-red-600" role="alert">
                    {getApiErrorMessage(createAttemptMutation.error)}
                  </p>
                ) : null}
              </form>
            ) : null}

            {/* Attempt Status Filter Tabs (Pending Approval vs Sent) */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "ALL", label: `All (${attemptCounts.ALL})` },
                  {
                    id: "PENDING_APPROVAL",
                    label: `Pending Approval (${attemptCounts.PENDING_APPROVAL})`,
                  },
                  {
                    id: "APPROVED",
                    label: `Approved (${attemptCounts.APPROVED})`,
                  },
                  { id: "SENT", label: `Sent (${attemptCounts.SENT})` },
                  { id: "ISSUES", label: `Failed (${attemptCounts.ISSUES})` },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  size="sm"
                  variant={attemptFilter === tab.id ? "default" : "outline"}
                  onClick={() => {
                    setAttemptFilter(tab.id);
                    setSelectedAttemptId("");
                    setIsEditingEmail(false);
                  }}
                >
                  {tab.label}
                </Button>
              ))}
            </div>

            {attemptsQuery.isLoading ? (
              <div className="flex items-center gap-2 py-8 text-sm text-gray-500">
                <Loader2 className="size-4 animate-spin text-[var(--app-accent)]" />
                Loading renewal drafts…
              </div>
            ) : attemptsQuery.isError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
              >
                {getApiErrorMessage(attemptsQuery.error)}
              </div>
            ) : filteredAttempts.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#d7e4db] bg-[var(--app-canvas)] px-4 py-10 text-center">
                <ClipboardCheck className="size-6 text-gray-400" />
                <p className="text-sm font-semibold text-[#17221c]">
                  {attempts.length === 0
                    ? "No renewal proposals recorded yet"
                    : "No proposals in this status"}
                </p>
                <p className="text-sm text-gray-500">
                  {attempts.length === 0
                    ? `WF13 will add a proposal when ${activeContract.contractNumber} enters its renewal window.`
                    : "Choose another status filter above to see this contract's other renewal activity."}
                </p>
              </div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Left Column: Drafts List */}
                <div className="space-y-3 lg:col-span-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Renewal Drafts ({filteredAttempts.length})
                  </h3>

                  <div className="space-y-2.5">
                    {filteredAttempts.map((attempt) => {
                      const isSelected = activeAttempt?.id === attempt.id;
                      return (
                        <button
                          key={attempt.id}
                          type="button"
                          onClick={() => {
                            setSelectedAttemptId(attempt.id);
                            setIsEditingEmail(false);
                          }}
                          className={`w-full space-y-2 rounded-xl border p-4 text-left transition ${
                            isSelected
                              ? "border-[var(--app-accent)] bg-emerald-50/40 ring-2 ring-[var(--app-accent)]/20"
                              : "border-[#e2e8e4] bg-white hover:border-[#173b2b]/40 hover:bg-[#f9fbfa]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-bold text-[#17221c]">
                              {attempt.urgency ?? "STANDARD"} ·{" "}
                              {formatDate(attempt.createdAt)}
                            </span>
                            <Badge tone={attemptStatusTone(attempt.status)}>
                              {formatStatusLabel(attempt.status)}
                            </Badge>
                          </div>

                          <p className="line-clamp-2 text-sm leading-relaxed text-gray-600">
                            {attempt.recommendation ||
                              attempt.draftContent ||
                              attempt.idempotencyKey}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: Readable Proposal & Approval Gate */}
                <div className="space-y-5 lg:col-span-7">
                  {activeAttempt ? (
                    <div className="space-y-5 rounded-2xl border border-[#e2e8e4] bg-white p-5 sm:p-6">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf0ee] pb-4">
                        <div>
                          <p className="font-mono text-xs text-gray-500">
                            Draft ID: {activeAttempt.id.slice(0, 8)}
                          </p>
                          <h3 className="mt-0.5 text-base font-bold text-[#17221c]">
                            Proposal Review &amp; Approval
                          </h3>
                        </div>
                        <Badge tone={attemptStatusTone(activeAttempt.status)}>
                          {activeAttempt.status === "SENT" ? (
                            <Send className="size-3" />
                          ) : null}
                          {formatStatusLabel(activeAttempt.status)}
                        </Badge>
                      </div>

                      {activeAttempt.recommendation ? (
                        <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-900">
                            <Sparkles className="size-3.5" />
                            AI Recommendation
                          </p>
                          <p className="text-sm leading-relaxed text-[#17221c]">
                            {activeAttempt.recommendation}
                          </p>
                        </div>
                      ) : null}

                      {/* Email Content Viewer / Editor (preserved from main) */}
                      <div className="space-y-3 rounded-xl border border-[#e2e8e4] bg-[var(--app-canvas)] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                              Email content
                            </p>
                            <p className="text-xs text-gray-500">
                              Review the subject and message before approving.
                            </p>
                          </div>
                          {!isEditingEmail ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={emailDraftIsLocked}
                              onClick={beginEmailEdit}
                            >
                              <Pencil className="size-3.5" />
                              Edit email
                            </Button>
                          ) : null}
                        </div>

                        {isEditingEmail ? (
                          <div className="space-y-3 border-t border-[#e2e8e4] pt-3">
                            <div className="space-y-1.5">
                              <Label htmlFor="edit-email-subject">
                                Email subject
                              </Label>
                              <Input
                                id="edit-email-subject"
                                maxLength={200}
                                value={emailSubject}
                                onChange={(event) =>
                                  setEmailSubject(event.target.value)
                                }
                                required
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="edit-email-body">
                                Email message
                              </Label>
                              <Textarea
                                id="edit-email-body"
                                rows={8}
                                maxLength={20000}
                                value={emailBody}
                                onChange={(event) =>
                                  setEmailBody(event.target.value)
                                }
                                required
                              />
                            </div>
                            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                              Saving changes resets the previous approval. Review
                              the updated email and approve it again.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                disabled={
                                  updateAttemptMutation.isPending ||
                                  !emailSubject.trim() ||
                                  !emailBody.trim()
                                }
                                onClick={saveEmailEdit}
                              >
                                {updateAttemptMutation.isPending ? (
                                  <Loader2 className="animate-spin" />
                                ) : null}
                                {updateAttemptMutation.isPending
                                  ? "Saving changes…"
                                  : "Save email changes"}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={updateAttemptMutation.isPending}
                                onClick={() => setIsEditingEmail(false)}
                              >
                                Cancel
                              </Button>
                            </div>
                            {updateAttemptMutation.isError ? (
                              <p
                                className="text-sm font-medium text-red-600"
                                role="alert"
                              >
                                {getApiErrorMessage(updateAttemptMutation.error)}
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <div className="space-y-3 border-t border-[#e2e8e4] pt-3">
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                                Subject
                              </p>
                              <p className="mt-1 text-sm font-semibold text-[#17221c]">
                                {
                                  splitRenewalEmail(
                                    activeAttempt.draftContent,
                                    activeContract.contractNumber,
                                  ).subject
                                }
                              </p>
                            </div>
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                                Message
                              </p>
                              <div className="mt-1 rounded-lg border border-[#e2e8e4] bg-white p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-[#17221c]">
                                {splitRenewalEmail(
                                  activeAttempt.draftContent,
                                  activeContract.contractNumber,
                                ).body || "No email body has been saved."}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl border border-[#edf0ee] bg-[#f8faf9] px-4 py-3 text-xs leading-relaxed text-gray-600">
                        <span className="font-semibold text-[#17221c]">
                          Idempotency key:
                        </span>{" "}
                        <code className="font-mono break-all">
                          {activeAttempt.idempotencyKey}
                        </code>
                        {activeAttempt.communicationId ? (
                          <span className="ml-2">
                            · Provider ID:{" "}
                            <code className="font-mono">
                              {activeAttempt.communicationId}
                            </code>
                          </span>
                        ) : null}
                      </div>

                      {activeAttempt.errorMessage ? (
                        <div
                          role="alert"
                          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                        >
                          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                          <div>
                            <p className="font-semibold">
                              {activeAttempt.errorCode ?? "Delivery Error"}
                            </p>
                            <p className="mt-0.5 leading-relaxed">
                              {activeAttempt.errorMessage}
                            </p>
                          </div>
                        </div>
                      ) : null}

                      {activeAttempt.status === "SENT" ? (
                        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
                          <CheckCircle2 className="size-4 shrink-0 text-emerald-700" />
                          <span>
                            This renewal proposal has been approved and sent to
                            the customer.
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-4 rounded-xl border border-[#d7e4db] bg-[#f8faf9] p-5">
                          <div className="flex items-start gap-2.5 text-sm leading-relaxed text-[#17221c]">
                            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-[var(--app-accent)]" />
                            <div>
                              <p className="font-bold">
                                Audited Human Approval Gate
                              </p>
                              <p className="mt-0.5 text-xs leading-relaxed text-gray-600">
                                Verify customer consent evidence, contract
                                grounding ({activeContract.contractNumber}), and
                                commercial policy before approving outreach.
                              </p>
                            </div>
                          </div>

                          <div className="space-y-3">
                            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[#e2e8e4] bg-white p-3 text-sm leading-relaxed text-[#17221c] hover:bg-[#f9fbfa]">
                              <input
                                type="checkbox"
                                className="mt-1 size-4 shrink-0 accent-[#173b2b]"
                                checked={consentGranted}
                                onChange={(event) =>
                                  setConsentGranted(event.target.checked)
                                }
                              />
                              <span>
                                <strong>Explicit customer consent verified</strong>{" "}
                                — Recorded consent evidence was checked outside
                                this form.
                              </span>
                            </label>

                            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[#e2e8e4] bg-white p-3 text-sm leading-relaxed text-[#17221c] hover:bg-[#f9fbfa]">
                              <input
                                type="checkbox"
                                className="mt-1 size-4 shrink-0 accent-[#173b2b]"
                                checked={templateApproved}
                                onChange={(event) =>
                                  setTemplateApproved(event.target.checked)
                                }
                              />
                              <span>
                                <strong>Communication template approved</strong> —
                                Draft references contract{" "}
                                {activeContract.contractNumber}.
                              </span>
                            </label>

                            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[#e2e8e4] bg-white p-3 text-sm leading-relaxed text-[#17221c] hover:bg-[#f9fbfa]">
                              <input
                                type="checkbox"
                                className="mt-1 size-4 shrink-0 accent-[#173b2b]"
                                checked={policyApproved}
                                onChange={(event) =>
                                  setPolicyApproved(event.target.checked)
                                }
                              />
                              <span>
                                <strong>Commercial renewal policy verified</strong>{" "}
                                — Terms and renewal window comply with policy.
                              </span>
                            </label>
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor="consent-ref">
                              Consent evidence reference (required)
                            </Label>
                            <Input
                              id="consent-ref"
                              maxLength={200}
                              placeholder="CRM consent record ID, signed form reference, or source ticket"
                              value={consentEvidenceReference}
                              onChange={(event) =>
                                setConsentEvidenceReference(event.target.value)
                              }
                              required
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor="approval-comment">
                              Reviewer comment (optional)
                            </Label>
                            <Textarea
                              id="approval-comment"
                              rows={2}
                              maxLength={500}
                              placeholder="Record audit note for this renewal approval decision."
                              value={approvalComment}
                              onChange={(event) =>
                                setApprovalComment(event.target.value)
                              }
                            />
                          </div>

                          {activeAttempt.validationResult?.grounded === false ? (
                            <div
                              className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
                              role="alert"
                            >
                              <p className="font-semibold">
                                Contract grounding validation failed
                              </p>
                              <p className="mt-1 text-xs leading-relaxed">
                                This draft failed contract grounding checks and
                                cannot be approved yet. Please edit the email
                                content to reference contract{" "}
                                <strong>{activeContract.contractNumber}</strong>{" "}
                                and remove any unresolved{" "}
                                <code>{"{{...}}"}</code> placeholders, then save
                                before approving.
                              </p>
                            </div>
                          ) : null}

                          <Button
                            type="button"
                            className="w-full sm:w-auto"
                            disabled={
                              approveAttemptMutation.isPending ||
                              isEditingEmail ||
                              activeAttempt.validationResult?.grounded ===
                                false ||
                              !consentGranted ||
                              !consentEvidenceReference.trim() ||
                              !templateApproved ||
                              !policyApproved
                            }
                            onClick={() =>
                              approveAttemptMutation.mutate(activeAttempt.id)
                            }
                          >
                            {approveAttemptMutation.isPending ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <ShieldCheck />
                            )}
                            {approveAttemptMutation.isPending
                              ? "Recording audited approval…"
                              : activeAttempt.status === "APPROVED"
                                ? "Re-verify & update approval"
                                : "Approve renewal attempt"}
                          </Button>

                          {approveAttemptMutation.isError ? (
                            <p
                              className="text-sm font-medium text-red-600"
                              role="alert"
                            >
                              {getApiErrorMessage(approveAttemptMutation.error)}
                            </p>
                          ) : null}

                          {approveAttemptMutation.isSuccess ? (
                            <p className="text-sm font-medium text-emerald-700">
                              Renewal draft approval recorded and audited in
                              backend.
                            </p>
                          ) : null}
                        </div>
                      )}
                    </div>
                  ) : null}

                  {linkedApprovalTasks.length > 0 ? (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        Approval task for this proposal (
                        {linkedApprovalTasks.length})
                      </h3>
                      <div className="overflow-x-auto rounded-xl border border-[#e2e8e4]">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-[#edf0ee] bg-[#f8faf9] text-xs uppercase text-gray-500">
                            <tr>
                              <th className="px-4 py-2.5 font-semibold">
                                Task type
                              </th>
                              <th className="px-4 py-2.5 font-semibold">
                                Priority
                              </th>
                              <th className="px-4 py-2.5 font-semibold">
                                Status
                              </th>
                              <th className="px-4 py-2.5 font-semibold">
                                Notes
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#f1f4f2] bg-white">
                            {linkedApprovalTasks.map((task) => (
                              <tr key={task.id}>
                                <td className="px-4 py-2.5 font-mono text-xs">
                                  {task.taskType}
                                </td>
                                <td className="px-4 py-2.5">{task.priority}</td>
                                <td className="px-4 py-2.5">{task.status}</td>
                                <td className="px-4 py-2.5 text-gray-600">
                                  {task.notes ?? "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}

export default function RenewalsPage() {
  return (
    <Suspense
      fallback={
        <main
          id="main-content"
          className="mx-auto flex w-full max-w-7xl items-center gap-2 px-6 py-12 text-sm text-gray-500"
        >
          <Loader2 className="size-4 animate-spin text-[var(--app-accent)]" />
          Loading contract renewals workbench…
        </main>
      }
    >
      <RenewalsWorkbenchContent />
    </Suspense>
  );
}
