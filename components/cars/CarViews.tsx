"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Activity, AlertTriangle, ChevronDown, ExternalLink, FileText, Pencil, Plus, ScanLine, Wrench } from "lucide-react";
import { Block, Card, Stat, StatStrip, Tile } from "@/components/health/primitives";
import { cn } from "@/lib/cn";
import { carTitle, daysUntil, formatMiles, maintenance, odometer, readingTrends, repeats, spend } from "@/lib/cars";
import { formatCurrency, formatCurrencyRounded, formatDateWithYear, formatShortDate } from "@/lib/formatters";
import { READING_ITEMS, SERVICE_ITEMS } from "@/types/cars";
import type { Car, CarBook, CarDocument, CarObservation, CarVisit } from "@/types/cars";
import type { MaintenanceRow } from "@/lib/cars";

export type CarView = "overview" | "noticed" | "service" | "maintenance" | "car";

/** Dates this year read short; older ones carry the year, or "Sep 3" means the wrong September. */
function when(date: string, today: string) {
  return date.slice(0, 4) === today.slice(0, 4) ? formatShortDate(date) : formatDateWithYear(date);
}

const serviceLabel = (key: string) => SERVICE_ITEMS.find((item) => item.key === key)?.label ?? key;
const readingItem = (key: string) => READING_ITEMS.find((item) => item.key === key);

function dueText(row: MaintenanceRow, today: string) {
  if (row.state === "never") return "No record";
  if (row.state === "overdue") {
    if (row.milesLeft != null && row.milesLeft <= 0) return `Overdue ${formatMiles(-row.milesLeft)}`;
    return `Overdue since ${when(row.dueDate!, today)}`;
  }
  const parts: string[] = [];
  if (row.milesLeft != null) parts.push(`${formatMiles(row.milesLeft)} left`);
  if (row.dueDate) parts.push(when(row.dueDate, today));
  return parts.join(" · ");
}

const STATE_RANK = { overdue: 0, soon: 1, never: 2, ok: 3, untracked: 4 } as const;

function urgent(rows: MaintenanceRow[]) {
  return rows.filter((row) => row.interval).sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || (a.milesLeft ?? 1e9) - (b.milesLeft ?? 1e9));
}

/** Documents worth a look now: expiring within 60 days, or lapsed in the last 30. */
function expiring(documents: CarDocument[], today: string) {
  return documents
    .filter((doc) => doc.expires_on)
    .map((doc) => ({ doc, days: daysUntil(doc.expires_on!, today) }))
    .filter(({ days }) => days <= 60 && days >= -30)
    .sort((a, b) => a.days - b.days);
}

function KindIcon({ observation }: { observation: CarObservation }) {
  const Icon = observation.kind === "Warning" ? AlertTriangle : observation.kind === "Scan" ? ScanLine : Activity;
  return (
    <span
      className={cn(
        "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full",
        observation.status === "Open"
          ? "bg-danger-soft text-danger"
          : observation.status === "Watching"
            ? "bg-warning-soft text-warning"
            : "bg-subtle text-text-tertiary"
      )}
    >
      <Icon size={15} strokeWidth={1.8} />
    </span>
  );
}

function RowButton({ onClick, children, className }: { onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "focus-ring flex min-h-11 w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors duration-200 ease-out hover:bg-subtle/50",
        className
      )}
    >
      {children}
    </button>
  );
}

function ObservationRow({ observation, today, onOpen }: { observation: CarObservation; today: string; onOpen: () => void }) {
  const meta = [
    when(observation.observed_on, today) + (observation.observed_time ? `, ${observation.observed_time}` : ""),
    observation.mileage != null ? formatMiles(observation.mileage) : null,
    observation.system
  ].filter(Boolean);
  return (
    <RowButton onClick={onOpen}>
      <KindIcon observation={observation} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-list text-text-primary">{observation.message}</span>
        <span className="mt-0.5 block text-meta text-text-tertiary">
          {meta.join(" · ")}
          {observation.codes.length ? <span className="text-text-secondary"> · {observation.codes.join(" ")}</span> : null}
        </span>
        {observation.status !== "Open" && observation.resolution ? (
          <span className="mt-0.5 line-clamp-2 block text-meta text-text-secondary">{observation.resolution}</span>
        ) : null}
      </span>
    </RowButton>
  );
}

function BlockTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-2 px-3 pt-1">
      <h2 className="text-list font-semibold leading-tight text-text-primary">{title}</h2>
      {action}
    </div>
  );
}

function SmallAction({ icon: Icon, label, onClick }: { icon: typeof Plus; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="focus-ring-child -mr-1.5 inline-flex min-h-11 items-center px-1.5 text-meta font-medium text-text-secondary transition-colors duration-200 ease-out hover:text-text-primary"
    >
      <span className="focus-ring inline-flex items-center gap-1 rounded-lg">
        <Icon size={14} strokeWidth={1.8} />
        {label}
      </span>
    </button>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-3 pb-3 text-list text-text-tertiary">{children}</p>;
}

/* ─────────────────────────── Overview ─────────────────────────── */

export function CarOverview({
  car,
  book,
  today,
  onView,
  onOpenObservation
}: {
  car: Car;
  book: CarBook;
  today: string;
  onView: (view: CarView) => void;
  onOpenObservation: (observation: CarObservation) => void;
}) {
  const odo = odometer(book);
  const money = spend(car, book);
  const thisYear = money.byYear.find((row) => row.year === today.slice(0, 4));
  const open = book.observations.filter((row) => row.status === "Open");
  const watching = book.observations.filter((row) => row.status === "Watching");
  const schedule = urgent(maintenance(car, book, today));
  const dueNow = schedule.filter((row) => row.state === "overdue" || row.state === "soon");
  const papers = expiring(book.documents, today);
  const next = schedule.find((row) => row.state !== "never");
  const attention = [...open, ...watching];

  return (
    <>
      <Card>
        <StatStrip columns="grid-cols-3">
          <Stat
            label="Odometer"
            value={odo ? Math.round(odo.mileage).toLocaleString("en-US") : "—"}
            detail={odo ? `mi · ${when(odo.date, today)}` : "No mileage yet"}
          />
          <Stat
            label={`Spent ${today.slice(0, 4)}`}
            value={formatCurrencyRounded(thisYear?.amount ?? 0)}
            detail={`${thisYear?.count ?? 0} paid visit${thisYear?.count === 1 ? "" : "s"}`}
          />
          <Stat
            label="Open"
            value={String(open.length)}
            detail={watching.length ? `${watching.length} watching` : "Nothing watched"}
            tone={open.length ? "bad" : undefined}
          />
        </StatStrip>

        <Block>
          <BlockTitle title="Needs attention" />
          {attention.length || dueNow.length || papers.length ? (
            <div className="divide-y divide-border border-t border-border">
              {attention.map((observation) => (
                <ObservationRow
                  key={observation.id}
                  observation={observation}
                  today={today}
                  onOpen={() => onOpenObservation(observation)}
                />
              ))}
              {dueNow.map((row) => (
                <RowButton key={row.key} onClick={() => onView("maintenance")}>
                  <span
                    className={cn(
                      "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full",
                      row.state === "overdue" ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning"
                    )}
                  >
                    <Wrench size={14} strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-list text-text-primary">{row.label}</span>
                    <span className="mt-0.5 block text-meta text-text-tertiary">
                      {row.dueMileage != null ? `Due at ${formatMiles(row.dueMileage)}` : null}
                      {row.dueMileage != null && row.dueDate ? " or " : null}
                      {row.dueDate ? when(row.dueDate, today) : null}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 pt-0.5 text-list font-medium",
                      row.state === "overdue" ? "text-danger" : "text-warning"
                    )}
                  >
                    {dueText(row, today).split(" · ")[0]}
                  </span>
                </RowButton>
              ))}
              {papers.map(({ doc, days }) => (
                <RowButton key={doc.id} onClick={() => onView("car")}>
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-warning-soft text-warning">
                    <FileText size={14} strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-list text-text-primary">{doc.title}</span>
                    <span className="mt-0.5 block text-meta text-text-tertiary">
                      {days < 0 ? "Expired" : "Expires"} {when(doc.expires_on!, today)}
                    </span>
                  </span>
                </RowButton>
              ))}
            </div>
          ) : (
            <Empty>Nothing open, nothing due.</Empty>
          )}
        </Block>
      </Card>

      <Card>
        <div className="grid grid-cols-2 divide-x divide-border">
          <Tile
            label="Noticed"
            value={String(book.observations.length)}
            detail={`${open.length} open · ${repeats(book).filter((row) => row.count > 1).length} repeat systems`}
            onClick={() => onView("noticed")}
          />
          <Tile
            label="Service"
            value={formatCurrencyRounded(money.total)}
            detail={`${money.visits} visits${car.purchased_on || car.purchase_mileage ? " since bought" : ""}`}
            onClick={() => onView("service")}
          />
        </div>
        <div className="grid grid-cols-2 divide-x divide-border border-t border-border">
          <Tile
            label="Maintenance"
            value={next ? next.label : "Not set"}
            detail={next ? dueText(next, today).split(" · ")[0] : "Set intervals"}
            tone={next?.state === "overdue" ? "bad" : undefined}
            onClick={() => onView("maintenance")}
          />
          <Tile
            label="Car & papers"
            value={car.vin ? `…${car.vin.slice(-6)}` : carTitle(car)}
            detail={`${book.documents.length} document${book.documents.length === 1 ? "" : "s"}`}
            onClick={() => onView("car")}
          />
        </div>
      </Card>
    </>
  );
}

/* ─────────────────────────── What we noticed ─────────────────────────── */

export function NoticedView({
  book,
  today,
  onOpen
}: {
  book: CarBook;
  today: string;
  onOpen: (observation: CarObservation) => void;
}) {
  const groups = (["Open", "Watching", "Resolved"] as const).map((status) => ({
    status,
    rows: book.observations.filter((row) => row.status === status)
  }));
  const bySystem = repeats(book);
  const max = Math.max(1, ...bySystem.map((row) => row.count));

  return (
    <Card>
      <StatStrip columns="grid-cols-3">
        {groups.map(({ status, rows }) => (
          <Stat
            key={status}
            label={status}
            value={String(rows.length)}
            tone={status === "Open" && rows.length ? "bad" : undefined}
          />
        ))}
      </StatStrip>

      {bySystem.length ? (
        <Block>
          <BlockTitle title="By system" />
          <div className="space-y-1.5 px-3 pb-3">
            {bySystem.map((row) => (
              <div key={row.system} className="grid grid-cols-[132px_1fr_auto] items-center gap-2.5">
                <span className="truncate text-list text-text-primary">{row.system}</span>
                <span className="h-2 overflow-hidden rounded-full bg-subtle">
                  <span
                    className={cn("block h-full rounded-full", row.open ? "bg-danger/70" : "bg-accent")}
                    style={{ width: `${(row.count / max) * 100}%` }}
                  />
                </span>
                <span className="w-[92px] text-right text-meta text-text-secondary">
                  {row.count}× · {when(row.last, today)}
                </span>
              </div>
            ))}
          </div>
        </Block>
      ) : null}

      {groups.map(({ status, rows }) =>
        rows.length ? (
          <Block key={status}>
            <BlockTitle title={status} />
            <div className="divide-y divide-border border-t border-border">
              {rows.map((observation) => (
                <ObservationRow key={observation.id} observation={observation} today={today} onOpen={() => onOpen(observation)} />
              ))}
            </div>
          </Block>
        ) : null
      )}
      {!book.observations.length ? <Empty>Nothing noted yet. Dash warnings, noises and scanned codes go here.</Empty> : null}
    </Card>
  );
}

/* ─────────────────────────── What shops did ─────────────────────────── */

function VisitRow({
  visit,
  book,
  today,
  onEdit
}: {
  visit: CarVisit;
  book: CarBook;
  today: string;
  onEdit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const readings = book.readings.filter((reading) => reading.visit_id === visit.id);
  const fixes = book.observations.filter((row) => row.visit_id === visit.id);

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="focus-ring flex min-h-11 w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors duration-200 ease-out hover:bg-subtle/50"
      >
        <span className="w-[52px] shrink-0 pt-px">
          <span className="block text-list font-medium text-text-primary">{formatShortDate(visit.visit_on)}</span>
          <span className="block text-meta text-text-tertiary">{visit.visit_on.slice(0, 4)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block text-list text-text-primary", open ? "" : "line-clamp-2")}>{visit.title}</span>
          <span className="mt-0.5 block truncate text-meta text-text-tertiary">
            {[visit.shop, visit.mileage != null ? formatMiles(visit.mileage) : null].filter(Boolean).join(" · ") || visit.kind}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 pt-px">
          <span className="text-list font-medium text-text-primary">
            {visit.cost != null ? formatCurrency(visit.cost) : "—"}
          </span>
          <ChevronDown
            size={15}
            strokeWidth={1.8}
            className={cn("text-text-tertiary transition-transform duration-200 ease-out", open ? "rotate-180" : "")}
          />
        </span>
      </button>

      {open ? (
        <div className="space-y-2 px-3 pb-3 pl-[74px]">
          {visit.work.length ? (
            <ul className="list-disc space-y-0.5 pl-4 text-list text-text-secondary marker:text-text-tertiary">
              {visit.work.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null}
          {visit.services.length ? (
            <div className="flex flex-wrap gap-1">
              {visit.services.map((key) => (
                <span key={key} className="rounded-full bg-accent-soft px-2 py-0.5 text-caption font-medium text-text-primary">
                  {serviceLabel(key)}
                </span>
              ))}
            </div>
          ) : null}
          {readings.length ? (
            <p className="text-meta text-text-secondary">
              {readings
                .map((reading) => `${readingItem(reading.item)?.label ?? reading.item} ${reading.value}${readingItem(reading.item)?.unit ?? ""}`)
                .join(" · ")}
            </p>
          ) : null}
          {fixes.length ? (
            <p className="text-meta text-text-secondary">
              Dealt with: {fixes.map((row) => `${row.message.slice(0, 60)}${row.message.length > 60 ? "…" : ""} (${when(row.observed_on, today)})`).join("; ")}
            </p>
          ) : null}
          {visit.notes ? <p className="text-meta text-text-secondary">{visit.notes}</p> : null}
          <div className="flex flex-wrap items-center gap-x-3">
            {visit.document_url ? (
              <a
                href={visit.document_url}
                target="_blank"
                rel="noreferrer"
                className="focus-ring-child inline-flex min-h-11 items-center text-meta font-medium text-text-secondary hover:text-text-primary"
              >
                <span className="focus-ring inline-flex items-center gap-1 rounded-lg">
                  <ExternalLink size={13} strokeWidth={1.8} />
                  Invoice{visit.invoice_no ? ` ${visit.invoice_no}` : ""}
                </span>
              </a>
            ) : visit.invoice_no ? (
              <span className="text-meta text-text-tertiary">Invoice {visit.invoice_no}</span>
            ) : null}
            <SmallAction icon={Pencil} label="Edit" onClick={onEdit} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ServiceView({
  car,
  book,
  today,
  onEdit
}: {
  car: Car;
  book: CarBook;
  today: string;
  onEdit: (visit: CarVisit) => void;
}) {
  const money = spend(car, book);
  const max = Math.max(1, ...money.bySystem.map((row) => row.amount));

  return (
    <Card>
      <StatStrip columns="grid-cols-3">
        <Stat label="Spent" value={formatCurrencyRounded(money.total)} detail={`${money.visits} visits`} />
        <Stat
          label="Repairs"
          value={formatCurrencyRounded(money.repairs)}
          detail={money.total ? `${Math.round((money.repairs / money.total) * 100)}% of it` : undefined}
        />
        <Stat
          label="Per 1,000 mi"
          value={money.perThousand != null ? formatCurrencyRounded(money.perThousand) : "—"}
          detail={money.milesOwned ? `${money.milesOwned.toLocaleString("en-US")} mi driven` : "Needs mileage"}
        />
      </StatStrip>

      {money.bySystem.length ? (
        <Block>
          <BlockTitle title="Where it went" />
          <div className="space-y-1.5 px-3 pb-3">
            {money.bySystem.map((row) => (
              <div key={row.system} className="grid grid-cols-[132px_1fr_auto] items-center gap-2.5">
                <span className="truncate text-list text-text-primary">{row.system}</span>
                <span className="h-2 overflow-hidden rounded-full bg-subtle">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${(row.amount / max) * 100}%` }} />
                </span>
                <span className="w-[72px] text-right text-list font-medium text-text-primary">
                  {formatCurrencyRounded(row.amount)}
                </span>
              </div>
            ))}
          </div>
        </Block>
      ) : null}

      {money.byYear.length > 1 ? (
        <Block>
          <BlockTitle title="By year" />
          <div className="divide-y divide-border border-t border-border">
            {money.byYear.map((row) => (
              <div key={row.year} className="flex items-center justify-between px-3 py-2">
                <span className="text-list text-text-primary">{row.year}</span>
                <span className="text-meta text-text-tertiary">{row.count} paid</span>
                <span className="w-[80px] text-right text-list font-medium text-text-primary">
                  {formatCurrencyRounded(row.amount)}
                </span>
              </div>
            ))}
          </div>
        </Block>
      ) : null}

      <Block>
        <BlockTitle title="Visits" />
        {book.visits.length ? (
          <div className="divide-y divide-border border-t border-border">
            {book.visits.map((visit) => (
              <VisitRow key={visit.id} visit={visit} book={book} today={today} onEdit={() => onEdit(visit)} />
            ))}
          </div>
        ) : (
          <Empty>No visits yet. Each shop visit or invoice is one visit.</Empty>
        )}
      </Block>
    </Card>
  );
}

/* ─────────────────────────── Maintenance ─────────────────────────── */

function intervalText(row: MaintenanceRow) {
  const parts: string[] = [];
  if (row.interval?.miles) parts.push(`${row.interval.miles.toLocaleString("en-US")} mi`);
  if (row.interval?.months) parts.push(`${row.interval.months} mo`);
  return parts.length ? `every ${parts.join(" / ")}` : "";
}

export function MaintenanceView({
  car,
  book,
  today,
  onEditCar
}: {
  car: Car;
  book: CarBook;
  today: string;
  onEditCar: () => void;
}) {
  const rows = maintenance(car, book, today);
  const scheduled = urgent(rows);
  const unscheduled = rows.filter((row) => !row.interval && row.last).sort((a, b) => b.last!.date.localeCompare(a.last!.date));
  const trends = readingTrends(book);

  return (
    <Card>
      <Block>
        <BlockTitle title="Schedule" action={<SmallAction icon={Pencil} label="Intervals" onClick={onEditCar} />} />
        {scheduled.length ? (
          <div className="divide-y divide-border border-t border-border">
            {scheduled.map((row) => (
              <div key={row.key} className="flex items-start gap-2.5 px-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-list text-text-primary">{row.label}</span>
                  <span className="mt-0.5 block text-meta text-text-tertiary">
                    {row.last
                      ? `Last ${when(row.last.date, today)}${row.last.mileage != null ? ` · ${formatMiles(row.last.mileage)}` : ""}`
                      : "Never recorded"}{" "}
                    · {intervalText(row)}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 pt-px text-right text-list font-medium",
                    row.state === "overdue" ? "text-danger" : row.state === "soon" ? "text-warning" : "text-text-secondary"
                  )}
                >
                  {dueText(row, today)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Empty>No intervals set.</Empty>
        )}
      </Block>

      {trends.length ? (
        <Block>
          <BlockTitle title="Measured" />
          <div className="divide-y divide-border border-t border-border">
            {trends.map((trend) => {
              const last = trend.points[trend.points.length - 1];
              return (
                <div key={trend.key} className="flex items-start gap-2.5 px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-list text-text-primary">{trend.label}</span>
                    <span className="mt-0.5 block text-meta text-text-tertiary">
                      {trend.points.map((point) => `${point.value}${trend.unit} ${when(point.read_on, today)}`).join(" → ")}
                    </span>
                  </span>
                  <span className="shrink-0 pt-px text-figure font-semibold leading-none text-text-primary">
                    {last.value}
                    <span className="text-list font-medium text-text-tertiary">{trend.unit}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </Block>
      ) : null}

      {unscheduled.length ? (
        <Block>
          <BlockTitle title="Last done" />
          <div className="divide-y divide-border border-t border-border">
            {unscheduled.map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-2.5 px-3 py-2">
                <span className="text-list text-text-primary">{row.label}</span>
                <span className="text-meta text-text-secondary">
                  {when(row.last!.date, today)}
                  {row.last!.mileage != null ? ` · ${formatMiles(row.last!.mileage)}` : ""}
                </span>
              </div>
            ))}
          </div>
        </Block>
      ) : null}
    </Card>
  );
}

/* ─────────────────────────── The car and its papers ─────────────────────────── */

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[112px_1fr] gap-2.5 px-3 py-2">
      <span className="text-meta font-medium uppercase tracking-[0.04em] text-text-tertiary">{label}</span>
      <span className="min-w-0 break-words text-list text-text-primary">{children}</span>
    </div>
  );
}

export function CarDetailsView({
  car,
  book,
  today,
  onEditCar,
  onOpenDocument,
  onAddDocument
}: {
  car: Car;
  book: CarBook;
  today: string;
  onEditCar: () => void;
  onOpenDocument: (doc: CarDocument) => void;
  onAddDocument: () => void;
}) {
  const bought = [
    car.purchased_on ? formatDateWithYear(car.purchased_on) : null,
    car.purchased_from,
    car.purchase_mileage != null ? formatMiles(car.purchase_mileage) : null,
    car.purchase_price != null ? formatCurrencyRounded(car.purchase_price) : null
  ].filter(Boolean);

  return (
    <Card>
      <Block>
        <BlockTitle title={carTitle(car)} action={<SmallAction icon={Pencil} label="Edit" onClick={onEditCar} />} />
        <div className="divide-y divide-border border-t border-border">
          {car.trim ? <Fact label="Trim">{car.trim}</Fact> : null}
          {car.vin ? (
            <Fact label="VIN">
              <span className="font-mono tracking-[0.02em]">{car.vin}</span>
            </Fact>
          ) : null}
          {car.plate ? <Fact label="Plate">{car.plate}</Fact> : null}
          {car.color ? <Fact label="Color">{car.color}</Fact> : null}
          {bought.length ? <Fact label="Bought">{bought.join(" · ")}</Fact> : null}
          {car.sold_on ? (
            <Fact label="Sold">
              {formatDateWithYear(car.sold_on)}
              {car.sold_price != null ? ` · ${formatCurrencyRounded(car.sold_price)}` : ""}
            </Fact>
          ) : null}
          <Fact label="In Mileage">{car.in_business ? "Its service counts as car cost" : "No"}</Fact>
          {car.notes ? <Fact label="Notes">{car.notes}</Fact> : null}
          {car.folder_url ? (
            <Fact label="Files">
              <a href={car.folder_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-text-secondary underline-offset-2 hover:underline">
                Drive folder <ExternalLink size={12} strokeWidth={1.8} />
              </a>
            </Fact>
          ) : null}
        </div>
      </Block>

      <Block>
        <BlockTitle title="Documents" action={<SmallAction icon={Plus} label="Add" onClick={onAddDocument} />} />
        {book.documents.length ? (
          <div className="divide-y divide-border border-t border-border">
            {book.documents.map((doc) => {
              const days = doc.expires_on ? daysUntil(doc.expires_on, today) : null;
              return (
                <div key={doc.id} className="flex items-start">
                  <button
                    type="button"
                    onClick={() => onOpenDocument(doc)}
                    className="focus-ring min-h-11 min-w-0 flex-1 px-3 py-2.5 text-left transition-colors duration-200 ease-out hover:bg-subtle/50"
                  >
                    <span className="block text-caption font-medium uppercase tracking-[0.05em] text-text-tertiary">{doc.kind}</span>
                    <span className="block text-list text-text-primary">{doc.title}</span>
                    <span className="mt-0.5 block text-meta text-text-tertiary">
                      {doc.doc_on ? when(doc.doc_on, today) : null}
                      {doc.doc_on && doc.expires_on ? " · " : null}
                      {doc.expires_on ? (
                        <span className={cn(days != null && days <= 60 && days >= -30 ? "text-warning" : "")}>
                          {days != null && days < 0 ? "expired" : "expires"} {when(doc.expires_on, today)}
                        </span>
                      ) : null}
                    </span>
                  </button>
                  {doc.url ? (
                    <a
                      href={doc.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open document"
                      className="focus-ring-child mr-1.5 mt-1 grid h-11 w-11 shrink-0 place-items-center text-text-tertiary hover:text-text-primary"
                    >
                      <span className="focus-ring grid h-7 w-7 place-items-center rounded-lg">
                        <ExternalLink size={15} strokeWidth={1.8} />
                      </span>
                    </a>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <Empty>Title, registration, insurance cards, reports.</Empty>
        )}
      </Block>
    </Card>
  );
}
