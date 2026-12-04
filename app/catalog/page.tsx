"use client";

import { type FormEvent, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CirclePlus,
  Edit3,
  Package,
  Power,
  RefreshCw,
  Save,
  Search,
  X,
} from "lucide-react";
import { PageHeading, PageHeadingMetric } from "@/components/workspace/PageHeading";
import { useAuth } from "@/components/providers/AuthProvider";
import { getApiErrorMessage } from "@/services/api-client";
import { t12WorkflowService } from "@/services/t12-workflow.service";
import type {
  CatalogItem,
  CreateCatalogItemRequest,
  UpdateCatalogItemRequest,
} from "@/types/t12-workflows";
import styles from "./catalog.module.css";

type CatalogForm = {
  sku: string;
  name: string;
  description: string;
  unitPrice: string;
  currency: string;
  taxRatePercent: string;
};

type SaveVariables =
  | { mode: "create"; payload: CreateCatalogItemRequest }
  | { mode: "update"; id: string; payload: UpdateCatalogItemRequest };

const EMPTY_FORM: CatalogForm = {
  sku: "",
  name: "",
  description: "",
  unitPrice: "",
  currency: "VND",
  taxRatePercent: "10",
};

function formatMoney(value: string | number, currency: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return `${value} ${currency}`;
  try {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toLocaleString("vi-VN")} ${currency}`;
  }
}

export default function CatalogPage() {
  const { user, isLoading: authLoading } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CatalogForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [formError, setFormError] = useState("");

  const catalogQuery = useQuery({
    queryKey: ["catalog-items", "management"],
    queryFn: t12WorkflowService.getCatalogForManagement,
    enabled: isAdmin && !authLoading,
  });

  const saveMutation = useMutation({
    mutationFn: (variables: SaveVariables) =>
      variables.mode === "create"
        ? t12WorkflowService.createCatalogItem(variables.payload)
        : t12WorkflowService.updateCatalogItem(variables.id, variables.payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["catalog-items", "management"] }),
        queryClient.invalidateQueries({ queryKey: ["catalog-items"] }),
      ]);
      setForm(EMPTY_FORM);
      setEditingId(null);
      setFormError("");
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      t12WorkflowService.updateCatalogItem(id, { isActive }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["catalog-items", "management"] }),
        queryClient.invalidateQueries({ queryKey: ["catalog-items"] }),
      ]);
    },
  });

  const items = catalogQuery.data ?? [];
  const activeCount = items.filter((item) => item.isActive).length;
  const inactiveCount = items.length - activeCount;
  const filteredItems = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    if (!normalizedSearch) return items;
    return items.filter((item) =>
      [item.sku, item.name, item.description ?? ""]
        .join(" ")
        .toLocaleLowerCase()
        .includes(normalizedSearch),
    );
  }, [items, search]);

  const updateField = (field: keyof CatalogForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFormError("");
  };

  const handleEdit = (item: CatalogItem) => {
    setEditingId(item.id);
    setForm({
      sku: item.sku,
      name: item.name,
      description: item.description ?? "",
      unitPrice: String(item.unitPrice),
      currency: item.currency,
      taxRatePercent: String(item.taxRatePercent),
    });
    setFormError("");
    saveMutation.reset();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError("");

    const unitPrice = Number(form.unitPrice);
    const taxRatePercent = Number(form.taxRatePercent);
    const currency = form.currency.trim().toUpperCase();

    if (!form.name.trim() || (!editingId && !form.sku.trim())) {
      setFormError("Product name and SKU are required.");
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      setFormError("Unit price must be a valid number greater than or equal to 0.");
      return;
    }
    if (!Number.isFinite(taxRatePercent) || taxRatePercent < 0 || taxRatePercent > 100) {
      setFormError("Tax rate must be between 0 and 100 percent.");
      return;
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      setFormError("Currency must be a 3-letter code, for example VND or USD.");
      return;
    }

    if (editingId) {
      saveMutation.mutate({
        mode: "update",
        id: editingId,
        payload: {
          name: form.name.trim(),
          description: form.description.trim() || null,
          unitPrice,
          taxRatePercent,
        },
      });
      return;
    }

    saveMutation.mutate({
      mode: "create",
      payload: {
        sku: form.sku.trim(),
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        unitPrice,
        currency,
        taxRatePercent,
      },
    });
  };

  if (authLoading) {
    return <main className={styles.screen}><p className={styles.loading}>Checking account permissions…</p></main>;
  }

  if (!isAdmin) {
    return (
      <main className={styles.screen}>
        <section className={styles.accessDenied} role="alert">
          <Package size={28} aria-hidden="true" />
          <h1>Admin access required</h1>
          <p>Only Admin users can manage the product catalog.</p>
        </section>
      </main>
    );
  }

  return (
    <main className={styles.screen} id="main-content">
      <PageHeading
        eyebrow="ADMINISTRATION / COMMERCIAL OPERATIONS"
        title="Product catalog"
        description="Manage the products and pricing available when Sales creates quote proposals."
      >
        <PageHeadingMetric label="Active items" value={activeCount} note={`${items.length} total catalog items`} />
      </PageHeading>

      <div className={styles.notice}>
        <strong>Pricing snapshots:</strong> Changes to catalog prices apply to new quote drafts only. Existing quotes retain their saved pricing snapshot.
      </div>

      <div className={styles.contentGrid}>
        <section className={styles.panel} aria-labelledby="catalog-form-heading">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="catalog-form-heading" className={styles.panelTitle}>
                {editingId ? "Edit catalog item" : "Add catalog item"}
              </h2>
              <p className={styles.panelHint}>
                {editingId ? "Update product details and pricing." : "Create a product that Sales can select in quote proposals."}
              </p>
            </div>
            {editingId ? (
              <button type="button" className={styles.iconButton} onClick={resetForm} aria-label="Cancel editing">
                <X size={18} />
              </button>
            ) : (
              <CirclePlus size={20} aria-hidden="true" />
            )}
          </div>

          <form className={styles.form} onSubmit={handleSubmit}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>SKU <span aria-hidden="true">*</span></span>
              <input
                className={styles.input}
                value={form.sku}
                onChange={(event) => updateField("sku", event.target.value)}
                maxLength={80}
                required
                disabled={Boolean(editingId)}
                placeholder="e.g. CRM-ONBOARD-001"
              />
              {editingId && <span className={styles.fieldHint}>SKU cannot be changed after creation.</span>}
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Product name <span aria-hidden="true">*</span></span>
              <input
                className={styles.input}
                value={form.name}
                onChange={(event) => updateField("name", event.target.value)}
                maxLength={200}
                required
                placeholder="e.g. CRM Onboarding Package"
              />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Description</span>
              <textarea
                className={styles.textarea}
                value={form.description}
                onChange={(event) => updateField("description", event.target.value)}
                maxLength={5000}
                rows={4}
                placeholder="Describe what is included in this product or service."
              />
            </label>

            <div className={styles.twoFields}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Unit price <span aria-hidden="true">*</span></span>
                <input
                  className={styles.input}
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.unitPrice}
                  onChange={(event) => updateField("unitPrice", event.target.value)}
                  required
                  placeholder="5000000"
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Currency <span aria-hidden="true">*</span></span>
                <input
                  className={styles.input}
                  value={form.currency}
                  onChange={(event) => updateField("currency", event.target.value.toUpperCase())}
                  maxLength={3}
                  minLength={3}
                  required
                  disabled={Boolean(editingId)}
                  placeholder="VND"
                />
              </label>
            </div>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Tax rate (%) <span aria-hidden="true">*</span></span>
              <input
                className={styles.input}
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={form.taxRatePercent}
                onChange={(event) => updateField("taxRatePercent", event.target.value)}
                required
              />
            </label>

            {formError && <p className={styles.error} role="alert">{formError}</p>}
            {saveMutation.isError && <p className={styles.error} role="alert">{getApiErrorMessage(saveMutation.error)}</p>}

            <div className={styles.formFooter}>
              <button type="submit" className={styles.primaryButton} disabled={saveMutation.isPending}>
                {saveMutation.isPending ? <RefreshCw size={16} className={styles.spin} /> : <Save size={16} />}
                {saveMutation.isPending ? "Saving…" : editingId ? "Save changes" : "Create item"}
              </button>
              {editingId && (
                <button type="button" className={styles.secondaryButton} onClick={resetForm} disabled={saveMutation.isPending}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        <section className={styles.panel} aria-labelledby="catalog-list-heading">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="catalog-list-heading" className={styles.panelTitle}>Catalog items</h2>
              <p className={styles.panelHint}>
                {activeCount} active · {inactiveCount} inactive
              </p>
            </div>
            <button
              type="button"
              className={styles.iconButton}
              onClick={() => catalogQuery.refetch()}
              disabled={catalogQuery.isFetching}
              aria-label="Refresh catalog"
              title="Refresh catalog"
            >
              <RefreshCw size={17} className={catalogQuery.isFetching ? styles.spin : undefined} />
            </button>
          </div>

          <div className={styles.listTools}>
            <label className={styles.searchField}>
              <Search size={17} aria-hidden="true" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by SKU, name or description"
                aria-label="Search catalog"
              />
            </label>
          </div>

          {catalogQuery.isLoading ? (
            <p className={styles.loading}>Loading catalog items…</p>
          ) : catalogQuery.isError ? (
            <div className={styles.errorBlock} role="alert">
              {getApiErrorMessage(catalogQuery.error)}
              <button type="button" className={styles.secondaryButton} onClick={() => catalogQuery.refetch()}>Try again</button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className={styles.emptyState}>
              <Package size={26} aria-hidden="true" />
              <strong>{items.length === 0 ? "No catalog items yet" : "No matching items"}</strong>
              <p>{items.length === 0 ? "Create the first item using the form. It will become available on the Quotes page." : "Try a different search term."}</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Product</th>
                    <th scope="col">Unit price</th>
                    <th scope="col">Tax</th>
                    <th scope="col">Status</th>
                    <th scope="col"><span className={styles.visuallyHidden}>Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className={styles.productName}>{item.name}</div>
                        <div className={styles.productMeta}>{item.sku} · {item.currency}</div>
                      </td>
                      <td className={styles.numeric}>{formatMoney(item.unitPrice, item.currency)}</td>
                      <td className={styles.numeric}>{Number(item.taxRatePercent).toLocaleString("vi-VN")}%</td>
                      <td>
                        <span className={item.isActive ? styles.activeStatus : styles.inactiveStatus}>
                          <span aria-hidden="true" />
                          {item.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.actionButton}
                            onClick={() => handleEdit(item)}
                            aria-label={`Edit ${item.name}`}
                            title="Edit item"
                          >
                            <Edit3 size={16} />
                          </button>
                          <button
                            type="button"
                            className={styles.actionButton}
                            onClick={() => statusMutation.mutate({ id: item.id, isActive: !item.isActive })}
                            disabled={statusMutation.isPending}
                            aria-label={item.isActive ? `Deactivate ${item.name}` : `Activate ${item.name}`}
                            title={item.isActive ? "Deactivate item" : "Activate item"}
                          >
                            {item.isActive ? <Power size={16} /> : <Check size={16} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {statusMutation.isError && (
            <p className={styles.error} role="alert">{getApiErrorMessage(statusMutation.error)}</p>
          )}
        </section>
      </div>
    </main>
  );
}
