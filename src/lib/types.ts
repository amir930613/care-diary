export type Period = 'morning' | 'afternoon' | 'evening';
export type Section = Period | 'external' | 'unresolved';
export type InstructionStatus = 'needs' | 'confirmed' | 'paused' | 'cancelled';
export type LogStatus = 'done' | 'skipped' | 'pending';

/** yyyy-MM-dd in the device's local time zone. */
export type DateKey = string;
/** HH:mm, 24 h. */
export type TimeKey = string;
export type ISO = string;

export interface Stock {
  quantity?: number;
  unit?: string;
  lowThreshold?: number;
  openedAt?: DateKey;
  expiresAt?: DateKey;
  inShoppingList?: boolean;
  orderedAt?: DateKey;
  /**
   * How many intakes one package lasts. Only the user can know it, so nothing is estimated without the answer.
   * `left` is what remained at `since`; later intakes are subtracted when the stock is shown.
   */
  servings?: { perPack: number; left: number; since: ISO };
}

/** What a shop or a maker writes about a product. These are advertising claims, never an instruction. */
export interface SellerInfo {
  site: string;
  url: string;
  /** Name exactly as on the site. */
  title: string;
  /** variant = the site shows a similar product whose name differs from the package. */
  match: 'same' | 'variant';
  purpose: string;
  ingredients?: string;
  remark?: string;
  checkedAt: DateKey;
}

/** Directions printed in the seller's brochure. Shown for comparison only: they never create a task. */
export type HealthFlag = 'pregnancy' | 'lactation' | 'kidney' | 'thyroid' | 'thinners' | 'meds' | 'bee' | 'chronic';

/** The brochure's directions for adults in a form that can become a schedule. There is no such form for children. */
export interface BrochurePlan {
  dose: string;
  route: string;
  periods: Period[];
  /** Days are counted from the start, the first day is 1. */
  phases?: { days: [number, number]; periods: Period[]; dose?: string }[];
  prep?: { amount: string; water?: string; temperature?: string; steps: string[]; give: string };
  note?: string;
  /** Reasons not to preselect the product when the person has this condition. */
  cautions?: Partial<Record<HealthFlag, string>>;
  /** Oldest age, in years, that these directions are for. */
  maxAge?: number;
}

export interface BrochureInfo {
  title: string;
  match: 'same' | 'variant';
  how: string;
  rows: SourceField[];
  note?: string;
  adultPlan?: BrochurePlan;
  /** Safety remarks that the brochure itself leaves out. */
  warnings?: string[];
}

export interface Product {
  id: string;
  code: string;
  name: string;
  ruName: string;
  order: number;
  identity: 'known' | 'unresolved';
  manufacturer?: string;
  ingredients?: string;
  /** Text that is legible on the packaging, transcribed as is. */
  packagingText?: string;
  notes?: string;
  catalogNote?: string;
  seller?: SellerInfo;
  brochure?: BrochureInfo;
  stock: Stock;
  updatedAt: ISO;
}

export type PhotoKind = 'package' | 'ingredients' | 'instructions' | 'other';
export interface Photo {
  id: string;
  owner: 'product' | 'journal' | 'source' | 'review';
  ownerId: string;
  kind: PhotoKind;
  blob: Blob;
  createdAt: ISO;
  primary?: boolean;
  caption?: string;
}

export interface SourceField { label: string; value: string }

/** Transcription of one handwritten line. Never edited by the app after import. */
export interface SourceRecord {
  id: string;
  order: number;
  title: string;
  section: Section;
  periodLabel?: string;
  /** verbal = told by the diary owner; it is not in the handwriting. */
  origin?: 'verbal';
  productIds: string[];
  transcription?: string;
  transcriptionNote?: string;
  fields: SourceField[];
  clarify: string[];
  regions: string[];
  refersTo?: string;
  unresolved?: boolean;
}

export interface Slot { id: string; period: Period; /** Empty = the general time of this period from settings. */ time?: TimeKey }

export interface Preparation {
  amounts: { productId: string; amount: string }[];
  waterVolume?: string;
  temperature?: string;
  steps: string[];
  administrationAmount: string;
  timerMinutes?: number;
}

export interface Confirmed {
  productIds: string[];
  identity: string;
  dose: string;
  route: string;
  slots: Slot[];
  /** 0 = Sunday … 6 = Saturday. Empty = every day. */
  weekdays: number[];
  startDate: DateKey;
  endDate?: DateKey;
  external: boolean;
  regions: string[];
  preparation?: Preparation;
  ageSuitability: string;
  confirmedAt: DateKey;
  clinician: string;
  comments?: string;
  followUp?: { afterInstructionId: string; minutes: number };
  /** Days with their own dose or times. Outside them there are no tasks. */
  phases?: { from: DateKey; to: DateKey; slots: string[]; dose?: string }[];
  /** Planned breaks inside the course: no tasks on these days. */
  breaks?: { from: DateKey; to: DateKey }[];
  /** Who stands behind the entry. Missing = a clinician, as in every version before profiles. */
  basis?: 'clinician' | 'brochure' | 'own';
}

export interface Instruction {
  id: string;
  title: string;
  order: number;
  sourceIds: string[];
  productIds: string[];
  section: Section;
  status: InstructionStatus;
  confirmed?: Confirmed;
  reminder: { enabled: boolean; times: Record<string, TimeKey> };
  /** Unfinished confirmation form, saved automatically. It has no effect on the schedule. */
  draft?: Confirmed;
  createdAt: ISO;
  updatedAt: ISO;
}

/** Append-only history: what the regimen looked like from `at` onwards. */
export interface InstructionVersion {
  id: string;
  instructionId: string;
  at: ISO;
  status: InstructionStatus;
  confirmed?: Confirmed;
}

export interface TaskSnapshot {
  title: string;
  productIds: string[];
  dose: string;
  route: string;
  period: Period;
  external: boolean;
  regions: string[];
  time: TimeKey;
}

export interface LogEdit { at: ISO; change: string }

export interface TaskLog {
  id: string;
  date: DateKey;
  instructionId: string;
  slotId: string;
  status: LogStatus;
  at?: ISO;
  postponedTo?: TimeKey;
  note?: string;
  reason?: string;
  snapshot: TaskSnapshot;
  edits: LogEdit[];
}

export interface JournalEntry {
  id: string;
  date: DateKey;
  time: TimeKey;
  wellbeing?: number;
  mood?: number;
  sleepHours?: number;
  sleepQuality?: number;
  appetite?: number;
  feeding?: string;
  digestion: string[];
  stool?: string;
  skin: string[];
  temperature?: number;
  activity?: number;
  other?: string;
  question?: string;
  createdAt: ISO;
  updatedAt: ISO;
}

export type TrackerKind = 'feel' | 'sleep' | 'water' | 'temp' | 'weight' | 'height' | 'symptom' | 'feeding' | 'diaper';

/** One observation. The fields after `note` belong to single kinds, see trackers.ts. */
export interface TrackRecord {
  id: string;
  kind: TrackerKind | 'prn';
  /** Day the record is counted on. Sleep belongs to the day of waking up. */
  date: DateKey;
  at: ISO;
  /** Missing while a sleep or a feeding is still going on. */
  end?: ISO;
  open?: boolean;
  /** feel 1–5, temp °C, weight kg, height cm, water and formula ml, symptom 0–10. */
  value?: number;
  tags?: string[];
  note?: string;
  /** Symptom or drink. */
  name?: string;
  quality?: number;
  wakings?: number;
  minutes?: number;
  before?: string;
  place?: string;
  mode?: 'breast' | 'bottle' | 'solid';
  /** Seconds at each breast. */
  left?: number;
  right?: number;
  running?: { side: 'left' | 'right'; since: ISO };
  wet?: boolean;
  stool?: string;
  /** Intake «when needed». */
  prnId?: string;
  /** Kept here, so the stock stays right after the item is removed from the list. */
  productId?: string;
  dose?: string;
  createdAt: ISO;
  updatedAt: ISO;
}

/** Something taken only when needed. The dose is typed in by the user, never suggested. */
export interface Prn {
  id: string;
  title: string;
  productId?: string;
  dose: string;
  /** Who allowed it; required for children, pregnancy and breastfeeding. */
  clinician?: string;
  rule?: string;
  createdAt: ISO;
}

/** Private review of a product. It never leaves the phone by itself. */
export interface Review {
  /** Product id: one review per product. */
  id: string;
  rating?: number;
  ease?: number;
  taste?: number;
  note?: string;
  updatedAt: ISO;
}

export interface PrepRun { id: string; instructionId: string; at: ISO; title: string }
export interface Timer { id: string; label: string; instructionId?: string; startedAt: number; endsAt: number; fired?: boolean }

export interface Settings {
  id: 'main';
  periodTimes: Record<Period, TimeKey>;
  onboarded: boolean;
  remindersEnabled: boolean;
  soundEnabled: boolean;
  showNamesInNotifications: boolean;
  snoozeMinutes: number;
  stockReminders: boolean;
  personName?: string;
  personBirthDate?: DateKey;
  /** The profile form has been filled in. */
  profileReady?: boolean;
  /** Version of the built-in product cards already copied into this profile. */
  catalog?: number;
  /** Trackers chosen for «Сегодня», at most four. Missing = the profile comes from an earlier version. */
  trackers?: TrackerKind[];
  waterVolumes?: number[];
  /** The person's own goal in ml. The diary never suggests one. */
  waterGoal?: number;
  /** Extra reminders after the first one. */
  repeat?: { times: number; every: number };
  quiet?: { on: boolean; from: TimeKey; to: TimeKey; /** Also silence intakes: only with an explicit choice. */ intakes: boolean };
  timeZone?: string;
  person?: { sex?: 'female' | 'male'; weightKg?: number; allergies?: string; conditions?: string; health?: HealthFlag[] };
}

export interface BackupMeta { id: string; at: ISO; kind: 'export' | 'restore'; encrypted: boolean; records: number }
