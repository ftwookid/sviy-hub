"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CircleAlert, Plus, Receipt as ReceiptIcon, Tag, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/PageHeader";
import { CategoryTag } from "@/components/CategoryTag";
import { SectionTabs } from "@/components/SectionTabs";
import { AppLoading, SetupNotice } from "@/components/SetupNotice";
import { AddTransactionDialog } from "@/components/expenses/AddTransactionDialog";
import { BulkAction, BulkBar } from "@/components/expenses/BulkBar";
import { CategoryPicker } from "@/components/expenses/CategoryPicker";
import { DriveArchiveAlert } from "@/components/expenses/DriveArchiveAlert";
import { ExpenseSlideOver } from "@/components/expenses/ExpenseSlideOver";
import { ProofSheetReview } from "@/components/expenses/ProofSheetReview";
import { QuickReceiptButton } from "@/components/expenses/QuickReceiptButton";
import { StatementReview } from "@/components/expenses/StatementReview";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SkeletonRows } from "@/components/ui/Skeleton";
import { Toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { deleteExpenses } from "@/lib/expenseDelete";
import { expenseTotal, proofState } from "@/lib/expenses";
import { formatCurrency, formatShortDate, parseLocalDate, toInputDate } from "@/lib/formatters";
import { SimilarCategoryDialog } from "@/components/expenses/SimilarCategoryDialog";
import { scanProofSheet } from "@/lib/proofSheetClient";
import { loadImports, scanStatement } from "@/lib/statementImportClient";
import { loadUserLabels } from "@/lib/userLabels";
import { similarCandidates } from "@/lib/statementImports";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { useAuthUser } from "@/lib/useAuthUser";
import type { Expense, Receipt } from "@/types/expense";
import type { ProofSheetScan } from "@/types/proofSheet";
import type { StatementImport } from "@/types/statementImport";

/**
 * Transactions — one page for everything that puts an expense in the books.
 *
 * One list for the whole tax year, newest first, split by month headers. It
 * used to show one month at a time, which meant flipping months on a phone to
 * find anything; the family bot now files most transactions and receipts, so
 * this page is mostly for reading: what is in the books and what still has no
 * receipt. There is one Add button; the route is chosen inside it.
 */
export default function TransactionsPage() {
  const { user, authLoading } = useAuthUser();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [receipts, setReceipts] = useState<Record<string, Receipt>>({});
  const [pendingDriveCount, setPendingDriveCount] = useState(0);
  const [olderMissing, setOlderMissing] = useState<{ count: number; year: number | null }>({
    count: 0,
    year: null
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState<ReceiptFilter>("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [toast, setToast] = useState("");

  // Selection drives bulk edits; `categorising` holds the ids the picker will
  // apply to — one row from its chip, or everything ticked.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [categorising, setCategorising] = useState<string[] | null>(null);
  const [similarPrompt, setSimilarPrompt] = useState<{
    category: string;
    rows: Expense[];
  } | null>(null);
  // Deleting is the one bulk action that cannot be undone, so it goes through a
  // confirmation that says exactly how many rows and how much money is leaving.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Statement import lives on this page now, as a mode rather than a route.
  const [imports, setImports] = useState<StatementImport[]>([]);
  const [ownerLabels, setOwnerLabels] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  // A vendor report waiting to be confirmed. Held in memory, not in the
  // database: nothing about it is worth keeping unless the user goes through
  // with attaching it.
  const [proofSheet, setProofSheet] = useState<{ file: File; scan: ProofSheetScan } | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3500);
  }, []);

  const loadMonth = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);

    const start = `${year}-01-01`;
    const end = `${year}-12-31`;

    const expenseQuery = supabase
      .from("expenses")
      .select("*")
      .gte("date", start)
      .lte("date", end)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false });

    const pendingQuery = supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .is("drive_file_id", null)
      .not("storage_path", "is", null);

    // Earlier years still missing a receipt, newest first, so the banner can
    // jump straight to the latest year that needs one.
    const olderQuery = supabase
      .from("expenses")
      .select("date", { count: "exact" })
      .lt("date", start)
      .order("date", { ascending: false })
      .limit(1)
      .is("receipt_id", null)
      .eq("proof_waived", false);

    const [expenseResult, pendingResult, olderResult] = await Promise.all([
      expenseQuery,
      pendingQuery,
      olderQuery
    ]);

    if (expenseResult.error) {
      setLoadError(
        "Expenses tables are not ready yet. Run supabase/expenses-schema.sql in Supabase."
      );
      setExpenses([]);
      setLoading(false);
      return;
    }

    const rows = (expenseResult.data ?? []) as Expense[];
    setExpenses(rows);
    setPendingDriveCount(pendingResult.count ?? 0);
    const latestOlder = (olderResult.data?.[0] as { date?: string } | undefined)?.date;
    setOlderMissing({
      count: olderResult.count ?? 0,
      year: latestOlder ? parseLocalDate(latestOlder).getFullYear() : null
    });
    setLoadError("");

    const receiptIds = Array.from(
      new Set(rows.map((row) => row.receipt_id).filter(Boolean))
    ) as string[];

    if (receiptIds.length > 0) {
      const { data: receiptRows } = await supabase.from("receipts").select("*").in("id", receiptIds);
      const byId: Record<string, Receipt> = {};
      ((receiptRows ?? []) as Receipt[]).forEach((row) => {
        byId[row.id] = row;
      });
      setReceipts(byId);
    } else {
      setReceipts({});
    }

    setLoading(false);
  }, [year, user]);

  useEffect(() => {
    loadMonth();
  }, [loadMonth]);

  const refreshImports = useCallback(async () => {
    if (!user) return;
    try {
      const list = await loadImports();
      setImports(list);

      // Statements from both people sit in one list, so each needs a name on it.
      if (list.length > 0) setOwnerLabels(await loadUserLabels());
    } catch {
      // The import tables may not be migrated yet. Typing transactions in still
      // works, so this stays quiet until the user actually reaches for import.
      setImports([]);
    }
  }, [user]);

  useEffect(() => {
    refreshImports();
  }, [refreshImports]);

  // Surface the outcome of the Google OAuth redirect.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const drive = params.get("drive");
    if (!drive) return;

    showToast(drive === "connected" ? "Google Drive connected" : params.get("message") || "Drive error");
    window.history.replaceState({}, "", window.location.pathname);
  }, [showToast]);

  const stats = useMemo(() => {
    return {
      total: expenseTotal(expenses),
      count: expenses.length,
      withReceipt: expenses.filter((expense) => proofState(expense) === "Attached").length,
      missingCount: expenses.filter((expense) => proofState(expense) === "Missing").length
    };
  }, [expenses]);

  const visibleExpenses = useMemo(() => {
    if (filter === "with") return expenses.filter((expense) => proofState(expense) === "Attached");
    if (filter === "missing") return expenses.filter((expense) => proofState(expense) === "Missing");
    return expenses;
  }, [expenses, filter]);

  // Rows arrive newest first, so months come out newest first too.
  const monthGroups = useMemo(() => {
    const groups: { key: string; label: string; rows: Expense[]; total: number }[] = [];
    for (const expense of visibleExpenses) {
      const key = expense.date.slice(0, 7);
      let group = groups[groups.length - 1];
      if (!group || group.key !== key) {
        group = {
          key,
          label: new Intl.DateTimeFormat("en-US", { month: "long" }).format(parseLocalDate(expense.date)),
          rows: [],
          total: 0
        };
        groups.push(group);
      }
      group.rows.push(expense);
      group.total += Number(expense.amount);
    }
    return groups;
  }, [visibleExpenses]);

  // A filter that has emptied (the last missing receipt just got attached)
  // falls back to everything rather than leaving a blank list.
  useEffect(() => {
    if (filter === "with" && stats.withReceipt === 0) setFilter("all");
    if (filter === "missing" && stats.missingCount === 0) setFilter("all");
  }, [filter, stats.withReceipt, stats.missingCount]);

  const thisYear = new Date().getFullYear();
  const newExpenseDate = year === thisYear ? toInputDate(new Date()) : `${year}-12-31`;

  const allVisibleSelected =
    visibleExpenses.length > 0 && visibleExpenses.every((expense) => selectedIds.has(expense.id));

  function toggleSelectAll() {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) visibleExpenses.forEach((expense) => next.delete(expense.id));
      else visibleExpenses.forEach((expense) => next.add(expense.id));
      return next;
    });
  }

  function toggleOne(id: string, isSelected: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (isSelected) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** Recategorise one row or a whole selection, in a single write. */
  async function applyCategory(category: string) {
    const ids = categorising ?? [];
    setCategorising(null);
    if (!supabase || ids.length === 0) return;

    // Captured before the write, so the offer below compares against the
    // categories these rows had rather than the one just applied.
    const targets = expenses.filter((expense) => ids.includes(expense.id));

    setExpenses((current) =>
      current.map((expense) => (ids.includes(expense.id) ? { ...expense, category } : expense))
    );
    setSelectedIds(new Set());

    const { error } = await supabase.from("expenses").update({ category }).in("id", ids);
    if (error) {
      showToast("That change did not save.");
      loadMonth();
      return;
    }
    showToast(`${ids.length} transaction${ids.length === 1 ? "" : "s"} set to ${category}`);

    // Same offer the import review makes: this month's other rows from the same
    // payee are almost always the same category, and re-picking each one by hand
    // is the tedious half of tidying up a month.
    const candidates = similarCandidates(targets, expenses, category);
    if (candidates.length > 0) setSimilarPrompt({ category, rows: candidates });
  }

  /**
   * Folds a quick-attached receipt into the page state.
   *
   * Deliberately not a `loadMonth()`: that flips the page back to its loading
   * state and flashes a skeleton over the whole list, which is a poor trade for
   * a one-field change when you are working through a stack of receipts. The
   * write already succeeded, so the row is updated in place. The Drive pending
   * count is the one thing left slightly behind, and it refreshes on the next
   * natural load.
   */
  function attachReceipt(expenseId: string, receipt: Receipt) {
    setReceipts((current) => ({ ...current, [receipt.id]: receipt }));
    setExpenses((current) =>
      current.map((expense) =>
        expense.id === expenseId
          ? { ...expense, receipt_id: receipt.id, proof_waived: false, proof_note: null }
          : expense
      )
    );
    showToast("Receipt attached");
  }

  async function applySimilarCategory(ids: string[]) {
    const category = similarPrompt?.category;
    setSimilarPrompt(null);
    if (!supabase || !category || ids.length === 0) return;

    setExpenses((current) =>
      current.map((expense) => (ids.includes(expense.id) ? { ...expense, category } : expense))
    );

    const { error } = await supabase.from("expenses").update({ category }).in("id", ids);
    if (error) {
      showToast("That change did not save.");
      loadMonth();
      return;
    }
    showToast(`${ids.length} more transaction${ids.length === 1 ? "" : "s"} set to ${category}`);
  }

  /** Remove the ticked rows, and retire any receipts they were holding. */
  async function deleteSelected() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    setDeleting(true);
    setDeleteError("");
    try {
      const receiptIds = expenses
        .filter((expense) => selectedIds.has(expense.id))
        .map((expense) => expense.receipt_id)
        .filter(Boolean) as string[];

      await deleteExpenses(ids, receiptIds);
      setSelectedIds(new Set());
      setConfirmingDelete(false);
      await loadMonth();
      showToast(`${ids.length} transaction${ids.length === 1 ? "" : "s"} deleted`);
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : "Those transactions could not be deleted."
      );
    } finally {
      setDeleting(false);
    }
  }

  const selectedTotal = useMemo(
    () => expenseTotal(expenses.filter((expense) => selectedIds.has(expense.id))),
    [expenses, selectedIds]
  );

  const selectedWithProof = useMemo(
    () =>
      expenses.filter((expense) => selectedIds.has(expense.id) && expense.receipt_id !== null)
        .length,
    [expenses, selectedIds]
  );

  const unfinishedImports = useMemo(
    () => imports.filter((item) => item.status === "Review" || item.status === "Parsing"),
    [imports]
  );

  const reviewingOwnerLabel = useMemo(() => {
    const record = imports.find((item) => item.id === reviewingId);
    return record ? ownerLabels[record.user_id] : undefined;
  }, [imports, ownerLabels, reviewingId]);

  async function handleScan(file: File) {
    setScanning(true);
    setScanError("");
    try {
      const { importId } = await scanStatement(file);
      await refreshImports();
      setAddOpen(false);
      setReviewingId(importId);
      showToast("Statement scanned — go through the list");
    } catch (error) {
      setScanError(error instanceof Error ? error.message : "The statement could not be scanned.");
    } finally {
      setScanning(false);
    }
  }

  /**
   * Scans a vendor report and opens its matches for review.
   *
   * The file itself is kept in state rather than uploaded now — a report the
   * user backs out of should leave nothing behind in Storage or Drive.
   */
  async function handleProofSheet(file: File) {
    setScanning(true);
    setScanError("");
    try {
      const scan = await scanProofSheet(file);
      setAddOpen(false);
      setProofSheet({ file, scan });
    } catch (error) {
      setScanError(error instanceof Error ? error.message : "That report could not be scanned.");
    } finally {
      setScanning(false);
    }
  }

  function openManual() {
    setAddOpen(false);
    setEditing(null);
    setFormOpen(true);
  }

  function openExpense(expense: Expense) {
    setEditing(expense);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
  }

  if (!isSupabaseConfigured) return <SetupNotice />;
  if (authLoading || !user) return <AppLoading message="Checking your session..." />;

  return (
    <AppShell user={user}>
      <PageHeader title="Taxes" />
      <div className="space-y-3">
        <SectionTabs />

        {proofSheet ? (
          <ProofSheetReview
            file={proofSheet.file}
            scan={proofSheet.scan}
            userId={user.id}
            onBack={() => setProofSheet(null)}
            onAttached={({ count, periodDate }) => {
              setProofSheet(null);
              showToast(
                `Report attached to ${count} transaction${count === 1 ? "" : "s"}`
              );
              // Land on the year those transactions are in, or the proof looks
              // like it went nowhere. Changing the year reloads on its own.
              const landing = parseLocalDate(periodDate).getFullYear();
              if (landing !== year) setYear(landing);
              else loadMonth();
            }}
            showToast={showToast}
          />
        ) : reviewingId ? (
          <StatementReview
            importId={reviewingId}
            userId={user.id}
            ownerLabel={reviewingOwnerLabel}
            onBack={() => setReviewingId(null)}
            onImported={(outcome) => {
              refreshImports();
              // Land on the year the rows actually filed under, or the books
              // read as empty and the import looks like it did nothing.
              // Changing the year reloads on its own; only reload when it does not.
              const landing = outcome.periodMonth ? parseLocalDate(outcome.periodMonth).getFullYear() : year;
              if (landing !== year) {
                setYear(landing);
              } else {
                loadMonth();
              }
              // Flagged rows are the only reason to keep this screen open.
              if (outcome.complete) setReviewingId(null);
            }}
            onDiscarded={() => {
              setReviewingId(null);
              refreshImports();
              showToast("Import discarded");
            }}
            showToast={showToast}
          />
        ) : (
          <>
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1 sm:max-w-[280px]">
                <YearStepper year={year} onChange={setYear} />
              </div>
              <button
                className="focus-ring inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 text-label font-medium text-text-primary transition hover:bg-[#BE9E62]"
                type="button"
                onClick={() => {
                  setScanError("");
                  setAddOpen(true);
                }}
              >
                <Plus size={18} strokeWidth={2} />
                Add
              </button>
            </div>

            <DriveArchiveAlert pendingCount={pendingDriveCount} onSynced={loadMonth} />

            {unfinishedImports.length > 0 ? (
              <button
                className="focus-ring flex w-full items-center gap-2.5 rounded-xl border border-accent/35 bg-accent-soft px-3 py-2 text-left text-list text-text-primary transition hover:brightness-[0.98]"
                type="button"
                onClick={() => setReviewingId(unfinishedImports[0].id)}
              >
                <ReceiptIcon size={15} strokeWidth={1.8} className="shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  {unfinishedImports.length} scanned statement
                  {unfinishedImports.length === 1 ? "" : "s"} still waiting to be reviewed.
                </span>
                <span className="shrink-0 font-medium">Review</span>
              </button>
            ) : null}

            {loadError ? (
              <section className="rounded-xl border border-warning/30 bg-warning-soft px-3 py-2.5">
                <p className="text-list text-text-secondary">{loadError}</p>
              </section>
            ) : null}

            {!loadError && olderMissing.count > 0 && olderMissing.year ? (
              <button
                className="focus-ring flex w-full items-center gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-left transition hover:brightness-[0.98]"
                type="button"
                onClick={() => olderMissing.year && setYear(olderMissing.year)}
              >
                <CircleAlert size={15} strokeWidth={1.8} className="shrink-0 text-danger" />
                <span className="min-w-0 flex-1 text-list text-danger">
                  {olderMissing.count} transaction{olderMissing.count === 1 ? "" : "s"} before {year} still{" "}
                  {olderMissing.count === 1 ? "has" : "have"} no receipt.
                </span>
              </button>
            ) : null}

            <section className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
              {/* The year's numbers are the list's header, not three cards above it.
                  The two receipt counts are the filters: tap one to see only
                  those rows, tap it again (or Total) for everything. */}
              <div className="grid grid-cols-3 divide-x divide-border border-b border-border">
                <StatCell
                  label="Total"
                  value={formatCurrency(stats.total)}
                  note={`${stats.count} transaction${stats.count === 1 ? "" : "s"}`}
                  onClick={filter !== "all" ? () => setFilter("all") : undefined}
                />
                <StatCell
                  label="Receipt"
                  value={String(stats.withReceipt)}
                  tone="success"
                  active={filter === "with"}
                  onClick={
                    stats.withReceipt > 0
                      ? () => setFilter((current) => (current === "with" ? "all" : "with"))
                      : undefined
                  }
                />
                <StatCell
                  label="No receipt"
                  value={String(stats.missingCount)}
                  tone={stats.missingCount > 0 ? "danger" : "neutral"}
                  active={filter === "missing"}
                  onClick={
                    stats.missingCount > 0
                      ? () => setFilter((current) => (current === "missing" ? "all" : "missing"))
                      : undefined
                  }
                />
              </div>

              <div className="p-2.5 sm:p-3">
                {loading ? <SkeletonRows /> : null}

                {!loading && !loadError && visibleExpenses.length === 0 ? (
                  <div className="rounded-[16px] border border-border bg-page px-4 py-9 text-center">
                    <div className="mx-auto grid h-12 w-12 place-items-center rounded-[16px] bg-accent-soft">
                      <ReceiptIcon size={21} strokeWidth={1.5} className="text-accent" />
                    </div>
                    <h3 className="mt-3 text-label font-semibold text-text-primary">
                      Nothing logged in {year}
                    </h3>
                    <p className="mx-auto mt-1.5 max-w-sm text-list leading-snug text-text-secondary">
                      Send receipts to the bot, type a transaction in, or upload a statement.
                    </p>
                    {filter === "all" ? (
                      <button
                        className="focus-ring mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-body font-medium text-text-primary transition hover:bg-[#BE9E62]"
                        type="button"
                        onClick={() => {
                          setScanError("");
                          setAddOpen(true);
                        }}
                      >
                        <Plus size={17} strokeWidth={2} />
                        Add transactions
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {!loading && visibleExpenses.length > 0 ? (
                  <>
                    <label className="mb-1.5 flex w-fit cursor-pointer items-center gap-2 px-2 text-meta text-text-secondary">
                      <input
                        className="h-4 w-4 cursor-pointer accent-[#C9A96E]"
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                      />
                      {allVisibleSelected ? "Clear" : `Select all ${visibleExpenses.length}`}
                    </label>
                    <div className="space-y-3">
                      {monthGroups.map((group) => (
                        <div key={group.key}>
                          {/* A month is a header inside the one list, not a page. */}
                          <div className="flex items-baseline justify-between gap-2 px-2 pb-1">
                            <span className="text-caption font-medium uppercase tracking-[0.06em] text-text-secondary">
                              {group.label}
                            </span>
                            <span className="text-meta tabular-nums text-text-tertiary">
                              {group.rows.length} · {formatCurrency(group.total)}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {group.rows.map((expense) => (
                              <ExpenseRow
                                key={expense.id}
                                expense={expense}
                                userId={user.id}
                                selected={selectedIds.has(expense.id)}
                                onSelect={(isSelected) => toggleOne(expense.id, isSelected)}
                                onOpen={() => openExpense(expense)}
                                onCategory={() => setCategorising([expense.id])}
                                onAttached={(receipt) => attachReceipt(expense.id, receipt)}
                                onAttachError={showToast}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            </section>
          </>
        )}
      </div>

      {!reviewingId ? (
        <BulkBar count={selectedIds.size} onClear={() => setSelectedIds(new Set())}>
          <BulkAction
            icon={Tag}
            label="Set category"
            onClick={() => setCategorising(Array.from(selectedIds))}
          />
          <BulkAction
            icon={Trash2}
            label="Delete"
            tone="danger"
            onClick={() => {
              setDeleteError("");
              setConfirmingDelete(true);
            }}
          />
        </BulkBar>
      ) : null}

      {categorising ? (
        <CategoryPicker
          title={
            categorising.length === 1
              ? "Choose a category"
              : `Category for ${categorising.length} transactions`
          }
          current={
            categorising.length === 1
              ? expenses.find((expense) => expense.id === categorising[0])?.category
              : undefined
          }
          onPick={applyCategory}
          onClose={() => setCategorising(null)}
        />
      ) : null}

      {similarPrompt ? (
        <SimilarCategoryDialog
          category={similarPrompt.category}
          rows={similarPrompt.rows}
          onApply={applySimilarCategory}
          onDismiss={() => setSimilarPrompt(null)}
        />
      ) : null}

      {addOpen ? (
        <AddTransactionDialog
          unfinished={unfinishedImports}
          scanning={scanning}
          scanError={scanError}
          onManual={openManual}
          onFile={handleScan}
          onProofSheet={handleProofSheet}
          onResume={(importId) => {
            setAddOpen(false);
            setReviewingId(importId);
          }}
          onClose={() => setAddOpen(false)}
        />
      ) : null}

      {formOpen ? (
        <ExpenseSlideOver
          expense={editing ?? undefined}
          receipt={editing?.receipt_id ? receipts[editing.receipt_id] ?? null : null}
          userId={user.id}
          defaultDate={newExpenseDate}
          onClose={closeForm}
          onSaved={() => {
            closeForm();
            loadMonth();
            showToast(editing ? "Transaction updated" : "Transaction added");
          }}
          onDeleted={() => {
            closeForm();
            loadMonth();
            showToast("Transaction deleted");
          }}
        />
      ) : null}

      {confirmingDelete ? (
        <ConfirmDialog
          title={`Delete ${selectedIds.size} transaction${selectedIds.size === 1 ? "" : "s"}?`}
          description={`${formatCurrency(selectedTotal)} will be permanently removed from your records${
            selectedWithProof > 0
              ? `, and ${selectedWithProof} attached receipt${
                  selectedWithProof === 1 ? "" : "s"
                } will move to your Drive trash, where they stay recoverable for 30 days`
              : ""
          }. This cannot be undone.`}
          confirmLabel={`Delete ${selectedIds.size}`}
          cancelLabel="Keep them"
          busy={deleting}
          error={deleteError}
          onConfirm={deleteSelected}
          onCancel={() => {
            setDeleteError("");
            setConfirmingDelete(false);
          }}
        />
      ) : null}

      {toast ? <Toast message={toast} /> : null}
    </AppShell>
  );
}

type ReceiptFilter = "all" | "with" | "missing";

/**
 * The year control. Years are few and stepped through rarely, so arrows either
 * side of the label are the whole control; there is no grid to open.
 */
function YearStepper({ year, onChange }: { year: number; onChange: (next: number) => void }) {
  const thisYear = new Date().getFullYear();
  return (
    <div className="flex h-11 items-center gap-0.5 rounded-xl border border-border bg-surface p-0.5 shadow-sm">
      <button
        className="focus-ring grid h-10 w-9 shrink-0 place-items-center rounded-[10px] text-text-secondary transition hover:bg-subtle hover:text-text-primary"
        type="button"
        aria-label="Previous year"
        onClick={() => onChange(year - 1)}
      >
        <ChevronLeft size={17} strokeWidth={1.9} />
      </button>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
        <span className="text-label font-medium tabular-nums text-text-primary">{year}</span>
        {year === thisYear ? (
          <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-micro font-medium text-accent">
            Now
          </span>
        ) : null}
      </div>
      <button
        className="focus-ring grid h-10 w-9 shrink-0 place-items-center rounded-[10px] text-text-secondary transition hover:bg-subtle hover:text-text-primary disabled:opacity-30 disabled:hover:bg-transparent"
        type="button"
        aria-label="Next year"
        disabled={year >= thisYear}
        onClick={() => onChange(year + 1)}
      >
        <ChevronRight size={17} strokeWidth={1.9} />
      </button>
    </div>
  );
}

function StatCell({
  label,
  value,
  note,
  tone = "neutral",
  active = false,
  onClick
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "neutral" | "danger" | "success";
  active?: boolean;
  onClick?: () => void;
}) {
  const content = (
    <>
      <div className="text-micro font-medium uppercase tracking-[0.06em] text-text-tertiary">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 truncate text-subhead font-medium leading-tight sm:text-figure",
          tone === "danger" ? "text-danger" : tone === "success" ? "text-success" : "text-text-primary"
        )}
      >
        {value}
      </div>
      {note ? <div className="mt-0.5 truncate text-caption text-text-tertiary">{note}</div> : null}
    </>
  );

  if (!onClick) return <div className="px-3 py-2.5">{content}</div>;

  return (
    <button
      className={cn(
        "focus-ring px-3 py-2.5 text-left transition hover:bg-subtle",
        active && (tone === "danger" ? "bg-danger-soft" : tone === "success" ? "bg-success-soft" : "bg-subtle")
      )}
      type="button"
      aria-pressed={active}
      onClick={onClick}
    >
      {content}
      {!note ? (
        <span
          className={cn(
            "mt-0.5 block text-caption font-medium",
            tone === "danger" ? "text-danger" : tone === "success" ? "text-success" : "text-text-secondary"
          )}
        >
          {active ? "Showing these" : "Show these"}
        </span>
      ) : null}
    </button>
  );
}

function ExpenseRow({
  expense,
  userId,
  selected,
  onSelect,
  onOpen,
  onCategory,
  onAttached,
  onAttachError
}: {
  expense: Expense;
  userId: string;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  onOpen: () => void;
  onCategory: () => void;
  onAttached: (receipt: Receipt) => void;
  onAttachError: (message: string) => void;
}) {
  const state = proofState(expense);

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-xl px-2 transition",
        selected ? "bg-accent-soft/70" : "bg-subtle hover:bg-border"
      )}
    >
      <input
        className="h-4 w-4 shrink-0 cursor-pointer accent-[#C9A96E]"
        type="checkbox"
        checked={selected}
        aria-label={`Select ${expense.merchant}`}
        onChange={(event) => onSelect(event.target.checked)}
      />

      <button
        className="focus-ring flex min-w-0 flex-1 items-center gap-2 py-2.5 text-left"
        type="button"
        onClick={onOpen}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-medium text-text-primary">
            {expense.merchant}
          </span>
          <span className="mt-0.5 block text-meta text-text-tertiary">
            {formatShortDate(expense.date)}
          </span>
        </span>

        {/* Fixed width, right aligned: an amount column that sizes to its own
            digits drags everything beside it around from row to row. */}
        <span className="w-[92px] shrink-0 text-right">
          <span className="block text-body font-medium tabular-nums text-text-primary">
            {formatCurrency(expense.amount)}
          </span>
          {/* Receipt status sits under the amount on every row, so the
              merchant keeps the full width and the column reads top to bottom. */}
          <span
            className={cn(
              "block text-caption font-medium",
              state === "Attached" ? "text-success" : state === "Missing" ? "text-danger" : "text-text-tertiary"
            )}
          >
            {state === "Attached" ? "Receipt" : state === "Missing" ? "No receipt" : "Waived"}
          </span>
        </span>
      </button>

      {/* Only where there is nothing yet. A row that already has proof, or was
          deliberately waived, is not a row you are hunting a receipt for. */}
      {state === "Missing" ? (
        <QuickReceiptButton
          expense={expense}
          userId={userId}
          onAttached={onAttached}
          onError={onAttachError}
        />
      ) : null}

      <button
        className="focus-ring hidden w-[116px] shrink-0 items-center rounded-md transition hover:brightness-[0.97] sm:flex"
        type="button"
        aria-label={`Category: ${expense.category}. Change it`}
        onClick={onCategory}
      >
        <CategoryTag category={expense.category} fixedWidth />
      </button>
    </div>
  );
}
