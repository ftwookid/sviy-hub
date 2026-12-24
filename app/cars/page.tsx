"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronLeft, FileText, Plus, TriangleAlert, Wrench } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/PageHeader";
import { AppLoading, SetupNotice } from "@/components/SetupNotice";
import { CarDetailsView, CarOverview, MaintenanceView, NoticedView, ServiceView } from "@/components/cars/CarViews";
import type { CarView } from "@/components/cars/CarViews";
import { CarSheet, DocumentSheet, ObservationSheet, VisitSheet } from "@/components/cars/CarSheets";
import { Card } from "@/components/health/primitives";
import { Button } from "@/components/ui/Button";
import { SkeletonRows } from "@/components/ui/Skeleton";
import { Toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { EMPTY_BOOK, bookFor, isMissingTable, loadCarBook } from "@/lib/cars";
import { todayInputValue } from "@/lib/formatters";
import { isSupabaseConfigured } from "@/lib/supabase";
import { useAuthUser } from "@/lib/useAuthUser";
import type { Car, CarBook, CarDocument, CarObservation, CarVisit } from "@/types/cars";

const TITLES: Record<Exclude<CarView, "overview">, string> = {
  noticed: "What we noticed",
  service: "Service and repairs",
  maintenance: "Maintenance",
  car: "Car and papers"
};

type Sheet =
  | { type: "observation"; row: CarObservation | null }
  | { type: "visit"; row: CarVisit | null }
  | { type: "document"; row: CarDocument | null }
  | { type: "car"; row: Car | null };

const STORAGE_KEY = "cars.selected";

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

const menuPanel =
  "popover-panel absolute right-0 top-[calc(100%+8px)] z-40 min-w-[210px] rounded-2xl border border-border bg-surface p-1 shadow-[0_16px_40px_rgba(80,66,44,0.16)]";
const menuItem =
  "focus-ring flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-body transition-colors duration-200 ease-out";

/** Which car is on screen. A list with a tick, never a blind toggle. */
function CarMenu({ cars, carId, onSelect, onAdd }: { cars: Car[]; carId: string; onSelect: (id: string) => void; onAdd: () => void }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useOutside(open, close);
  const current = cars.find((car) => car.id === carId);
  if (!current) return null;

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="focus-ring inline-flex min-h-11 max-w-[170px] items-center gap-1 rounded-xl border border-border bg-surface px-3 text-body font-medium text-text-primary transition-colors duration-200 ease-out hover:bg-subtle"
      >
        <span className="truncate">{current.name}</span>
        <ChevronDown size={15} strokeWidth={1.8} className="shrink-0 text-text-tertiary" />
      </button>
      {open ? (
        <div role="menu" className={menuPanel}>
          {cars.map((car) => {
            const active = car.id === carId;
            return (
              <button
                key={car.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onSelect(car.id);
                  close();
                }}
                className={cn(menuItem, active ? "bg-accent-soft/70 font-medium text-text-primary" : "text-text-secondary hover:bg-subtle")}
              >
                <span className="min-w-0 flex-1 truncate">
                  {car.name}
                  {car.year ? <span className="ml-1.5 text-meta text-text-tertiary">{car.year}</span> : null}
                </span>
                {active ? <Check size={15} strokeWidth={2} className="shrink-0 text-accent" /> : null}
              </button>
            );
          })}
          <div className="my-1 border-t border-border" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAdd();
              close();
            }}
            className={cn(menuItem, "text-text-secondary hover:bg-subtle")}
          >
            <Plus size={15} strokeWidth={1.8} /> Add a car
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** One button for everything that gets logged, so the kinds stay apart from the first tap. */
function AddMenu({ onPick }: { onPick: (type: "observation" | "visit" | "document") => void }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useOutside(open, close);
  const items = [
    { type: "observation" as const, icon: TriangleAlert, label: "Something we noticed", detail: "Dash warning, noise, codes" },
    { type: "visit" as const, icon: Wrench, label: "Service visit", detail: "What a shop did, the invoice" },
    { type: "document" as const, icon: FileText, label: "Document", detail: "Title, registration, insurance" }
  ];

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label="Add"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="focus-ring grid h-11 w-11 place-items-center rounded-xl bg-accent text-text-primary transition-colors duration-200 ease-out hover:brightness-95"
      >
        <Plus size={20} strokeWidth={2} />
      </button>
      {open ? (
        <div role="menu" className={cn(menuPanel, "min-w-[250px]")}>
          {items.map(({ type, icon: Icon, label, detail }) => (
            <button
              key={type}
              type="button"
              role="menuitem"
              onClick={() => {
                onPick(type);
                close();
              }}
              className={cn(menuItem, "py-1.5 text-text-primary hover:bg-subtle")}
            >
              <Icon size={17} strokeWidth={1.7} className="shrink-0 text-text-tertiary" />
              <span className="min-w-0">
                <span className="block text-body">{label}</span>
                <span className="block text-meta text-text-tertiary">{detail}</span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The drill-down's back header, in the PageHeader's 44px slot, with the add button kept on the right. */
function DetailHeader({ title, onBack, action }: { title: string; onBack: () => void; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex min-h-11 items-center gap-1">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        className="focus-ring -ml-3 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-text-secondary transition-colors duration-200 ease-out hover:bg-subtle hover:text-text-primary"
      >
        <ChevronLeft size={20} strokeWidth={1.8} />
      </button>
      <h1 className="min-w-0 flex-1 truncate text-subhead font-semibold leading-tight tracking-[-0.01em] text-text-primary">{title}</h1>
      {action}
    </div>
  );
}

/**
 * Cars. Everything that happens to the family's cars, kept as four kinds of
 * record rather than one sheet: what we noticed, what a shop did, what was
 * measured, and the papers. The overview answers "what needs doing" for the
 * car on screen; each tile opens one subject in full.
 */
export default function CarsPage() {
  const { user, authLoading } = useAuthUser();
  const [book, setBook] = useState<CarBook>(EMPTY_BOOK);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [carId, setCarId] = useState("");
  const [view, setView] = useState<CarView>("overview");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [toast, setToast] = useState("");
  const today = todayInputValue();

  const load = useCallback(async () => {
    const { book: next, error: failure } = await loadCarBook();
    setError(failure ?? "");
    setBook(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  useEffect(() => {
    if (!book.cars.length) return;
    if (carId && book.cars.some((car) => car.id === carId)) return;
    const saved = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    setCarId(book.cars.find((car) => car.id === saved)?.id ?? book.cars[0].id);
  }, [book.cars, carId]);

  function selectCar(id: string) {
    setCarId(id);
    setView("overview");
    window.localStorage.setItem(STORAGE_KEY, id);
  }

  const car = book.cars.find((candidate) => candidate.id === carId) ?? null;
  const slice = useMemo(() => (car ? bookFor(book, car.id) : EMPTY_BOOK), [book, car]);

  function flash(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  function done(message: string) {
    setSheet(null);
    flash(message);
    load();
  }

  if (!isSupabaseConfigured) return <SetupNotice />;
  if (authLoading || !user) return <AppLoading message="Checking your session..." />;

  const add = <AddMenu onPick={(type) => setSheet({ type, row: null })} />;

  return (
    <AppShell user={user}>
      {view === "overview" || !car ? (
        <PageHeader
          title="Cars"
          action={
            car ? (
              <div className="flex min-w-0 items-center gap-2">
                <CarMenu cars={book.cars} carId={car.id} onSelect={selectCar} onAdd={() => setSheet({ type: "car", row: null })} />
                {add}
              </div>
            ) : undefined
          }
        />
      ) : (
        <DetailHeader
          title={`${car.name} · ${TITLES[view]}`}
          onBack={() => setView("overview")}
          action={
            view === "noticed" ? (
              <AddButton label="Note something" onClick={() => setSheet({ type: "observation", row: null })} />
            ) : view === "service" ? (
              <AddButton label="Add a visit" onClick={() => setSheet({ type: "visit", row: null })} />
            ) : view === "car" ? (
              <AddButton label="Add a document" onClick={() => setSheet({ type: "document", row: null })} />
            ) : undefined
          }
        />
      )}

      <div className="space-y-3">
        {error ? (
          <section className="rounded-[16px] border border-warning/20 bg-warning-soft p-3">
            <p className="text-list text-text-secondary">
              {isMissingTable(error) ? (
                <>
                  Run <code className="rounded bg-white/70 px-1.5 py-0.5">supabase/cars-schema.sql</code> in Supabase, then
                  refresh.
                </>
              ) : (
                "Cars could not be loaded."
              )}
            </p>
            <p className="mt-1.5 text-caption text-warning">{error}</p>
          </section>
        ) : loading ? (
          <SkeletonRows />
        ) : !car ? (
          <Card className="p-4">
            <p className="text-list text-text-secondary">No cars yet.</p>
            <Button variant="accent" className="mt-3" onClick={() => setSheet({ type: "car", row: null })}>
              Add a car
            </Button>
          </Card>
        ) : view === "overview" ? (
          <CarOverview
            car={car}
            book={slice}
            today={today}
            onView={setView}
            onOpenObservation={(row) => setSheet({ type: "observation", row })}
          />
        ) : view === "noticed" ? (
          <NoticedView book={slice} today={today} onOpen={(row) => setSheet({ type: "observation", row })} />
        ) : view === "service" ? (
          <ServiceView car={car} book={slice} today={today} onEdit={(row) => setSheet({ type: "visit", row })} />
        ) : view === "maintenance" ? (
          <MaintenanceView car={car} book={slice} today={today} onEditCar={() => setSheet({ type: "car", row: car })} />
        ) : (
          <CarDetailsView
            car={car}
            book={slice}
            today={today}
            onEditCar={() => setSheet({ type: "car", row: car })}
            onOpenDocument={(row) => setSheet({ type: "document", row })}
            onAddDocument={() => setSheet({ type: "document", row: null })}
          />
        )}
      </div>

      {sheet?.type === "car" ? (
        <CarSheet car={sheet.row} userId={user.id} onClose={() => setSheet(null)} onDone={done} onError={flash} />
      ) : null}
      {car && sheet?.type === "observation" ? (
        <ObservationSheet
          car={car}
          observation={sheet.row}
          visits={slice.visits}
          userId={user.id}
          onClose={() => setSheet(null)}
          onDone={done}
          onError={flash}
        />
      ) : null}
      {car && sheet?.type === "visit" ? (
        <VisitSheet
          car={car}
          visit={sheet.row}
          readings={sheet.row ? slice.readings.filter((reading) => reading.visit_id === sheet.row!.id) : []}
          userId={user.id}
          onClose={() => setSheet(null)}
          onDone={done}
          onError={flash}
        />
      ) : null}
      {car && sheet?.type === "document" ? (
        <DocumentSheet
          car={car}
          document={sheet.row}
          userId={user.id}
          onClose={() => setSheet(null)}
          onDone={done}
          onError={flash}
        />
      ) : null}

      {toast ? <Toast message={toast} /> : null}
    </AppShell>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="focus-ring grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-text-primary transition-colors duration-200 ease-out hover:brightness-95"
    >
      <Plus size={20} strokeWidth={2} />
    </button>
  );
}
