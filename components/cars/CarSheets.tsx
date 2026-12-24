"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { ActionButton } from "@/components/finances/manage/controls";
import { DateField } from "@/components/ui/DateField";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { cn } from "@/lib/cn";
import { deleteRow, intOrNull, moneyOrNull, saveRow, saveVisitReadings, textOrNull } from "@/lib/cars";
import { formatShortDate, todayInputValue } from "@/lib/formatters";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useScrollLock } from "@/lib/useScrollLock";
import {
  CAR_SYSTEMS,
  DOCUMENT_KINDS,
  OBSERVATION_KINDS,
  OBSERVATION_KIND_LABELS,
  OBSERVATION_STATUSES,
  READING_ITEMS,
  SERVICE_ITEMS,
  VISIT_KINDS
} from "@/types/cars";
import type { Car, CarDocument, CarObservation, CarReading, CarVisit, ServiceInterval } from "@/types/cars";

type Done = (message: string) => void;

/**
 * The car section's form sheet. Its actions sit in the header, above every
 * field: on a phone the keyboard covers whatever is under the field being typed.
 * Delete lives there too — opening the form is already the first step, so it
 * needs no second dialog.
 */
function FormSheet({
  title,
  saving,
  onSave,
  onDelete,
  onClose,
  children
}: {
  title: string;
  saving: boolean;
  onSave: () => void;
  onDelete?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  useScrollLock();
  useEscapeKey(onClose, !saving);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-[#1A1916]/25 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={saving ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="sheet-panel flex max-h-[88dvh] w-full flex-col rounded-t-[28px] border border-border bg-page shadow-[0_-8px_40px_rgba(48,38,24,0.18)] sm:max-w-[520px] sm:rounded-[24px]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-1.5 border-b border-border px-3 py-2.5">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="focus-ring grid h-11 w-11 shrink-0 place-items-center rounded-xl text-text-tertiary transition-colors duration-200 ease-out hover:bg-subtle hover:text-text-primary"
          >
            <X size={18} strokeWidth={1.7} />
          </button>
          <h2 className="min-w-0 flex-1 truncate text-label font-semibold text-text-primary">{title}</h2>
          {onDelete ? (
            <ActionButton tone="danger" disabled={saving} onClick={onDelete}>
              Delete
            </ActionButton>
          ) : null}
          <ActionButton tone="primary" disabled={saving} onClick={onSave}>
            {saving ? "Saving…" : "Save"}
          </ActionButton>
        </div>
        <div className="space-y-3 overflow-y-auto px-4 pb-[calc(20px+env(safe-area-inset-bottom))] pt-3">{children}</div>
      </div>
    </div>
  );
}

function Row({ children, cols = "grid-cols-2" }: { children: ReactNode; cols?: string }) {
  return <div className={cn("grid gap-2.5", cols)}>{children}</div>;
}

/** A choice shown as its options, never a blind toggle. */
function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
  labels
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  labels?: Partial<Record<T, string>>;
}) {
  return (
    <div>
      <span className="mb-2 block text-meta font-medium uppercase tracking-[0.04em] text-text-tertiary">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((option) => {
          const active = option === value;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(option)}
              className={cn(
                "focus-ring min-h-11 rounded-xl border px-3 text-list font-medium transition-colors duration-200 ease-out",
                active
                  ? "border-accent/60 bg-accent-soft text-text-primary"
                  : "border-border bg-surface text-text-secondary hover:bg-subtle"
              )}
            >
              {labels?.[option] ?? option}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SystemSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Select label="System" value={value} onChange={(event) => onChange(event.target.value)}>
      {CAR_SYSTEMS.map((system) => (
        <option key={system} value={system}>
          {system}
        </option>
      ))}
    </Select>
  );
}

function useSaver(onDone: Done, onError: (message: string) => void) {
  const [saving, setSaving] = useState(false);
  async function run(task: () => Promise<string | null>, message: string) {
    setSaving(true);
    const error = await task();
    setSaving(false);
    if (error) onError(error);
    else onDone(message);
  }
  return { saving, run };
}

const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/* ─────────────────────────── What we noticed ─────────────────────────── */

export function ObservationSheet({
  car,
  observation,
  visits,
  userId,
  onClose,
  onDone,
  onError
}: {
  car: Car;
  observation: CarObservation | null;
  visits: CarVisit[];
  userId: string;
  onClose: () => void;
  onDone: Done;
  onError: (message: string) => void;
}) {
  const o = observation;
  const [date, setDate] = useState(o?.observed_on ?? todayInputValue());
  const [time, setTime] = useState(o?.observed_time ?? "");
  const [mileage, setMileage] = useState(o?.mileage?.toString() ?? "");
  const [kind, setKind] = useState(o?.kind ?? "Warning");
  const [system, setSystem] = useState(o?.system ?? "Other");
  const [message, setMessage] = useState(o?.message ?? "");
  const [codes, setCodes] = useState((o?.codes ?? []).join(", "));
  const [context, setContext] = useState(o?.context ?? "");
  const [temp, setTemp] = useState(o?.temp_f?.toString() ?? "");
  const [photo, setPhoto] = useState(o?.photo_url ?? "");
  const [status, setStatus] = useState(o?.status ?? "Open");
  const [visitId, setVisitId] = useState(o?.visit_id ?? "");
  const [resolution, setResolution] = useState(o?.resolution ?? "");
  const [notes, setNotes] = useState(o?.notes ?? "");
  const { saving, run } = useSaver(onDone, onError);

  function save() {
    if (!message.trim()) return onError("Write what the car showed or did.");
    run(async () => {
      const { error } = await saveRow(
        "car_observations",
        o?.id ?? null,
        {
          car_id: car.id,
          observed_on: date,
          observed_time: textOrNull(time),
          mileage: intOrNull(mileage),
          kind,
          system,
          message: message.trim(),
          codes: codes
            .split(/[,\s]+/)
            .map((code) => code.trim().toUpperCase())
            .filter(Boolean),
          context: textOrNull(context),
          temp_f: intOrNull(temp),
          photo_url: textOrNull(photo),
          status,
          visit_id: visitId || null,
          resolution: textOrNull(resolution),
          notes: textOrNull(notes)
        },
        userId
      );
      return error;
    }, o ? "Saved" : "Noted");
  }

  return (
    <FormSheet
      title={o ? "What we noticed" : "Note something"}
      saving={saving}
      onSave={save}
      onClose={onClose}
      onDelete={o ? () => run(() => deleteRow("car_observations", o.id), "Deleted") : undefined}
    >
      <Chips label="Kind" options={OBSERVATION_KINDS} value={kind} onChange={setKind} labels={OBSERVATION_KIND_LABELS} />
      <Textarea
        label={kind === "Warning" ? "Exactly what the dash says" : kind === "Scan" ? "What the scan says" : "What it does"}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        placeholder={kind === "Warning" ? "Brake booster: limited functionality…" : undefined}
      />
      <Row cols="grid-cols-[1.4fr_1fr]">
        <DateField label="Date" value={date} onChange={setDate} />
        <Input label="Time" value={time} onChange={(event) => setTime(event.target.value)} placeholder="5:32 PM" />
      </Row>
      <Row>
        <Input label="Mileage" inputMode="numeric" value={mileage} onChange={(event) => setMileage(event.target.value)} placeholder="76,905" />
        <Input label="Outside °F" inputMode="numeric" value={temp} onChange={(event) => setTemp(event.target.value)} />
      </Row>
      <SystemSelect value={system} onChange={setSystem} />
      {kind === "Scan" ? (
        <Input label="Codes" value={codes} onChange={(event) => setCodes(event.target.value)} placeholder="P0116, C100C01" />
      ) : null}
      <Input label="When it happened" value={context} onChange={(event) => setContext(event.target.value)} placeholder="Right after start, in P" />
      <Input label="Photo link" value={photo} onChange={(event) => setPhoto(event.target.value)} placeholder="https://drive.google.com/…" />
      <Chips label="Status" options={OBSERVATION_STATUSES} value={status} onChange={setStatus} />
      {status !== "Open" || o?.visit_id ? (
        <>
          <Select label="Dealt with at" value={visitId} onChange={(event) => setVisitId(event.target.value)}>
            <option value="">—</option>
            {visits.map((visit) => (
              <option key={visit.id} value={visit.id}>
                {formatShortDate(visit.visit_on)} {visit.visit_on.slice(0, 4)} · {visit.title}
              </option>
            ))}
          </Select>
          <Input label="What fixed it" value={resolution} onChange={(event) => setResolution(event.target.value)} />
        </>
      ) : null}
      <Textarea label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} className="min-h-20" />
    </FormSheet>
  );
}

/* ─────────────────────────── What a shop did ─────────────────────────── */

export function VisitSheet({
  car,
  visit,
  readings,
  userId,
  onClose,
  onDone,
  onError
}: {
  car: Car;
  visit: CarVisit | null;
  readings: CarReading[];
  userId: string;
  onClose: () => void;
  onDone: Done;
  onError: (message: string) => void;
}) {
  const v = visit;
  const [date, setDate] = useState(v?.visit_on ?? todayInputValue());
  const [mileage, setMileage] = useState(v?.mileage?.toString() ?? "");
  const [shop, setShop] = useState(v?.shop ?? "");
  const [kind, setKind] = useState(v?.kind ?? "Maintenance");
  const [system, setSystem] = useState(v?.system ?? "Routine maintenance");
  const [title, setTitle] = useState(v?.title ?? "");
  const [work, setWork] = useState((v?.work ?? []).join("\n"));
  const [services, setServices] = useState<string[]>(v?.services ?? []);
  const [cost, setCost] = useState(v?.cost != null ? String(v.cost) : "");
  const [invoice, setInvoice] = useState(v?.invoice_no ?? "");
  const [doc, setDoc] = useState(v?.document_url ?? "");
  const [notes, setNotes] = useState(v?.notes ?? "");
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      READING_ITEMS.map(({ key }) => {
        const found = readings.find((reading) => reading.item === key);
        return [key, found ? String(found.value) : ""];
      })
    )
  );
  const { saving, run } = useSaver(onDone, onError);

  function toggle(key: string) {
    setServices((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  }

  function save() {
    if (!title.trim()) return onError("Give the visit a short title.");
    run(async () => {
      const { id, error } = await saveRow(
        "car_visits",
        v?.id ?? null,
        {
          car_id: car.id,
          visit_on: date,
          mileage: intOrNull(mileage),
          shop: textOrNull(shop),
          kind,
          system,
          title: title.trim(),
          work: lines(work),
          services,
          cost: moneyOrNull(cost),
          invoice_no: textOrNull(invoice),
          document_url: textOrNull(doc),
          notes: textOrNull(notes)
        },
        userId
      );
      if (error || !id) return error ?? "Not saved";
      return saveVisitReadings(
        car.id,
        id,
        date,
        intOrNull(mileage),
        Object.fromEntries(Object.entries(values).map(([key, value]) => [key, moneyOrNull(value)])),
        userId
      );
    }, v ? "Saved" : "Visit added");
  }

  return (
    <FormSheet
      title={v ? "Service visit" : "Add a service visit"}
      saving={saving}
      onSave={save}
      onClose={onClose}
      onDelete={v ? () => run(() => deleteRow("car_visits", v.id), "Deleted") : undefined}
    >
      <Input label="Title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Oil service, brake pads…" />
      <Row cols="grid-cols-[1.4fr_1fr]">
        <DateField label="Date" value={date} onChange={setDate} />
        <Input label="Mileage" inputMode="numeric" value={mileage} onChange={(event) => setMileage(event.target.value)} />
      </Row>
      <Row cols="grid-cols-[1.4fr_1fr]">
        <Input label="Shop" value={shop} onChange={(event) => setShop(event.target.value)} placeholder="Hillside Imports" />
        <Input label="Paid, $" inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} />
      </Row>
      <Chips label="Kind" options={VISIT_KINDS} value={kind} onChange={setKind} />
      <SystemSelect value={system} onChange={setSystem} />
      <Textarea
        label="Work done, one per line"
        value={work}
        onChange={(event) => setWork(event.target.value)}
        className="min-h-28"
      />
      <div>
        <span className="mb-2 block text-meta font-medium uppercase tracking-[0.04em] text-text-tertiary">
          Maintenance it covered
        </span>
        <div className="flex flex-wrap gap-1.5">
          {SERVICE_ITEMS.map(({ key, label }) => {
            const active = services.includes(key);
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => toggle(key)}
                className={cn(
                  "focus-ring min-h-11 rounded-xl border px-3 text-list font-medium transition-colors duration-200 ease-out",
                  active
                    ? "border-accent/60 bg-accent-soft text-text-primary"
                    : "border-border bg-surface text-text-secondary hover:bg-subtle"
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <span className="mb-2 block text-meta font-medium uppercase tracking-[0.04em] text-text-tertiary">
          Measured at this visit
        </span>
        <Row>
          {READING_ITEMS.map(({ key, label, unit }) => (
            <Input
              key={key}
              label={`${label}, ${unit}`}
              inputMode="decimal"
              value={values[key]}
              onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
            />
          ))}
        </Row>
      </div>
      <Row>
        <Input label="Invoice #" value={invoice} onChange={(event) => setInvoice(event.target.value)} />
        <Input label="Invoice link" value={doc} onChange={(event) => setDoc(event.target.value)} placeholder="https://…" />
      </Row>
      <Textarea label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} className="min-h-20" />
    </FormSheet>
  );
}

/* ─────────────────────────── Papers ─────────────────────────── */

export function DocumentSheet({
  car,
  document,
  userId,
  onClose,
  onDone,
  onError
}: {
  car: Car;
  document: CarDocument | null;
  userId: string;
  onClose: () => void;
  onDone: Done;
  onError: (message: string) => void;
}) {
  const d = document;
  const [kind, setKind] = useState(d?.kind ?? "Registration");
  const [title, setTitle] = useState(d?.title ?? "");
  const [date, setDate] = useState(d?.doc_on ?? "");
  const [expires, setExpires] = useState(d?.expires_on ?? "");
  const [url, setUrl] = useState(d?.url ?? "");
  const [notes, setNotes] = useState(d?.notes ?? "");
  const { saving, run } = useSaver(onDone, onError);

  function save() {
    if (!title.trim()) return onError("Name the document.");
    run(async () => {
      const { error } = await saveRow(
        "car_documents",
        d?.id ?? null,
        {
          car_id: car.id,
          kind,
          title: title.trim(),
          doc_on: date || null,
          expires_on: expires || null,
          url: textOrNull(url),
          notes: textOrNull(notes)
        },
        userId
      );
      return error;
    }, "Saved");
  }

  return (
    <FormSheet
      title={d ? "Document" : "Add a document"}
      saving={saving}
      onSave={save}
      onClose={onClose}
      onDelete={d ? () => run(() => deleteRow("car_documents", d.id), "Deleted") : undefined}
    >
      <Chips label="Kind" options={DOCUMENT_KINDS} value={kind} onChange={setKind} />
      <Input label="Title" value={title} onChange={(event) => setTitle(event.target.value)} />
      <Row>
        <DateField label="Dated" value={date} onChange={setDate} />
        <DateField label="Expires" value={expires} onChange={setExpires} dimFutureDates={false} />
      </Row>
      <Input label="Link" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://drive.google.com/…" />
      <Textarea label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} className="min-h-20" />
    </FormSheet>
  );
}

/* ─────────────────────────── The car itself ─────────────────────────── */

export function CarSheet({
  car,
  userId,
  onClose,
  onDone,
  onError
}: {
  car: Car | null;
  userId: string;
  onClose: () => void;
  onDone: Done;
  onError: (message: string) => void;
}) {
  const c = car;
  const [name, setName] = useState(c?.name ?? "");
  const [year, setYear] = useState(c?.year?.toString() ?? "");
  const [make, setMake] = useState(c?.make ?? "");
  const [model, setModel] = useState(c?.model ?? "");
  const [trim, setTrim] = useState(c?.trim ?? "");
  const [vin, setVin] = useState(c?.vin ?? "");
  const [plate, setPlate] = useState(c?.plate ?? "");
  const [color, setColor] = useState(c?.color ?? "");
  const [boughtOn, setBoughtOn] = useState(c?.purchased_on ?? "");
  const [boughtFrom, setBoughtFrom] = useState(c?.purchased_from ?? "");
  const [boughtMiles, setBoughtMiles] = useState(c?.purchase_mileage?.toString() ?? "");
  const [price, setPrice] = useState(c?.purchase_price != null ? String(c.purchase_price) : "");
  const [soldOn, setSoldOn] = useState(c?.sold_on ?? "");
  const [soldPrice, setSoldPrice] = useState(c?.sold_price != null ? String(c.sold_price) : "");
  const [business, setBusiness] = useState(c?.in_business ? "Yes" : "No");
  const [folder, setFolder] = useState(c?.folder_url ?? "");
  const [notes, setNotes] = useState(c?.notes ?? "");
  const [intervals, setIntervals] = useState<Record<string, { miles: string; months: string }>>(() =>
    Object.fromEntries(
      SERVICE_ITEMS.map(({ key }) => {
        const interval = c?.service_intervals?.[key];
        return [key, { miles: interval?.miles?.toString() ?? "", months: interval?.months?.toString() ?? "" }];
      })
    )
  );
  const { saving, run } = useSaver(onDone, onError);

  function save() {
    if (!name.trim()) return onError("Give the car a name.");
    const service_intervals: Record<string, ServiceInterval> = {};
    Object.entries(intervals).forEach(([key, value]) => {
      const miles = intOrNull(value.miles);
      const months = intOrNull(value.months);
      if (miles || months) service_intervals[key] = { ...(miles ? { miles } : {}), ...(months ? { months } : {}) };
    });
    run(async () => {
      const { error } = await saveRow(
        "cars",
        c?.id ?? null,
        {
          name: name.trim(),
          year: intOrNull(year),
          make: textOrNull(make),
          model: textOrNull(model),
          trim: textOrNull(trim),
          vin: textOrNull(vin)?.toUpperCase() ?? null,
          plate: textOrNull(plate),
          color: textOrNull(color),
          purchased_on: boughtOn || null,
          purchased_from: textOrNull(boughtFrom),
          purchase_mileage: intOrNull(boughtMiles),
          purchase_price: moneyOrNull(price),
          sold_on: soldOn || null,
          sold_price: moneyOrNull(soldPrice),
          in_business: business === "Yes",
          service_intervals,
          folder_url: textOrNull(folder),
          notes: textOrNull(notes)
        },
        userId
      );
      return error;
    }, c ? "Saved" : "Car added");
  }

  return (
    <FormSheet title={c ? "Car details" : "Add a car"} saving={saving} onSave={save} onClose={onClose}>
      <Input label="Short name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Audi Q5" />
      <Row cols="grid-cols-[1fr_1.4fr]">
        <Input label="Year" inputMode="numeric" value={year} onChange={(event) => setYear(event.target.value)} />
        <Input label="Make" value={make} onChange={(event) => setMake(event.target.value)} />
      </Row>
      <Row>
        <Input label="Model" value={model} onChange={(event) => setModel(event.target.value)} />
        <Input label="Trim" value={trim} onChange={(event) => setTrim(event.target.value)} />
      </Row>
      <Input label="VIN" value={vin} onChange={(event) => setVin(event.target.value)} />
      <Row>
        <Input label="Plate" value={plate} onChange={(event) => setPlate(event.target.value)} />
        <Input label="Color" value={color} onChange={(event) => setColor(event.target.value)} />
      </Row>
      <Row>
        <DateField label="Bought" value={boughtOn} onChange={setBoughtOn} />
        <Input label="Mileage then" inputMode="numeric" value={boughtMiles} onChange={(event) => setBoughtMiles(event.target.value)} />
      </Row>
      <Row>
        <Input label="Bought from" value={boughtFrom} onChange={(event) => setBoughtFrom(event.target.value)} />
        <Input label="Paid, $" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
      </Row>
      <Row>
        <DateField label="Sold" value={soldOn} onChange={setSoldOn} />
        <Input label="Sold for, $" inputMode="decimal" value={soldPrice} onChange={(event) => setSoldPrice(event.target.value)} />
      </Row>
      <Chips label="Its service counts in Mileage" options={["Yes", "No"] as const} value={business as "Yes" | "No"} onChange={setBusiness} />
      <div>
        <span className="mb-1 block text-meta font-medium uppercase tracking-[0.04em] text-text-tertiary">
          Service intervals
        </span>
        <p className="mb-2 text-meta text-text-tertiary">Blank = not scheduled. Whichever comes first.</p>
        <div className="divide-y divide-border rounded-xl border border-border bg-surface">
          {SERVICE_ITEMS.map(({ key, label }) => (
            <div key={key} className="grid grid-cols-[1fr_88px_72px] items-center gap-2 px-3 py-1.5">
              <span className="text-list text-text-primary">{label}</span>
              <input
                aria-label={`${label}: miles`}
                inputMode="numeric"
                placeholder="miles"
                value={intervals[key].miles}
                onChange={(event) =>
                  setIntervals((current) => ({ ...current, [key]: { ...current[key], miles: event.target.value } }))
                }
                className="focus-ring h-10 w-full rounded-lg border border-border bg-subtle px-2 text-label text-text-primary placeholder:text-text-tertiary"
              />
              <input
                aria-label={`${label}: months`}
                inputMode="numeric"
                placeholder="mo"
                value={intervals[key].months}
                onChange={(event) =>
                  setIntervals((current) => ({ ...current, [key]: { ...current[key], months: event.target.value } }))
                }
                className="focus-ring h-10 w-full rounded-lg border border-border bg-subtle px-2 text-label text-text-primary placeholder:text-text-tertiary"
              />
            </div>
          ))}
        </div>
      </div>
      <Input label="Drive folder" value={folder} onChange={(event) => setFolder(event.target.value)} />
      <Textarea label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} className="min-h-20" />
    </FormSheet>
  );
}
