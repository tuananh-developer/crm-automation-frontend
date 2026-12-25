"use client";

import Link from "next/link";
import { Suspense, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Plus,
  RefreshCw,
  ShieldCheck,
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
import type { CustomerContract, RenewalAttempt } from "@/types/renewal";
import { PageHeading, PageHeadingMetric } from "@/components/workspace/PageHeading";
import styles from "@/components/workspace/workspace.module.css";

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

type RenewalAttemptFilter =
  | "ALL"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "SENT"
  | "ISSUES";

function splitRenewalEmail(content: string | null, contractNumber: string) {
  const raw = content?.trim() ?? "";
  const match = /^Subject:\s*(.+)\r?\n(?:\r?\n)?/i.exec(raw);
  return {
    subject: match?.[1]?.trim() || `Contract Renewal Proposal — ${contractNumber}`,
    body: match ? raw.slice(match[0].length).trim() : raw,
  };
}

function matchesAttemptFilter(
  status: string,
  filter: RenewalAttemptFilter,
): boolean {
  const value = status.toUpperCase();
  if (filter === "ALL") return true;
  if (filter === "PENDING_APPROVAL") {
    return value === "DRAFT" || value === "PENDING_APPROVAL";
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
} {
  if (!renewalDate) return { level: "UNSCHEDULED", days: null };
  const target = new Date(renewalDate);
  if (Number.isNaN(target.getTime())) return { level: "UNKNOWN", days: null };
  const diffDays = Math.ceil(
    (target.getTime() - Date.now()) / (24 * 60 * 60 * 1000),
  );
  if (diffDays < 0) return { level: "EXPIRED", days: diffDays };
  if (diffDays <= 7) return { level: "CRITICAL", days: diffDays };
  if (diffDays <= 30) return { level: "HIGH", days: diffDays };
  if (diffDays <= 60) return { level: "MEDIUM", days: diffDays };
  return { level: "LOW", days: diffDays };
}

function renewalStatusClass(colorClass: string): string {
  return `${styles.status} ${colorClass} ${styles.renewalStatusBadge}`;
}

function formatStatusLabel(status: string): string {
  const label = status.toLowerCase().replaceAll("_", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function contractStatusClass(status: string): string {
  const upper = status.toUpperCase();
  if (upper === "ACTIVE" || upper === "RENEWED") {
    return renewalStatusClass(styles.statusGreen);
  }
  if (upper === "PENDING_RENEWAL") {
    return renewalStatusClass(styles.statusAmber);
  }
  if (upper === "EXPIRED" || upper === "CANCELLED") {
    return renewalStatusClass(styles.statusRed);
  }
  return renewalStatusClass(styles.statusBlue);
}

function attemptStatusClass(status: string): string {
  const upper = status.toUpperCase();
  if (upper === "APPROVED" || upper === "SENT") {
    return renewalStatusClass(styles.statusGreen);
  }
  if (
    upper === "DRAFT" ||
    upper === "PROCESSING" ||
    upper === "PENDING_APPROVAL"
  ) {
    return renewalStatusClass(styles.statusAmber);
  }
  if (
    upper === "FAILED" ||
    upper === "PERMANENT_FAILURE" ||
    upper === "RETRYABLE_FAILURE" ||
    upper === "UNKNOWN"
  ) {
    return renewalStatusClass(styles.statusRed);
  }
  return renewalStatusClass(styles.statusBlue);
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

  const [filterMode, setFilterMode] = useState<"ALL" | "DUE">("ALL");
  const [dueWindowDays, setDueWindowDays] = useState<number>(30);
  const [selectedContractId, setSelectedContractId] = useState<string>(
    initialContractId,
  );
  const [selectedAttemptId, setSelectedAttemptId] = useState<string>("");
  const [attemptFilter, setAttemptFilter] = useState<RenewalAttemptFilter>("ALL");
  const [isEditingEmail, setIsEditingEmail] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");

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
  const [consentEvidenceReference, setConsentEvidenceReference] = useState<string>("");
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
    const map = new Map<string, { name: string; companyName: string | null; email: string }>();
    for (const c of customersQuery.data?.data ?? []) {
      map.set(c.id, {
        name: c.name,
        companyName: c.companyName,
        email: c.email,
      });
    }
    return map;
  }, [customersQuery.data?.data]);

  const contracts = useMemo(
    () => contractsQuery.data ?? [],
    [contractsQuery.data],
  );

  const activeContract: CustomerContract | null = useMemo(() => {
    if (contracts.length === 0) return null;
    if (selectedContractId) {
      const found = contracts.find((c) => c.id === selectedContractId);
      if (found) return found;
    }
    return contracts[0];
  }, [contracts, selectedContractId]);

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

  const visibleAttempts = useMemo(
    () =>
      attempts.filter((attempt) =>
        matchesAttemptFilter(attempt.status, attemptFilter),
      ),
    [attempts, attemptFilter],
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
      ISSUES: attempts.filter((a) =>
        matchesAttemptFilter(a.status, "ISSUES"),
      ).length,
    }),
    [attempts],
  );

  const activeAttempt: RenewalAttempt | null = useMemo(() => {
    if (visibleAttempts.length === 0) return null;
    if (selectedAttemptId) {
      const found = visibleAttempts.find((a) => a.id === selectedAttemptId);
      if (found) return found;
    }
    return visibleAttempts[0];
  }, [visibleAttempts, selectedAttemptId]);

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
      queryClient.invalidateQueries({ queryKey: ["customer-contracts"] });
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
      setSelectedAttemptId(created.id);
      queryClient.invalidateQueries({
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
      queryClient.invalidateQueries({
        queryKey: ["renewal-attempts", activeContract?.id],
      });
      queryClient.invalidateQueries({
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
      queryClient.invalidateQueries({
        queryKey: ["renewal-attempts", activeContract?.id],
      });
      queryClient.invalidateQueries({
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

  return (
    <>

      <main id="main-content" tabIndex={-1} className={styles.screen}>
        <PageHeading
          eyebrow="OPERATIONS / CONTRACT LIFECYCLE"
        title="Manage contract renewals."
          description="Monitor contracts approaching renewal windows, inspect AI-drafted renewal proposals, and record audited consent, template, and policy approvals (T12-WF13)."
        >
          <PageHeadingMetric
            label="Outreach policy"
            value="Fail-closed"
            note="consent, template & policy verified"
          />
        </PageHeading>

        <div className={styles.twoColumn}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2 className={styles.panelTitle}>Register a customer contract</h2>
                <p className={styles.panelHint}>
                  Contracts within the renewal window are scanned daily by WF13.
                </p>
              </div>
              <Plus size={19} />
            </div>

            <form className={styles.panelBody} onSubmit={handleCreateContract}>
              <div className={styles.fieldStack}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Customer account</span>
                  <select
                    className={styles.selectInput}
                    value={customerId}
                    onChange={(event) => setCustomerId(event.target.value)}
                    required
                  >
                    <option value="">Choose a customer</option>
                    {(customersQuery.data?.data ?? []).map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name} / {customer.companyName || customer.email}
                      </option>
                    ))}
                  </select>
                </label>

                <div className={styles.formGrid}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Contract number</span>
                    <input
                      type="text"
                      className={styles.textInput}
                      placeholder="CTR-2026-001"
                      value={contractNumber}
                      onChange={(event) => setContractNumber(event.target.value)}
                      maxLength={100}
                      required
                    />
                  </label>

                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Status</span>
                    <select
                      className={styles.selectInput}
                      value={contractStatus}
                      onChange={(event) => setContractStatus(event.target.value)}
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="PENDING_RENEWAL">PENDING_RENEWAL</option>
                      <option value="RENEWED">RENEWED</option>
                      <option value="EXPIRED">EXPIRED</option>
                    </select>
                  </label>
                </div>

                <div className={styles.formGrid}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Start date</span>
                    <input
                      type="date"
                      className={styles.textInput}
                      value={startDate}
                      onChange={(event) => setStartDate(event.target.value)}
                      required
                    />
                  </label>

                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>End date</span>
                    <input
                      type="date"
                      className={styles.textInput}
                      value={endDate}
                      onChange={(event) => setEndDate(event.target.value)}
                      required
                    />
                  </label>
                </div>

                <div className={styles.formGrid}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>
                      Scheduled renewal date
                    </span>
                    <input
                      type="date"
                      className={styles.textInput}
                      value={renewalDate}
                      onChange={(event) => setRenewalDate(event.target.value)}
                    />
                  </label>

                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>
                      Contract value (USD)
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      className={styles.textInput}
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      placeholder="12000"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={
                    !customerId ||
                    !contractNumber.trim() ||
                    createContractMutation.isPending
                  }
                >
                  <FileText size={16} />{" "}
                  {createContractMutation.isPending
                    ? "Saving contract…"
                    : "Create contract"}
                </button>

                {createContractMutation.isError && (
                  <div className={styles.errorPanel} role="alert">
                    {getApiErrorMessage(createContractMutation.error)}
                  </div>
                )}
                {createContractMutation.isSuccess && (
                  <div className={styles.successPanel}>
                    Contract registered and added to the renewal queue.
                  </div>
                )}
              </div>
            </form>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2 className={styles.panelTitle}>Contract register</h2>
                <p className={styles.panelHint}>
                  Select a contract to inspect renewal drafts and approval tasks.
                </p>
              </div>
              <span className={styles.status}>{contracts.length} contracts</span>
            </div>

            <div className={styles.panelBody}>
              <div className={styles.fieldStack}>
                <div
                  className={styles.segmentControl}
                  role="group"
                  aria-label="Contract filter mode"
                >
                  <button
                    type="button"
                    className={
                      filterMode === "ALL"
                        ? styles.segmentActive
                        : styles.segment
                    }
                    onClick={() => setFilterMode("ALL")}
                  >
                    All contracts
                  </button>
                  <button
                    type="button"
                    className={
                      filterMode === "DUE"
                        ? styles.segmentActive
                        : styles.segment
                    }
                    onClick={() => setFilterMode("DUE")}
                  >
                    Due for renewal
                  </button>
                </div>

                {filterMode === "DUE" && (
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>
                      Renewal window (days ahead)
                    </span>
                    <select
                      className={styles.selectInput}
                      value={dueWindowDays}
                      onChange={(event) =>
                        setDueWindowDays(Number(event.target.value) || 30)
                      }
                    >
                      <option value={7}>Next 7 days (CRITICAL)</option>
                      <option value={14}>Next 14 days</option>
                      <option value={30}>Next 30 days (HIGH)</option>
                      <option value={60}>Next 60 days (MEDIUM)</option>
                      <option value={90}>Next 90 days</option>
                    </select>
                  </label>
                )}

                {contractsQuery.isLoading ? (
                  <p className={styles.loadingState}>
                    Loading customer contracts…
                  </p>
                ) : contractsQuery.isError ? (
                  <div className={styles.errorPanel} role="alert">
                    {getApiErrorMessage(contractsQuery.error)}
                  </div>
                ) : contracts.length === 0 ? (
                  <div className={styles.emptyState}>
                    <CalendarClock size={22} />
                    <strong>No contracts in this view</strong>
                    <p>
                      Register a contract on the left or switch the renewal
                      window filter.
                    </p>
                  </div>
                ) : (
                  <div className={styles.rowList}>
                    {contracts.map((contract) => {
                      const customerInfo = customersMap.get(contract.customerId);
                      const urgency = computeUrgencyLabel(contract.renewalDate);
                      const isSelected = activeContract?.id === contract.id;

                      return (
                        <button
                          key={contract.id}
                          type="button"
                          className={
                            isSelected ? styles.quoteRowActive : styles.quoteRow
                          }
                          onClick={() => {
                            setSelectedContractId(contract.id);
                            setSelectedAttemptId("");
                          }}
                        >
                          <span className={styles.rowMain}>
                            <strong className={styles.rowTitle}>
                              {contract.contractNumber} ·{" "}
                              {customerInfo?.name ??
                                `Customer ${contract.customerId.slice(0, 8)}`}
                            </strong>
                            <small className={styles.rowDescription}>
                              {formatMoney(contract.amount)} · Renewal:{" "}
                              {formatDate(contract.renewalDate)} (
                              {urgency.level}
                              {urgency.days !== null
                                ? `, ${urgency.days}d`
                                : ""}
                              )
                            </small>
                          </span>
                          <span className={contractStatusClass(contract.status)}>
                            {contract.status.toLowerCase().replaceAll("_", " ")}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        {activeContract && (
          <section className={styles.panel} style={{ marginTop: "1.2rem" }}>
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.meta}>
                  Contract / {activeContract.contractNumber}
                </span>
                <h2 className={styles.panelTitle}>
                  Renewal Attempts &amp; Audited Approval Gate (WF13)
                </h2>
                <p className={styles.panelHint}>
                  Backend enforces fail-closed eligibility: automatic SMTP
                  delivery only proceeds when consent, template, and policy
                  attestations are verified.
                </p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <Link
                  className={styles.inlineLink}
                  href={`/customers/${activeContract.customerId}`}
                >
                  View customer profile <ArrowUpRight size={14} />
                </Link>
                <span className={contractStatusClass(activeContract.status)}>
                  {activeContract.status.toLowerCase().replaceAll("_", " ")}
                </span>
              </div>
            </div>

            <div className={styles.panelBody}>
              <div className={styles.renewalMetrics}>
                <div className={styles.renewalMetricCard}>
                  <span className={styles.renewalMetricLabel}>Contract value</span>
                  <strong className={styles.renewalMetricValue}>
                    {formatMoney(activeContract.amount)}
                  </strong>
                  <span className={styles.renewalMetricCaption}>
                    Current contract amount
                  </span>
                </div>

                <div className={styles.renewalMetricCard}>
                  <span className={styles.renewalMetricLabel}>Contract period</span>
                  <div className={styles.renewalPeriod}>
                    <div>
                      <span className={styles.renewalPeriodLabel}>Start</span>
                      <strong className={styles.renewalPeriodDate}>
                        {formatDate(activeContract.startDate)}
                      </strong>
                    </div>
                    <span className={styles.renewalPeriodDivider} aria-hidden="true">
                      →
                    </span>
                    <div>
                      <span className={styles.renewalPeriodLabel}>End</span>
                      <strong className={styles.renewalPeriodDate}>
                        {formatDate(activeContract.endDate)}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className={styles.renewalMetricCard}>
                  <span className={styles.renewalMetricLabel}>Renewal date</span>
                  <div className={styles.renewalDateRow}>
                    <strong className={styles.renewalMetricValue}>
                      {formatDate(activeContract.renewalDate)}
                    </strong>
                    <span
                      className={styles.renewalUrgency}
                      data-urgency={computeUrgencyLabel(activeContract.renewalDate).level}
                    >
                      {computeUrgencyLabel(activeContract.renewalDate).level}
                    </span>
                  </div>
                  <span className={styles.renewalMetricCaption}>
                    Scheduled contract renewal
                  </span>
                </div>
              </div>

              <div className={styles.twoColumn} style={{ marginTop: "1.2rem" }}>
                <div className={styles.fieldStack}>
                  <h3 className={styles.panelTitle}>
                    Renewal proposals ({attempts.length})
                  </h3>

                  <div className={styles.renewalFilterBar} role="group" aria-label="Filter renewal proposals">
                    {([
                      ["ALL", "All"],
                      ["PENDING_APPROVAL", "Pending approval"],
                      ["APPROVED", "Approved / processing"],
                      ["SENT", "Sent"],
                      ["ISSUES", "Issues"],
                    ] as const).map(([filter, label]) => (
                      <button
                        key={filter}
                        type="button"
                        className={
                          attemptFilter === filter
                            ? styles.renewalFilterButtonActive
                            : styles.renewalFilterButton
                        }
                        aria-pressed={attemptFilter === filter}
                        onClick={() => {
                          setAttemptFilter(filter);
                          setIsEditingEmail(false);
                        }}
                      >
                        {label}
                        <span>{attemptCounts[filter]}</span>
                      </button>
                    ))}
                  </div>

                  {attemptsQuery.isLoading ? (
                    <p className={styles.loadingState}>
                      Loading renewal attempts…
                    </p>
                  ) : attemptsQuery.isError ? (
                    <div className={styles.errorPanel} role="alert">
                      {getApiErrorMessage(attemptsQuery.error)}
                    </div>
                  ) : attempts.length === 0 ? (
                    <div className={styles.emptyState}>
                      <RefreshCw size={20} />
                      <strong>No renewal proposals recorded yet</strong>
                      <p>WF13 will add a proposal when a contract enters its renewal window.</p>
                    </div>
                  ) : visibleAttempts.length === 0 ? (
                    <div className={styles.emptyState}>
                      <strong>No proposals in this status</strong>
                      <p>Choose another status filter to see this contract&apos;s other renewal activity.</p>
                    </div>
                  ) : (
                    <div className={styles.rowList}>
                      {visibleAttempts.map((attempt) => {
                        const isSelected = activeAttempt?.id === attempt.id;
                        return (
                          <button
                            key={attempt.id}
                            type="button"
                            className={
                              isSelected
                                ? styles.quoteRowActive
                                : styles.quoteRow
                            }
                            onClick={() => {
                              setSelectedAttemptId(attempt.id);
                              setIsEditingEmail(false);
                            }}
                          >
                            <span className={styles.rowMain}>
                              <strong className={styles.rowTitle}>
                                {attempt.urgency ?? "STANDARD"} urgency ·{" "}
                                {formatDate(attempt.createdAt)}
                              </strong>
                              <small className={styles.rowDescription}>
                                {attempt.recommendation ||
                                  attempt.draftContent ||
                                  attempt.idempotencyKey}
                              </small>
                            </span>
                            <span className={attemptStatusClass(attempt.status)}>
                              {formatStatusLabel(attempt.status)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <form
                    onSubmit={handleCreateAttempt}
                    className={styles.fieldStack}
                    style={{
                      marginTop: "0.8rem",
                      paddingTop: "0.8rem",
                      borderTop: "1px solid var(--desk-rule, #e2e8e4)",
                    }}
                  >
                    <span className={styles.fieldLabel}>
                      Record a new renewal proposal draft
                    </span>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>
                        Renewal strategy / recommendation
                      </span>
                      <input
                        type="text"
                        className={styles.textInput}
                        placeholder="Offer 12-month renewal with priority SLA support"
                        value={draftRecommendation}
                        onChange={(event) =>
                          setDraftRecommendation(event.target.value)
                        }
                      />
                    </label>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>
                        Draft outreach message (grounded to contract number)
                      </span>
                      <textarea
                        className={styles.textArea}
                        placeholder={`Include contract number ${activeContract.contractNumber} in the message body for grounding verification.`}
                        value={draftContent}
                        onChange={(event) =>
                          setDraftContent(event.target.value)
                        }
                      />
                    </label>
                    <button
                      type="submit"
                      className={styles.secondaryButton}
                      disabled={createAttemptMutation.isPending}
                    >
                      <Plus size={15} />{" "}
                      {createAttemptMutation.isPending
                        ? "Recording draft…"
                        : "Save renewal draft"}
                    </button>
                    {createAttemptMutation.isError && (
                      <div className={styles.errorPanel} role="alert">
                        {getApiErrorMessage(createAttemptMutation.error)}
                      </div>
                    )}
                  </form>
                </div>

                <div className={styles.fieldStack}>
                  {activeAttempt ? (
                    <>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "0.5rem",
                        }}
                      >
                        <div>
                          <span className={styles.meta}>
                            Attempt / {activeAttempt.id.slice(0, 8)}
                          </span>
                          <h3 className={styles.panelTitle}>
                            Proposal inspection &amp; approval
                          </h3>
                        </div>
                        <span
                          className={attemptStatusClass(activeAttempt.status)}
                        >
                          {formatStatusLabel(activeAttempt.status)}
                        </span>
                      </div>

                      {activeAttempt.recommendation && (
                        <div className={styles.callout}>
                          <strong>AI Recommendation:</strong>{" "}
                          {activeAttempt.recommendation}
                        </div>
                      )}

                      <section className={styles.renewalEmailEditor}>
                        <div className={styles.renewalEmailEditorHeader}>
                          <div>
                            <strong>Email content</strong>
                            <p>Review the subject and message before approving.</p>
                          </div>
                          {!isEditingEmail && (
                            <button
                              type="button"
                              className={styles.secondaryButton}
                              disabled={emailDraftIsLocked}
                              onClick={beginEmailEdit}
                            >
                              Edit email
                            </button>
                          )}
                        </div>

                        {isEditingEmail ? (
                          <div className={styles.fieldStack}>
                            <label className={styles.field}>
                              <span className={styles.fieldLabel}>Email subject</span>
                              <input
                                type="text"
                                className={styles.textInput}
                                maxLength={200}
                                value={emailSubject}
                                onChange={(event) => setEmailSubject(event.target.value)}
                                required
                              />
                            </label>
                            <label className={styles.field}>
                              <span className={styles.fieldLabel}>Email message</span>
                              <textarea
                                className={styles.textArea}
                                rows={10}
                                maxLength={20000}
                                value={emailBody}
                                onChange={(event) => setEmailBody(event.target.value)}
                                required
                              />
                            </label>
                            <p className={styles.renewalEditNotice}>
                              Saving changes resets the previous approval. Review the updated email and approve it again.
                            </p>
                            <div className={styles.renewalEditActions}>
                              <button
                                type="button"
                                className={styles.primaryButton}
                                disabled={
                                  updateAttemptMutation.isPending ||
                                  !emailSubject.trim() ||
                                  !emailBody.trim()
                                }
                                onClick={saveEmailEdit}
                              >
                                {updateAttemptMutation.isPending ? "Saving changes…" : "Save email changes"}
                              </button>
                              <button
                                type="button"
                                className={styles.secondaryButton}
                                disabled={updateAttemptMutation.isPending}
                                onClick={() => setIsEditingEmail(false)}
                              >
                                Cancel
                              </button>
                            </div>
                            {updateAttemptMutation.isError && (
                              <div className={styles.errorPanel} role="alert">
                                {getApiErrorMessage(updateAttemptMutation.error)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className={styles.renewalEmailPreview}>
                            <div>
                              <span className={styles.fieldLabel}>Subject</span>
                              <strong>
                                {splitRenewalEmail(
                                  activeAttempt.draftContent,
                                  activeContract.contractNumber,
                                ).subject}
                              </strong>
                            </div>
                            <div>
                              <span className={styles.fieldLabel}>Message</span>
                              <p className={styles.proposalBody}>
                                {splitRenewalEmail(
                                  activeAttempt.draftContent,
                                  activeContract.contractNumber,
                                ).body || "No email body has been saved."}
                              </p>
                            </div>
                          </div>
                        )}
                      </section>

                      <div className={styles.infoPanel}>
                        <ShieldCheck size={17} />
                        <span>
                          Idempotency key:{" "}
                          <code className={styles.codeText}>
                            {activeAttempt.idempotencyKey}
                          </code>
                          {activeAttempt.communicationId
                            ? ` · Provider ID: ${activeAttempt.communicationId}`
                            : ""}
                        </span>
                      </div>

                      {activeAttempt.errorMessage && (
                        <div className={styles.errorPanel} role="alert">
                          <strong>
                            {activeAttempt.errorCode ?? "Delivery Error"}:
                          </strong>{" "}
                          {activeAttempt.errorMessage}
                        </div>
                      )}

                      <div className={styles.approvalBox}>
                        <div className={styles.infoPanel}>
                          <CheckCircle2 size={17} />
                          <span>
                            Explicit operator attestation for{" "}
                            <code className={styles.codeText}>
                              POST /api/v1/renewal-attempts/:attemptId/approve
                            </code>
                            . A valid email and absence of opt-out markers are
                            contactability checks, not proof of consent. Record
                            the external consent evidence reference below.
                          </span>
                        </div>

                        <div className={styles.checkList}>
                          <label className={styles.checkItem}>
                            <input
                              type="checkbox"
                              checked={consentGranted}
                              onChange={(event) =>
                                setConsentGranted(event.target.checked)
                              }
                            />
                            <span>
                              <strong>Explicit customer consent verified</strong> —
                              I checked the customer&apos;s recorded consent evidence
                              outside this form.
                            </span>
                          </label>

                          <label className={styles.checkItem}>
                            <input
                              type="checkbox"
                              checked={templateApproved}
                              onChange={(event) =>
                                setTemplateApproved(event.target.checked)
                              }
                            />
                            <span>
                              <strong>Communication template approved</strong> —
                              Draft message is grounded to contract{" "}
                              {activeContract.contractNumber}.
                            </span>
                          </label>

                          <label className={styles.checkItem}>
                            <input
                              type="checkbox"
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

                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>
                            Consent evidence reference (required)
                          </span>
                          <input
                            type="text"
                            className={styles.textInput}
                            maxLength={200}
                            placeholder="CRM consent record ID, signed form reference, or source ticket"
                            value={consentEvidenceReference}
                            onChange={(event) =>
                              setConsentEvidenceReference(event.target.value)
                            }
                            required
                          />
                        </label>

                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>
                            Reviewer comment (optional)
                          </span>
                          <textarea
                            className={styles.textArea}
                            maxLength={500}
                            placeholder="Record audit note for this renewal approval decision."
                            value={approvalComment}
                            onChange={(event) =>
                              setApprovalComment(event.target.value)
                            }
                          />
                        </label>

                        <button
                          type="button"
                          className={styles.primaryButton}
                          disabled={
                            approveAttemptMutation.isPending ||
                            isEditingEmail ||
                            activeAttempt.status === "SENT" ||
                            !consentGranted ||
                            !consentEvidenceReference.trim() ||
                            !templateApproved ||
                            !policyApproved
                          }
                          onClick={() =>
                            approveAttemptMutation.mutate(activeAttempt.id)
                          }
                        >
                          <ShieldCheck size={16} />{" "}
                          {approveAttemptMutation.isPending
                            ? "Recording audited approval…"
                            : activeAttempt.status === "APPROVED"
                              ? "Re-verify & update approval"
                              : "Approve renewal attempt"}
                        </button>

                        {approveAttemptMutation.isError && (
                          <div className={styles.errorPanel} role="alert">
                            {getApiErrorMessage(approveAttemptMutation.error)}
                          </div>
                        )}
                        {approveAttemptMutation.isSuccess && (
                          <div className={styles.successPanel}>
                            Renewal draft approval recorded and audited in
                            backend.
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className={styles.emptyState}>
                      <ClipboardCheck size={20} />
                      <strong>Select or create a renewal draft</strong>
                      <p>
                        Choose an attempt on the left to inspect its AI proposal
                        and record human approval.
                      </p>
                    </div>
                  )}

                  {linkedApprovalTasks.length > 0 && (
                    <div className={styles.fieldStack}>
                      <span className={styles.fieldLabel}>
                        Approval task for this proposal ({linkedApprovalTasks.length})
                      </span>
                      <div className={styles.tableWrap}>
                        <table className={styles.dataTable}>
                          <thead>
                            <tr>
                              <th>Task type</th>
                              <th>Priority</th>
                              <th>Status</th>
                              <th>Notes</th>
                            </tr>
                          </thead>
                          <tbody>
                            {linkedApprovalTasks.map((task) => (
                              <tr key={task.id}>
                                <td>
                                  <code className={styles.codeText}>
                                    {task.taskType}
                                  </code>
                                </td>
                                <td>{task.priority}</td>
                                <td>{task.status}</td>
                                <td>{task.notes ?? "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </main>
    </>
  );
}

export default function RenewalsPage() {
  return (
    <Suspense
      fallback={
        <>

          <main id="main-content" className={styles.screen}>
            <p className={styles.loadingState}>
              Loading contract renewals workbench…
            </p>
          </main>
        </>
      }
    >
      <RenewalsWorkbenchContent />
    </Suspense>
  );
}
