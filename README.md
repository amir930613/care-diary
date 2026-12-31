# Дневник ухода

A private, offline-first care diary (PWA) in Russian. React, TypeScript (strict), Vite, Tailwind CSS, Dexie/IndexedDB, Motion, Recharts, pdfmake. No server, accounts, analytics or external requests.

The app is a diary with separate profiles for adults and children. It gives no diagnosis and calculates no dose. An adult can accept an editable plan taken from the seller's brochure; it is always labelled as the seller's advice. For children, in pregnancy and while breastfeeding only a doctor's instructions, typed in by the user, can become tasks (`needsDoctor` in `src/lib/person.ts`, enforced in `setInstructionStatus`). Handwriting never creates tasks.

## Run

Node.js 22 or newer.

```bash
npm install
npm run dev               # development server
npm test                  # unit tests
npm run build             # type check, production build in dist/, private-data check
npm run preview           # serves dist/ at http://localhost:4173
npm run test:e2e          # browser tests against dist/ (needs Chrome; set CHROME_PATH if it is not /usr/bin/google-chrome)
npm run icons             # regenerates icons and launch screens
npm run build:standalone  # one HTML file for a quick look, no service worker
```

Design rules: [docs/DESIGN.md](docs/DESIGN.md). Deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Installation for users, in Russian: [docs/УСТАНОВКА.md](docs/УСТАНОВКА.md). Limits: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Android and iPhone app

The same screens inside Capacitor 8 (`android/`, `ios/`). `NATIVE=1` switches on `src/lib/native.ts`: reminders planned in the system for 45 days ahead (`upcoming.ts`), the "save as" window, the back button. `transfer.ts` moves all profiles in one file. The Android app has no internet permission and is excluded from cloud backups.

Push to `app-build` to build both on GitHub Actions. `scripts/android-check.mjs` then uses the app on an emulator: closed app, sleeping phone, restart, saving and moving a file. The APK comes out unsigned; sign it with `apksigner` and the owner's key, which must never get into this repository. Without the same key a new version does not install over the old one. The iPhone build is unsigned too and needs an Apple account to be installed.

## Private data

The app ships with a product catalogue: `src/data/catalog.json` (short retellings of the seller's texts and brochure, labelled as the seller's) and package pictures in `src/assets/products/`. `src/lib/builtin.ts` copies it into each profile once per `CATALOG_VERSION` and never touches records or the user's own pictures.

`private/` holds an optional import file with a handwritten regimen. Git ignores it, the build never reads it, and `scripts/check-bundle.mjs` fails the build if any of its handwriting or a photograph outside the catalogue gets into `dist/`. Never move files from `private/` to `public/` or `src/`.

## Structure

| Path | Purpose |
|---|---|
| `src/lib/db.ts` | Dexie schema, seed, settings, migration rules |
| `src/lib/schedule.ts` | Builds a day from confirmed instructions; the only gate to actionable tasks |
| `src/lib/actions.ts` | Status changes, confirmation rules, task records with edit history |
| `src/lib/profiles.ts`, `person.ts` | One database per profile, age rules, copying of product cards |
| `src/lib/builtin.ts` | Built-in product cards and package pictures |
| `src/lib/plan.ts` | Whole schedule accepted at once: brochure plan or doctor's list |
| `src/lib/body.ts` | Moves the body drawing to infant and child proportions |
| `src/lib/regimen.ts` | Validation and import of the optional private file |
| `src/lib/backup.ts`, `crypto.ts` | Backup, restoration, file migrations, AES-256-GCM with PBKDF2 |
| `src/lib/report.ts`, `pdf.ts` | Report data, CSV, PDF with embedded Golos Text |
| `src/lib/reminders.ts`, `timer.ts`, `ics.ts` | In-app reminders, repeats, quiet hours, timers, calendar file |
| `src/lib/trackers.ts` | Mood, sleep, water, temperature, weight, height, symptoms, feeding, nappies |
| `src/lib/inventory.ts`, `order.ts` | Stock counted from marked intakes; the only shop links the app may open |
| `src/lib/act.ts` | Runs the buttons of a notification once |
| `src/lib/help.ts`, `src/config/support.ts` | Help answers; support contacts, hidden while empty |
| `src/guide/` | «Один день с дневником», the animated guide |
| `src/screens/`, `src/ui/` | Screens and shared components |

Three kinds of records are kept apart: `sources` (transcription, never edited by the app), `instructions` (current regimen with its basis) and `versions` (append-only history, so past days keep the regimen that was in force then).

### Changing the data model

Add a new `this.version(n + 1)` in `db.ts` and never edit a released one. If the backup format changes, raise `BACKUP_VERSION` and add a step to `MIGRATIONS` in `backup.ts`.

## Font licence

Manrope on screen, Golos Text in the PDF. All under the SIL Open Font License 1.1, see `src/assets/fonts/OFL.txt`.
