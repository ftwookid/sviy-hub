/**
 * The family's cars. Four kinds of record, kept apart on purpose:
 * what we noticed (observations), what a shop did (visits), what was measured
 * (readings) and the papers (documents). See supabase/cars-schema.sql.
 */

export const VISIT_KINDS = ["Maintenance", "Repair", "Diagnosis", "Inspection", "Accessory"] as const;
export type VisitKind = (typeof VISIT_KINDS)[number];

export const OBSERVATION_KINDS = ["Warning", "Symptom", "Scan"] as const;
export type ObservationKind = (typeof OBSERVATION_KINDS)[number];

export const OBSERVATION_KIND_LABELS: Record<ObservationKind, string> = {
  Warning: "Dash warning",
  Symptom: "Noticed while driving",
  Scan: "Scanned codes"
};

export const OBSERVATION_STATUSES = ["Open", "Watching", "Resolved"] as const;
export type ObservationStatus = (typeof OBSERVATION_STATUSES)[number];

export const DOCUMENT_KINDS = ["Ownership", "Registration", "Insurance", "Report", "Other"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const CAR_SYSTEMS = [
  "Routine maintenance",
  "Engine",
  "Cooling",
  "Brakes",
  "Transmission",
  "Drivetrain",
  "Suspension & steering",
  "Tires & wheels",
  "Electrical",
  "Hybrid system",
  "Climate",
  "Body & interior",
  "Other"
] as const;
export type CarSystem = (typeof CAR_SYSTEMS)[number];

/** Maintenance items a visit can cover. The schedule is built from these. */
export const SERVICE_ITEMS = [
  { key: "oil", label: "Oil & filter" },
  { key: "brake_fluid", label: "Brake fluid" },
  { key: "transmission_fluid", label: "Transmission fluid" },
  { key: "diff_fluid", label: "Differential / AWD fluid" },
  { key: "coolant", label: "Coolant" },
  { key: "spark_plugs", label: "Spark plugs" },
  { key: "air_filter", label: "Engine air filter" },
  { key: "cabin_filter", label: "Cabin filter" },
  { key: "brake_pads", label: "Brake pads" },
  { key: "tire_rotation", label: "Tire rotation" },
  { key: "tires", label: "Tires" },
  { key: "battery", label: "12V battery" },
  { key: "wipers", label: "Wipers" }
] as const;
export type ServiceKey = (typeof SERVICE_ITEMS)[number]["key"];

/** Things measured at a visit whose trend matters. */
export const READING_ITEMS = [
  { key: "pads_front", label: "Brake pads, front", unit: "%" },
  { key: "pads_rear", label: "Brake pads, rear", unit: "%" },
  { key: "tread_front", label: "Tread, front", unit: "/32″" },
  { key: "tread_rear", label: "Tread, rear", unit: "/32″" }
] as const;
export type ReadingKey = (typeof READING_ITEMS)[number]["key"];

export type ServiceInterval = { miles?: number | null; months?: number | null };

export type Car = {
  id: string;
  user_id: string | null;
  name: string;
  year: number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
  vin: string | null;
  plate: string | null;
  color: string | null;
  purchased_on: string | null;
  purchased_from: string | null;
  purchase_mileage: number | null;
  purchase_price: number | null;
  sold_on: string | null;
  sold_price: number | null;
  in_business: boolean;
  service_intervals: Partial<Record<ServiceKey, ServiceInterval>>;
  folder_url: string | null;
  notes: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type CarVisit = {
  id: string;
  user_id: string | null;
  car_id: string;
  visit_on: string;
  mileage: number | null;
  shop: string | null;
  kind: VisitKind;
  system: string;
  title: string;
  work: string[];
  services: string[];
  cost: number | null;
  invoice_no: string | null;
  document_url: string | null;
  notes: string | null;
  created_at: string;
};

export type CarObservation = {
  id: string;
  user_id: string | null;
  car_id: string;
  observed_on: string;
  observed_time: string | null;
  mileage: number | null;
  kind: ObservationKind;
  system: string;
  message: string;
  codes: string[];
  context: string | null;
  temp_f: number | null;
  photo_url: string | null;
  document_url: string | null;
  status: ObservationStatus;
  visit_id: string | null;
  resolution: string | null;
  notes: string | null;
  created_at: string;
};

export type CarReading = {
  id: string;
  user_id: string | null;
  car_id: string;
  visit_id: string | null;
  read_on: string;
  mileage: number | null;
  item: string;
  value: number;
  note: string | null;
};

export type CarDocument = {
  id: string;
  user_id: string | null;
  car_id: string;
  kind: DocumentKind;
  title: string;
  doc_on: string | null;
  expires_on: string | null;
  url: string | null;
  notes: string | null;
  created_at: string;
};

export type CarBook = {
  cars: Car[];
  visits: CarVisit[];
  observations: CarObservation[];
  readings: CarReading[];
  documents: CarDocument[];
};
