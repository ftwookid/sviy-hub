import { supabase } from "@/lib/supabase";
import { parseLocalDate, toInputDate } from "@/lib/formatters";
import { READING_ITEMS, SERVICE_ITEMS } from "@/types/cars";
import type {
  Car,
  CarBook,
  CarDocument,
  CarObservation,
  CarReading,
  CarVisit,
  ServiceInterval,
  ServiceKey
} from "@/types/cars";

export const EMPTY_BOOK: CarBook = { cars: [], visits: [], observations: [], readings: [], documents: [] };

export function isMissingTable(message: string) {
  return /PGRST205|42P01|does not exist|schema cache/i.test(message);
}

export async function loadCarBook(): Promise<{ book: CarBook; error: string | null }> {
  if (!supabase) return { book: EMPTY_BOOK, error: null };
  const [cars, visits, observations, readings, documents] = await Promise.all([
    supabase.from("cars").select("*").order("sort_order").order("created_at"),
    supabase.from("car_visits").select("*").order("visit_on", { ascending: false }),
    supabase.from("car_observations").select("*").order("observed_on", { ascending: false }),
    supabase.from("car_readings").select("*").order("read_on"),
    supabase.from("car_documents").select("*").order("doc_on", { ascending: false, nullsFirst: false })
  ]);
  const failure = cars.error ?? visits.error ?? observations.error ?? readings.error ?? documents.error;
  if (failure) return { book: EMPTY_BOOK, error: `${failure.code ?? ""} ${failure.message}`.trim() };
  return {
    book: {
      cars: (cars.data ?? []) as Car[],
      visits: ((visits.data ?? []) as CarVisit[]).map((visit) => ({
        ...visit,
        cost: visit.cost == null ? null : Number(visit.cost),
        work: visit.work ?? [],
        services: visit.services ?? []
      })),
      observations: ((observations.data ?? []) as CarObservation[]).map((row) => ({ ...row, codes: row.codes ?? [] })),
      readings: ((readings.data ?? []) as CarReading[]).map((row) => ({ ...row, value: Number(row.value) })),
      documents: (documents.data ?? []) as CarDocument[]
    },
    error: null
  };
}

/** One car's slice of the book. */
export function bookFor(book: CarBook, carId: string): CarBook {
  return {
    cars: book.cars.filter((car) => car.id === carId),
    visits: book.visits.filter((row) => row.car_id === carId),
    observations: book.observations.filter((row) => row.car_id === carId),
    readings: book.readings.filter((row) => row.car_id === carId),
    documents: book.documents.filter((row) => row.car_id === carId)
  };
}

export type Odometer = { mileage: number; date: string } | null;

/** Never typed on its own: the highest mileage written on any record. */
export function odometer(book: CarBook): Odometer {
  const points: { mileage: number; date: string }[] = [
    ...book.visits.map((row) => ({ mileage: row.mileage, date: row.visit_on })),
    ...book.observations.map((row) => ({ mileage: row.mileage, date: row.observed_on })),
    ...book.readings.map((row) => ({ mileage: row.mileage, date: row.read_on }))
  ].filter((point): point is { mileage: number; date: string } => point.mileage != null);
  if (!points.length) return null;
  return points.reduce((best, point) => (point.mileage > best.mileage ? point : best));
}

export function addMonths(date: string, months: number) {
  const value = parseLocalDate(date);
  value.setMonth(value.getMonth() + months);
  return toInputDate(value);
}

export function daysUntil(date: string, today: string) {
  return Math.round((parseLocalDate(date).getTime() - parseLocalDate(today).getTime()) / 86_400_000);
}

export type DueState = "overdue" | "soon" | "ok" | "untracked" | "never";

export type MaintenanceRow = {
  key: ServiceKey;
  label: string;
  last: { date: string; mileage: number | null; visitId: string } | null;
  interval: ServiceInterval | null;
  dueMileage: number | null;
  dueDate: string | null;
  milesLeft: number | null;
  daysLeft: number | null;
  state: DueState;
};

const SOON_MILES = 1000;
const SOON_DAYS = 30;

/**
 * Each maintenance item: when it was last done, and — if the car has an
 * interval for it — when it is next due, by whichever of miles or months comes
 * first. An item with no interval still shows when it was last done.
 */
export function maintenance(car: Car, book: CarBook, today: string): MaintenanceRow[] {
  const odo = odometer(book);
  return SERVICE_ITEMS.map(({ key, label }) => {
    const done = book.visits
      .filter((visit) => visit.services.includes(key))
      .sort((a, b) => b.visit_on.localeCompare(a.visit_on))[0];
    const interval = car.service_intervals?.[key] ?? null;
    const hasInterval = Boolean(interval && (interval.miles || interval.months));
    const last = done ? { date: done.visit_on, mileage: done.mileage, visitId: done.id } : null;

    const dueMileage = last?.mileage != null && interval?.miles ? last.mileage + interval.miles : null;
    const dueDate = last && interval?.months ? addMonths(last.date, interval.months) : null;
    const milesLeft = dueMileage != null && odo ? dueMileage - odo.mileage : null;
    const daysLeft = dueDate ? daysUntil(dueDate, today) : null;

    let state: DueState = "untracked";
    if (hasInterval) {
      if (!last) state = "never";
      else if ((milesLeft != null && milesLeft <= 0) || (daysLeft != null && daysLeft <= 0)) state = "overdue";
      else if ((milesLeft != null && milesLeft <= SOON_MILES) || (daysLeft != null && daysLeft <= SOON_DAYS)) state = "soon";
      else state = "ok";
    }
    return { key, label, last, interval: hasInterval ? interval : null, dueMileage, dueDate, milesLeft, daysLeft, state };
  });
}

export type ReadingTrend = {
  key: string;
  label: string;
  unit: string;
  points: CarReading[];
};

export function readingTrends(book: CarBook): ReadingTrend[] {
  return READING_ITEMS.map(({ key, label, unit }) => ({
    key,
    label,
    unit,
    points: book.readings.filter((reading) => reading.item === key).sort((a, b) => a.read_on.localeCompare(b.read_on))
  })).filter((trend) => trend.points.length);
}

export type Spend = {
  total: number;
  visits: number;
  /** Repairs and diagnosis only — what the car costs beyond keeping it serviced. */
  repairs: number;
  bySystem: { system: string; amount: number; count: number }[];
  byYear: { year: string; amount: number; count: number }[];
  /** Miles driven while we owned it, when both ends are known. */
  milesOwned: number | null;
  perThousand: number | null;
};

/** Spend while we own the car (visits on or after the purchase date). */
export function spend(car: Car, book: CarBook): Spend {
  const owned = book.visits.filter((visit) => !car.purchased_on || visit.visit_on >= car.purchased_on.slice(0, 7));
  const paid = owned.filter((visit) => visit.cost != null && visit.cost > 0);
  const total = paid.reduce((sum, visit) => sum + Number(visit.cost), 0);
  const repairs = paid
    .filter((visit) => visit.kind === "Repair" || visit.kind === "Diagnosis")
    .reduce((sum, visit) => sum + Number(visit.cost), 0);

  const group = (keyOf: (visit: CarVisit) => string) => {
    const map = new Map<string, { amount: number; count: number }>();
    paid.forEach((visit) => {
      const key = keyOf(visit);
      const current = map.get(key) ?? { amount: 0, count: 0 };
      map.set(key, { amount: current.amount + Number(visit.cost), count: current.count + 1 });
    });
    return map;
  };

  const bySystem = Array.from(group((visit) => visit.system || "Other").entries())
    .map(([system, value]) => ({ system, ...value }))
    .sort((a, b) => b.amount - a.amount);
  const byYear = Array.from(group((visit) => visit.visit_on.slice(0, 4)).entries())
    .map(([year, value]) => ({ year, ...value }))
    .sort((a, b) => b.year.localeCompare(a.year));

  const odo = odometer(book);
  const start =
    car.purchase_mileage ??
    owned
      .map((visit) => visit.mileage)
      .filter((mileage): mileage is number => mileage != null)
      .reduce<number | null>((min, mileage) => (min == null || mileage < min ? mileage : min), null);
  const milesOwned = odo && start != null && odo.mileage > start ? odo.mileage - start : null;

  return {
    total,
    visits: owned.length,
    repairs,
    bySystem,
    byYear,
    milesOwned,
    perThousand: milesOwned && milesOwned >= 500 ? (total / milesOwned) * 1000 : null
  };
}

/** Systems that have had more than one thing noticed: the pattern worth seeing. */
export function repeats(book: CarBook) {
  const map = new Map<string, { count: number; open: number; last: string }>();
  book.observations.forEach((row) => {
    const current = map.get(row.system) ?? { count: 0, open: 0, last: "" };
    map.set(row.system, {
      count: current.count + 1,
      open: current.open + (row.status === "Resolved" ? 0 : 1),
      last: row.observed_on > current.last ? row.observed_on : current.last
    });
  });
  return Array.from(map.entries())
    .map(([system, value]) => ({ system, ...value }))
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}

export function formatMiles(value: number | null | undefined) {
  return value == null ? "" : `${Math.round(value).toLocaleString("en-US")} mi`;
}

export function carTitle(car: Car) {
  return [car.year, car.make, car.model].filter(Boolean).join(" ") || car.name;
}

/** Blank stays blank. */
export function intOrNull(input: string): number | null {
  const trimmed = input.replace(/[,\s]/g, "");
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? Math.round(value) : null;
}

export function moneyOrNull(input: string): number | null {
  const trimmed = input.replace(/[$,\s]/g, "");
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}

export function textOrNull(input: string) {
  const trimmed = input.trim();
  return trimmed ? trimmed : null;
}

type Table = "cars" | "car_visits" | "car_observations" | "car_readings" | "car_documents";

export async function saveRow(table: Table, id: string | null, row: Record<string, unknown>, userId: string) {
  if (!supabase) return { id: null, error: "Supabase is not configured" };
  if (id) {
    const patch = table === "car_readings" || table === "car_documents" ? row : { ...row, updated_at: new Date().toISOString() };
    const { error } = await supabase.from(table).update(patch).eq("id", id);
    return { id, error: error?.message ?? null };
  }
  const { data, error } = await supabase.from(table).insert({ ...row, user_id: userId }).select("id").single();
  return { id: (data as { id: string } | null)?.id ?? null, error: error?.message ?? null };
}

export async function deleteRow(table: Table, id: string) {
  if (!supabase) return "Supabase is not configured";
  const { error } = await supabase.from(table).delete().eq("id", id);
  return error?.message ?? null;
}

/**
 * Readings typed into a visit: replace that visit's set. A blank field removes
 * the reading — a missing measurement is not a zero.
 */
export async function saveVisitReadings(
  carId: string,
  visitId: string,
  date: string,
  mileage: number | null,
  values: Record<string, number | null>,
  userId: string
) {
  if (!supabase) return "Supabase is not configured";
  const { error: deleteError } = await supabase.from("car_readings").delete().eq("visit_id", visitId);
  if (deleteError) return deleteError.message;
  const rows = Object.entries(values)
    .filter(([, value]) => value != null)
    .map(([item, value]) => ({ car_id: carId, visit_id: visitId, read_on: date, mileage, item, value, user_id: userId }));
  if (!rows.length) return null;
  const { error } = await supabase.from("car_readings").insert(rows);
  return error?.message ?? null;
}

/** Mileage's "Spent on the car" counts the service and repairs of the business car(s). */
export async function loadBusinessCarCosts() {
  if (!supabase) return [];
  const { data: cars, error } = await supabase.from("cars").select("id").eq("in_business", true);
  if (error || !cars?.length) return [];
  const { data: visits, error: visitError } = await supabase
    .from("car_visits")
    .select("id, user_id, visit_on, kind, cost, title, created_at")
    .in(
      "car_id",
      cars.map((car) => car.id)
    )
    .not("cost", "is", null);
  if (visitError) return [];
  return (visits ?? []) as Pick<CarVisit, "id" | "user_id" | "visit_on" | "kind" | "cost" | "title" | "created_at">[];
}
