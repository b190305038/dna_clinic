# Green Life Centre for Rheumatic Care and Research — Prescription & Practice Management (frontend demo)

Developed by **DNA Health Communications**. The UI theme uses the DNA logo colour (tan `#B09981`; primary actions `#716253`).

A fully interactive, **frontend-only** multi-specialty clinical workflow app (Rheumatology, Oncology, Nephrology): a Bangladesh-first, English/বাংলা, print-first practice platform with a WYSIWYG A4 prescription editor, clinical review, finance, research and governance workspaces. It implements both the original SRS and the update in `update2.0.md`.

There is **no backend**. All data lives in the browser (`localStorage`, key `rxcanvas.db`) and is seeded with realistic demo data on first load. Every create / edit / delete works and persists across reloads. Saving goes through a small simulated-latency layer with React Query mutations (loading states, duplicate-submit protection); there is no Orval-generated client because there is no API. Saved data from older versions is migrated automatically.

Logos: `public/clinic-mark.png` (app icon, sidebar, sign-in, portal), `public/clinic-logo.png` (full DNA logo, selectable for letterheads), `public/favicon-32.png`. Printed letterheads use the clinic initials (GL) by default; Templates → Letterhead lets you upload a clinic logo.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run typecheck
```

## Demo sign-in

Use a quick role card on the login page, or sign in with any email below (any password). Accounts with two-step verification ask for code **123456**.

| Role | Email | Notes |
|---|---|---|
| Clinic owner / rheumatologist | farhana.rahman@greenlife.example | MFA; all departments; can finalize prescriptions |
| Oncologist | tanvir.ahmed@greenlife.example | Oncology department only |
| Nephrologist | shafiqul.bari@greenlife.example | MFA; Nephrology department only |
| Assistant / receptionist | sabina@greenlife.example | Prepares drafts; cannot finalize |
| Nurse | rumana@greenlife.example | Vitals and queue |
| Accountant | kamal@greenlife.example | MFA; billing and reports |
| Auditor | nusrat.audit@example.org | MFA; read-only and audit log |

- **Sign up**: creates a new doctor account, then OTP `123456`, then the 8-step onboarding wizard.
- **Landing page**: `/` when signed out. Auth error page: `/auth-error`; idle sign-out goes to `/session-expired` (Settings → Security → session minutes).
- **Patient portal**: `/patient` (`/portal` redirects). Enter a patient mobile number (a demo number is shown on the page), then OTP `123456`.
- **Reset demo data**: account menu → *Reset demo data*, or Settings → Data & backup.

## Modules

| Area | What works |
|---|---|
| Dashboard | Today's KPIs, live queue, follow-ups due, open drafts, 14-day trend, quick actions |
| Visit workflow | `/visits/new` step-by-step: visit type (new patient / follow-up / other) → patient (register or search) → appointment (here now, or book a slot) → nurse entry → doctor prescription. `/nurse-station`: today's patients waiting for the nurse, not arrived, sent to doctor. `/visits/:id`: progress tracker plus nurse entry (vitals with out-of-range flags, chief complaints, history, on examination, provisional diagnosis, investigations with results), editable by nurse and doctor; "Send to doctor" moves the patient to *Ready for doctor* and notifies the doctor; the prescription is pre-filled from it, and later corrections can be pulled into the draft. Locked once the prescription is issued |
| Appointments | List / day / week / month views; booking with department and doctor, slot grid, double-booking prevention, holidays; edit / reschedule, mark completed, no-show; filters by department, doctor and status |
| Tokens / serial | Each doctor has their own tokens each day, by visit type: **N** new / walk-in, **F** follow-up, **R** report review (e.g. `F-07`). Given at booking and kept when deferred; a new date gets a new token. Daily limit per type and doctor (doctors and admins can book over the limit, audited). Slot clashes are checked per doctor |
| Queue | Columns follow the visit: Expected → With nurse → Ready for doctor → In consultation → Completed. Per-doctor "Next up" panel with call order and estimated call time. Order: priority patients first (reason required) → booked patients who arrive on time keep their slot time; walk-ins, late arrivals (after the grace minutes) and deferred patients by arrival → 1 report patient after every *n* others. Call next, nurse entry, quick walk-in, fee collection, defer / no-show, full-screen token display per doctor (initials only). **Queue rules**: report interleave, grace minutes, average minutes per type, daily limits, report fee window, overdue days, whether report patients skip the nurse |
| Test reports | `/test-reports`: every issued prescription with investigations is tracked until the doctor has seen the reports. Tabs: Overdue / Awaiting / With doctor / Reviewed-closed; reminder SMS (single or all overdue); close with a reason. **Patient brought reports** (here, in the queue or in the New visit wizard): tick the tests brought, enter key results and other reports, and the patient gets an R token, by default straight to *Ready for doctor*. Report fee within the window, follow-up fee after. The doctor sees results with the current treatment and chooses **No change — complete visit** or **Update prescription** (copies the medicines and diagnoses and adds the results; issuing it closes the track) |
| Intake form & body map | The intake form is a **full page**, not a dialog: `/intake/new` (optional `?patient=&appointment=&dept=&return=`) and `/intake/:id/edit`. Sections: patient & visit → symptoms → **body map embedded in the page** → joints & observations, with a sticky Save bar, a discard prompt and a tab-close warning. The body map is the Body Map Annotator module (`public/bodymap/`, plain JS, unchanged engine): click the body to drop numbered points, names are suggested from its terminology table and stay "not verified" until ticked, 5 categories, 4 diagrams. Points are stored in the intake record (`data.bodyMap`) through `public/bodymap/assets/js/host.js`; point details typed without pressing the module's *Update* are applied on Save. **Who**: nurse, assistant (anyone with `vitals.record`) and doctor (`clinical.manage`). **From a visit** (*Intake form & body map* section): *Fill intake form* / *Edit body map* open the page (the nurse entry is saved first; symptoms and vitals are pre-filled from it) and return to the visit; *Add to "On examination"* copies symptoms and sites into the nurse entry so they reach the prescription. The nurse station shows an *Intake • n sites* badge. **Patient details** → Overview shows the latest intake's body map with markers (picker for earlier intakes, *New intake*, *Edit*). `/intake?open=<id>` opens a record. The module also still works on its own at `/bodymap/index.html` |
| Patient investigations | Menu *Clinical → Patient Investigations* (plan: `docs/investigations-plan.md`). **Dashboard** `/investigations` (total / pending / sample pending / reports pending / completed / today's orders, recent orders, pending list, patient-wise history, recent reports, date range and search). **Orders** `/investigations/orders` (`/new`, `/:id`, `/:id/edit`): patient auto-filled, visit, doctor, priority, category browser + search (searches all categories), multi-select, custom tests, per-test instructions, draft / place, sample status per test (lab tests only), cancel with reason, print order sheet. Issuing a prescription with tests creates its order automatically; "Patient brought reports" key results complete the matching tests. **Results** `/investigations/results`: work list, entry by result type (numeric with auto L/N/H, text with flag, positive/negative/inconclusive, report-based, structured parameters such as CBC), save one or all, corrections keep the earlier value and reason. **Baseline** `/investigations/baseline`. **Follow-up** `/investigations/follow-up`: Baseline + Visit 1…n comparison (37 tracked parameters of the spec), medication changes / events / PGA-DAIs per visit, new visit entered beside earlier ones, "fill from latest results", out-of-range highlighting, ≥ 20 % change arrows (numeric only), remarks, reports per visit, trend chart, print. **Master** `/investigations/catalogue`: 17 categories + custom, 116 seeded tests (existing names kept, abbreviations as aliases), add / edit / deactivate / delete-if-unused, duplicate prevention by name and alias, CSV/TSV import with preview. **Reports**: PDF/JPG/PNG ≤ 2 MB, preview, download, remove; stored as patient attachments. **Patient → Investigations** tab with filters and a printable complete history. Permissions `investigations.view / order / status / result / reports / catalogue` (Roles & permissions); new **Lab / Investigation staff** role (demo user Rafiq Hossain). Saved data is migrated in place (`repair()`), idempotently |
| Diagnostic workflow | Doctor prescription (consultation *Order tests*, investigation order or issued prescription) → **test fee** (per test in Investigation Master; "diagnostic workflow" switch, on by default for imaging/procedures) → **payment** (bill + receipt number, part payments, ledger posting; payment slip / money receipt) → **serial/token** `DX-YYMMDD-NNN` / `D-NN` issued on full payment (test slip) → **Diagnostic Desk** `/investigations/diagnostics` (tabs: awaiting payment, queue, in progress/report, submitted, reviewed): start test → physiologist findings & feedback → final report (impression, recommendation, images/PDF attachments, print/PDF) → submit (becomes the test result, notifies the prescribing doctor) → **Report Review** `/investigations/review`: clinical comment, confirmed diagnosis, plan, *Review & prescribe*, or return to the physiologist. Every step is time-stamped in the test's activity log and the audit log. Roles: **Physiologist** (`diagnostics.process`), **Cashier** (billing), Lab / Diagnostic staff, receptionist (billing), doctor (`diagnostics.review`). Existing orders keep their earlier flow. Body map: **Front and Back** views (back = posterior region names, patient's right on the viewer's right), **severity** per point, and a body-map field in **Consultations** |
| Clinic setup (master data) | **Settings → Clinic setup** (`/settings/setup`, sidebar *Administration → Clinic setup*): one hub for all configurable data — diagnostic tests / categories / fees (Investigation Master), medicines, medicine categories, dosage forms, routes, units, frequencies (with Bangla print text and doses/day), durations, dosage instructions, follow-up intervals, advice phrases, diagnoses (ICD), symptoms (optionally per department), complaint durations, body parts & pain locations, procedures, treatment types, specialties, payment methods, billing categories; links to departments, staff, roles, templates and fees. Every list: add / edit / search / filter / activate-deactivate / reorder / CSV + Excel export / bulk import (file or paste from Excel, column mapping, preview, duplicate detection, error report, template). Values used in patient records cannot be deleted or renamed — deactivate instead. All changes and imports are audit-logged. Dropdowns and chips in the prescription editor, templates, nurse entry, intake / joint selectors, drug catalog, payments, invoices and team now read these lists (`masterItems`, `src/lib/master.ts`) |
| Patients | Register with first / last name, emergency contact and notes (inline validation, focus on first error, no double submit, unsaved-change prompt, duplicate detection); active / inactive / archived; department filter; pagination; merge; CSV export |
| Patient record | Overview, timeline, clinical history (sensitive view is audited), vitals chart, prescriptions, documents, attachments, billing, consent and messages |
| Prescription editor | WYSIWYG A4 canvas; inline editing; medicine / test / diagnosis / advice search; ready sets and protocols; drag-and-drop reorder; section layout; templates; undo and redo; autosave; English / বাংলা output; validation (allergy, duplicate generic); finalize and sign; page-break guides |
| Prescriptions | List and filters, read-only view, versions (corrected copies supersede), void with reason, duplicate, share, print full / medicine / test slip |
| Clinical library | Medicines (favourites, discontinue, CSV import), investigations, bilingual advice, ICD diagnoses |
| Templates | Prescription templates, letterhead designer, ready sets, clinical protocols (with review dates) |
| Documents | Referral, fitness, sick-leave, treatment certificates: draft → issue → void, print |
| Billing | Bills, partial payments (cash / bKash / Nagad / card / bank), dues, receipts, void, fee settings |
| Reports | Clinical, operational and financial reports, charts, CSV / print export (exports are audited) |
| Messages | Consent-aware SMS / email / WhatsApp log (simulated delivery), retry, bilingual templates |
| Team, clinic & departments | Staff invites and department access, roles permission matrix, the single clinic's hours, fees and holidays, and department settings: basics, icon and colour, safety note, clinical modules, allowed roles, head of department and staff assignment |
| Audit log | Filterable, CSV export |
| Settings | Profile and credentials, preferences, clinic and custom fields, notifications, security policy, integrations, export / restore / backup |
| Onboarding | 8-step resumable wizard ending in a test print |
| Patient portal | Released records only (issued prescriptions, approved + released results, issued documents), appointments, receipts, two-way messages with staff replies, caregiver access with revoke, consent; “real access locked” notice |
| Departments (data-driven) | `/departments/:id` dashboard, `/patients`, `/patients/:id`, `/journey` for every department, including ones added later. Menu entries, KPI widgets, needs-attention items, patient tabs and record forms follow each department's enabled modules. Access = role allowed in the department and staff assigned to it (owner sees all). Old `/oncology`, `/nephrology`, `/rheumatology` links redirect |
| Clinical modules | `/consultations` (+ `/consultations/:id` workspace), `/intake` (joint / body-part selector), `/diagnoses`, `/test-orders`, `/test-results`, `/referrals`, care plans `/exercises`, `/diets`, `/injections`, `/journey` (cross-specialty timeline) |
| Oncology | Patients and journeys, pathology, imaging, biomarkers, protocols, cycles, toxicities, responses. Stage and treatment are recorded as documented; never calculated |
| Nephrology | Patients, renal labs, dialysis sessions, vascular access, transplants, follow-ups. The UI never changes a dialysis prescription |
| Clinical review | Same panel everywhere: approve / reject / request amendment, rationale required for reject and amendment, reviewer, timestamp, history. `/my-clinical-reviews` queue covers records and AI outputs |
| AI assistant | Header button → collapsible panel. Advisory only; shows provider, model, missing information and safety warnings; output starts pending review; doctors only can generate; an approved e-Rx draft can become a **draft** prescription only |
| Work | `/tasks` (list + drag-and-drop board), `/notifications` (unread count, mark read / all read) |
| Finance | `/invoices` (Draft / Sent / Paid / Partial / Overdue / Cancelled, edit drafts, send, payments, print), `/accounts` (balances, transactions, ledger exceptions with investigation notes; never auto-balanced), `/inventory` (low-stock alerts) |
| Research | `/research/datasets`, projects, variables, cohorts (human review), CRFs (`/consultations/:id/research-crf`), `/research/exports` (de-identified by default; identifiable export needs `research.identifiable`, a stated purpose, and is audited as critical), `/research/cfp` |
| Governance | `/specialty-platform(/:department)`, `/governance-readiness`, `/governance-meeting` (versioned decisions, actions, comments), `/governance-authority` (authorities, owner decisions). Gates can be approved only against a verified authority; seed data contains no approvals |
| Administration | `/roles` (custom roles; system roles cannot be deleted), staff department assignment, `/doctor-profile` (issued prescriptions keep their signing-time snapshot), `/audit-logs` (severity, stats, filters, before/after field diff), `/drug-catalog` (deactivate, disease mapping) |

Other features: permission-aware nested sidebar (groups collapse), breadcrumbs, route-level code splitting with loading skeletons, per-page error boundaries, Ctrl+K command palette, keyboard shortcuts, responsive layout. The app is **online-only**: when the browser is offline a banner appears and every save is refused (no clinical data is stored offline). The old offline simulation was removed.

## Printing / PDF

Prescriptions, slips, certificates and receipts render through the same A4 component used by the editor, so what you see is what prints. Use the browser's print dialog and choose *Save as PDF* to produce a PDF.

## Demo limitations

- Data is stored only in this browser; there is no server, real authentication, encryption or multi-tenant isolation.
- SMS, email, WhatsApp, payments and backups are simulated.
- The verification code on prescriptions is a visual pattern, **not** a scannable QR code.
- The signature is a visual typed signature, not a certified digital signature.
- Medicine data and allergy / duplicate checks are demo content and are **not** a validated clinical dataset.

## Tech

React 19, TypeScript, Vite 7, Tailwind CSS 4, wouter, TanStack Query, Zod, recharts, sonner, lucide-react, date-fns.

```
src/
  store/       types, localStorage DB + audit, seed data, business actions
  components/  UI kit, layout, A4 documents, forms, dialogs, print host
  pages/       one file per module; clinical/, research/, governance/ for the multi-specialty workspaces
  lib/         utils, clinical constants, i18n, kinds.ts (declarative specs for all 30 record types)
```

The previous RheumaCare frontend is preserved in `_legacy/`.
