"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateField } from "@/components/ui/DateField";
import { cn } from "@/lib/cn";
import { formatCurrency, todayInputValue } from "@/lib/formatters";
import { supabase } from "@/lib/supabase";
import { normalizeCostKind } from "@/lib/vehicle";
import { VEHICLE_COST_KINDS } from "@/types/vehicle";
import type { VehicleCost, VehicleCostKind, VehicleProfile } from "@/types/vehicle";

/**
 * Where the car's numbers are entered.
 *
 * It lives in settings rather than on Mileage because it is setup, not reading:
 * fuel economy is typed once and a repair a few times a year, while the page
 * that consumes them is opened to look at totals. Everyone sees the result;
 * only an admin gets this card.
 */
export function VehicleSettingsCard({ userId, showTitle = true }: { userId: string; showTitle?: boolean }) {
  const [profile, setProfile] = useState<VehicleProfile | null>(null);
  const [costs, setCosts] = useState<VehicleCost[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [mpgInput, setMpgInput] = useState("");
  const [fuelPriceInput, setFuelPriceInput] = useState("");

  const [costDate, setCostDate] = useState(todayInputValue());
  const [costKind, setCostKind] = useState<VehicleCostKind>("Fuel");
  const [costAmount, setCostAmount] = useState("");
  const [costNote, setCostNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingNote, setEditingNote] = useState<string | null>(null);
  // A logged cost is a receipt somebody typed up months ago, and the trash sits
  // on every row of the ledger — so it asks before the row goes.
  const [deletingCost, setDeletingCost] = useState<VehicleCost | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError("");

    // One car, one ledger, shared like the rest of the books.
    const [{ data: profileData, error: profileError }, { data: costData, error: costError }] = await Promise.all([
      supabase.from("vehicle_profiles").select("*").order("updated_at", { ascending: false }).limit(1),
      supabase.from("vehicle_costs").select("*").order("incurred_on", { ascending: false })
    ]);

    if (profileError || costError) {
      setError((profileError ?? costError)!.message);
      setLoading(false);
      return;
    }

    const nextProfile = (((profileData ?? []) as VehicleProfile[])[0] ?? null) as VehicleProfile | null;
    setProfile(nextProfile);
    setMpgInput(nextProfile?.mpg != null ? String(nextProfile.mpg) : "");
    setFuelPriceInput(nextProfile?.fuel_price != null ? String(nextProfile.fuel_price) : "");
    setCosts(((costData ?? []) as VehicleCost[]).map((cost) => ({ ...cost, kind: normalizeCostKind(cost.kind) })));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const mpg = profile?.mpg != null ? Number(profile.mpg) : null;
  const fuelPrice = profile?.fuel_price != null ? Number(profile.fuel_price) : null;
  const logged = useMemo(() => costs.reduce((sum, cost) => sum + Number(cost.amount), 0), [costs]);

  async function saveProfile(next: { mpg?: string; fuel_price?: string }) {
    if (!supabase) return;
    // Update the existing row wherever it sits, so a second admin editing does
    // not open a rival car alongside the first.
    const { error: saveError } = await supabase.from("vehicle_profiles").upsert(
      {
        ...(profile ? { id: profile.id } : {}),
        user_id: profile?.user_id ?? userId,
        mpg: next.mpg !== undefined ? (next.mpg === "" ? null : Number(next.mpg)) : mpg,
        fuel_price:
          next.fuel_price !== undefined ? (next.fuel_price === "" ? null : Number(next.fuel_price)) : fuelPrice,
        updated_at: new Date().toISOString()
      },
      { onConflict: profile ? "id" : "user_id" }
    );
    if (saveError) {
      setError(saveError.message);
      return;
    }
    load();
  }

  async function addCost() {
    if (!supabase) return;
    const amount = Number(costAmount);
    if (!costDate || !amount) return;

    setSaving(true);
    const { error: insertError } = await supabase.from("vehicle_costs").insert({
      user_id: userId,
      incurred_on: costDate,
      kind: costKind,
      amount,
      note: costNote.trim() || null
    });
    setSaving(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setCostAmount("");
    setCostNote("");
    setAdding(false);
    load();
  }

  /** A note written months ago is the one most likely to need correcting. */
  async function updateNote(id: string, note: string) {
    if (!supabase) return;
    const trimmed = note.trim() || null;
    setCosts((current) => current.map((cost) => (cost.id === id ? { ...cost, note: trimmed } : cost)));
    const { error: updateError } = await supabase.from("vehicle_costs").update({ note: trimmed }).eq("id", id);
    if (updateError) setError(updateError.message);
  }

  async function removeCost(id: string) {
    if (!supabase) return;
    const { error: deleteError } = await supabase.from("vehicle_costs").delete().eq("id", id);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    load();
  }

  const field =
    "focus-ring h-10 w-full rounded-xl border border-border bg-subtle px-3 text-label text-text-primary placeholder:text-text-tertiary";

  const dateLabel = (iso: string) =>
    new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(`${iso}T12:00:00`));

  return (
    // One card, three blocks split by a rule: what the fuel costs, the button to
    // log a cost, and the ledger. The entry form is closed until it is wanted —
    // the screen is opened to read the ledger far more often than to add to it.
    <section
      id="car-settings"
      className="scroll-mt-6 overflow-hidden rounded-[20px] border border-border bg-surface shadow-card"
    >
      {showTitle ? (
        <div className="px-3.5 pt-3.5">
          <h2 className="text-label font-semibold leading-tight text-text-primary">Car</h2>
        </div>
      ) : null}

      {error ? (
        <p className="mx-3.5 mt-3 rounded-xl bg-warning-soft px-3 py-2 text-meta text-warning">{error}</p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 p-3.5">
        <label className="block">
          <span className="block text-micro font-medium uppercase tracking-[0.05em] text-text-tertiary">Miles per gallon</span>
          <input
            className={cn(field, "mt-1 h-11")}
            type="number"
            step="0.1"
            min="0"
            inputMode="decimal"
            placeholder="26"
            value={mpgInput}
            onChange={(event) => setMpgInput(event.target.value)}
            onBlur={() => {
              if (mpgInput !== (mpg != null ? String(mpg) : "")) saveProfile({ mpg: mpgInput });
            }}
          />
        </label>
        <label className="block">
          <span className="block text-micro font-medium uppercase tracking-[0.05em] text-text-tertiary">Fuel, $ a gallon</span>
          <input
            className={cn(field, "mt-1 h-11")}
            type="number"
            step="0.01"
            min="0"
            inputMode="decimal"
            placeholder="4.29"
            value={fuelPriceInput}
            onChange={(event) => setFuelPriceInput(event.target.value)}
            onBlur={() => {
              if (fuelPriceInput !== (fuelPrice != null ? String(fuelPrice) : "")) {
                saveProfile({ fuel_price: fuelPriceInput });
              }
            }}
          />
        </label>
      </div>

      <div className="flex min-h-14 items-center gap-3 border-t border-border bg-subtle px-3.5 py-2">
        <div className="min-w-0 flex-1">
          <div className="text-label font-semibold text-text-primary">Repairs and upkeep</div>
          <div className="text-meta text-text-secondary">
            {costs.length ? `${formatCurrency(logged)} logged` : "Fuel is worked out from the miles"}
          </div>
        </div>
        {!adding ? (
          <Button variant="soft" className="shrink-0 bg-surface" onClick={() => setAdding(true)}>
            <Plus size={16} strokeWidth={1.8} />
            Add cost
          </Button>
        ) : null}
      </div>

      {adding ? (
        <div className="border-t border-border p-3.5">
          {/* Buttons above the fields: below them they sit under the iOS keyboard. */}
          <div className="mb-3 flex items-center justify-between gap-2">
            <Button variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button variant="accent" onClick={addCost} disabled={saving || !costAmount}>
              {saving ? "Saving..." : "Save cost"}
            </Button>
          </div>
          <div className="grid gap-3">
            <DateField label="Date" value={costDate} onChange={setCostDate} />
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-2 block text-meta font-medium uppercase tracking-[0.04em] text-text-tertiary">Kind</span>
                <select
                  className={cn(field, "h-11 font-medium")}
                  value={costKind}
                  onChange={(event) => setCostKind(event.target.value as VehicleCostKind)}
                >
                  {/* Service and repairs are logged in Cars, against the car, and reach
                      Mileage from there; this ledger keeps the rest. */}
                  {VEHICLE_COST_KINDS.filter((kind) => kind !== "Maintenance" && kind !== "Repair").map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-2 block text-meta font-medium uppercase tracking-[0.04em] text-text-tertiary">
                  Amount
                </span>
                <input
                  className={cn(field, "h-11")}
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={costAmount}
                  onChange={(event) => setCostAmount(event.target.value)}
                />
              </label>
            </div>
            <input
              aria-label="Note"
              className={cn(field, "h-11")}
              placeholder="Note (optional)"
              value={costNote}
              onChange={(event) => setCostNote(event.target.value)}
            />
            <p className="text-meta text-text-tertiary">
              Service and repairs go in{" "}
              <a href="/cars" className="font-medium text-text-secondary underline-offset-2 hover:underline">
                Cars
              </a>
              .
            </p>
          </div>
        </div>
      ) : null}

      {loading ? null : costs.length ? (
        <ul>
          {costs.map((cost) => (
            <li key={cost.id} className="flex items-start gap-2 border-t border-border py-2 pl-3.5 pr-1.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-list font-medium text-text-primary">{cost.kind}</span>
                  <span className="text-list font-medium tabular-nums text-text-primary">{formatCurrency(cost.amount)}</span>
                </div>
                <div className="text-meta text-text-tertiary">{dateLabel(cost.incurred_on)}</div>
                {/* Read as text; a tap turns it into a field. As a permanent input it
                    sat at the 16px phone floor, louder than the row it annotates. */}
                {editingNote === cost.id ? (
                  <input
                    aria-label="Note"
                    autoFocus
                    className="focus-ring mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-subtle px-3 text-list text-text-primary"
                    placeholder="Add a note"
                    defaultValue={cost.note ?? ""}
                    onBlur={(event) => {
                      setEditingNote(null);
                      if ((event.target.value.trim() || null) !== cost.note) updateNote(cost.id, event.target.value);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur();
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingNote(cost.id)}
                    className={cn(
                      "focus-ring -ml-1.5 flex min-h-9 w-full items-center rounded-lg px-1.5 text-left text-list transition-colors duration-200 ease-out hover:bg-subtle",
                      cost.note ? "text-text-secondary" : "text-text-tertiary"
                    )}
                  >
                    {cost.note || "Add a note"}
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="Delete cost"
                className="focus-ring grid h-11 w-11 shrink-0 place-items-center rounded-xl text-text-tertiary transition-colors duration-200 ease-out hover:bg-subtle hover:text-danger"
                onClick={() => setDeletingCost(cost)}
              >
                <Trash2 size={16} strokeWidth={1.7} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {deletingCost ? (
        <ConfirmDialog
          title={`Delete this ${deletingCost.kind.toLowerCase()} cost?`}
          description={`${formatCurrency(deletingCost.amount)} leaves the ledger, and what the car has taken back comes down by that much.`}
          confirmLabel="Delete it"
          onCancel={() => setDeletingCost(null)}
          onConfirm={() => {
            const target = deletingCost;
            setDeletingCost(null);
            void removeCost(target.id);
          }}
        />
      ) : null}
    </section>
  );
}
