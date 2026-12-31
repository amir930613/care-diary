import Dexie, { type EntityTable, type Transaction } from 'dexie';
import { seedProducts } from './catalog';
import { setOwn } from './own';
import { prefs } from './prefs';
import type {
  BackupMeta, HealthCard, Instruction, InstructionVersion, JournalEntry, Photo, PrepRun, Prn, Product, Review, Settings, SourceRecord, TaskLog, Timer, TrackRecord,
} from './types';

export const DEFAULT_SETTINGS: Settings = {
  id: 'main',
  periodTimes: { morning: '09:00', afternoon: '13:00', evening: '20:00' },
  onboarded: false,
  remindersEnabled: true,
  soundEnabled: false,
  showNamesInNotifications: false,
  snoozeMinutes: 10,
  stockReminders: true,
  repeat: { times: 1, every: 10 },
  quiet: { on: false, from: '22:00', to: '07:00', intakes: false },
};

export class CareDB extends Dexie {
  products!: EntityTable<Product, 'id'>;
  photos!: EntityTable<Photo, 'id'>;
  sources!: EntityTable<SourceRecord, 'id'>;
  instructions!: EntityTable<Instruction, 'id'>;
  versions!: EntityTable<InstructionVersion, 'id'>;
  logs!: EntityTable<TaskLog, 'id'>;
  journal!: EntityTable<JournalEntry, 'id'>;
  prepRuns!: EntityTable<PrepRun, 'id'>;
  timers!: EntityTable<Timer, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  backups!: EntityTable<BackupMeta, 'id'>;

  records!: EntityTable<TrackRecord, 'id'>;
  prn!: EntityTable<Prn, 'id'>;
  reviews!: EntityTable<Review, 'id'>;
  cards!: EntityTable<HealthCard, 'id'>;

  constructor(name = 'care-diary') {
    super(name);
    /*
     * Migrations: never edit a released version. Append `this.version(n + 1).stores({...changed}).upgrade(tx => …)`.
     * Dexie runs every missing step in order. Backup files have their own version, see backup.ts.
     */
    this.version(1).stores({
      products: 'id, order',
      photos: 'id, [owner+ownerId], ownerId',
      sources: 'id, order',
      instructions: 'id, order, status',
      versions: 'id, instructionId, at',
      logs: 'id, date, instructionId',
      journal: 'id, date',
      prepRuns: 'id, instructionId, at',
      timers: 'id, endsAt',
      settings: 'id',
      backups: 'id, at',
    });
    // 3.0: trackers, intakes when needed, reviews. Earlier tables are untouched, so nothing has to be converted.
    this.version(2).stores({ records: 'id, date, [kind+at]', prn: 'id', reviews: 'id' });
    // 3.1: health card. Nothing earlier changes.
    this.version(3).stores({ cards: 'id, kind, date' });
    this.on('populate', (tx: Transaction) => {
      void tx.table('products').bulkAdd(seedProducts());
      void tx.table('settings').add(DEFAULT_SETTINGS);
    });
  }
}

/** The first profile keeps the original database, so earlier records need no migration. */
export const dbName = (profile: string): string => (profile === 'main' ? 'care-diary' : `care-diary-p-${profile}`);
export const activeProfile = prefs.get<string>('profile', 'main');
export const db = new CareDB(dbName(activeProfile));

export async function getSettings(d: CareDB = db): Promise<Settings> {
  const s = await d.settings.get('main');
  if (d === db) setOwn(s?.own);
  return { ...DEFAULT_SETTINGS, ...s, periodTimes: { ...DEFAULT_SETTINGS.periodTimes, ...s?.periodTimes } };
}
export async function patchSettings(patch: Partial<Settings>, d: CareDB = db): Promise<void> {
  await d.transaction('rw', d.settings, async () => {
    await d.settings.put({ ...(await getSettings(d)), ...patch, id: 'main' });
  });
}
