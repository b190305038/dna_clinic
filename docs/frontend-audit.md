# Clinic Management System — Frontend Audit Report

**Scope:** frontend only (React 19 + TypeScript + Vite, browser-stored demo data). No backend exists yet.
**Status:** audit only — **no changes have been made**. Implementation starts after approval.
**Method:** full read of the source code (`src/`, ~23,500 lines, 75 routes, 30 record types), the sidebar menu, shared components and data store; measurements taken with code searches; screens reviewed during earlier browser test runs.

---

## 0. Executive summary

The system is feature-rich and most modules work end to end. The main problem is **growth by addition**: each new request added a new module next to an older one instead of replacing it. The result is the same task in several places, a 45-item menu and repeated data entry.

**Key numbers**

| Measure | Value | Comment |
|---|---|---|
| Routes (pages) | 75 | ~30 more come from generic record types |
| Sidebar items | ~45 in 9 groups | A busy clinic uses about 15 |
| Places where tests are ordered or tracked | 3 | Test reports, Diagnostics (old), Investigations |
| Places where complaints, history and exam are typed | 4 | Nurse entry, Intake, Consultation, Prescription |
| Bill / payment screens | 3 | Billing, Invoices, Diagnostic desk |
| Clinic configuration entry points | 5 | Team, Roles, Settings, Clinic setup, Onboarding |
| Direct data writes from pages (bypassing the action layer) | **139** in 20 files | Biggest risk for backend integration |
| Hardcoded user ID `u_owner` in screens | 5 | Wrong doctor on some prints and bills |
| Remaining hardcoded option lists | ~64 | About half are real enums (fine); the rest should be master data |
| Arbitrary font sizes (`text-[11.5px]` …) | 134 | No type scale |

**Top 10 findings**

1. **Critical** — Tests exist in three modules (OV-01).
2. **Critical** — The encounter (visit) is documented in four places; data is typed again (OV-06, WF-07).
3. **Critical** — 139 direct store writes skip validation, permissions and audit; this blocks a clean API switch (DS-01).
4. **High** — Two billing modules and a third payment dialog (OV-03).
5. **High** — Three review queues for the doctor (OV-10).
6. **High** — Vitals have two sources that can disagree (OV-09).
7. **High** — A visit needs two bills: consultation fee and test fee (WF-03).
8. **High** — Clinic configuration is spread over five places (OV-04).
9. **High** — Hardcoded `u_owner`: bills and prints show the owner even when another doctor treated the patient (DS-04).
10. **Medium** — The 12-tab patient page has three overlapping history tabs (OV-05).

**What is good and should be kept:** shared UI kit (`components/ui.tsx`); the generic record engine; the action layer for newer modules (investigations, diagnostics, master data); confirmation dialogs everywhere (0 `window.confirm`); audit logging; the Clinic setup hub; tokens and queue; the body map; print sheets with letterhead.

---

## 1. Current module structure (as built)

```
Overview ........ Dashboard · Notifications · Tasks · My clinical reviews
Front desk ...... New visit · Appointments · Nurse station · Test reports · Queue · Patients · Follow-up recall
Departments ..... Rheumatology ▸(Dashboard, Patients, modules…, Journey) · Oncology ▸ · Nephrology ▸ · Manage departments
Clinical ........ Consultations · Intake forms
                  Patient Investigations ▸ Dashboard · Orders · Baseline · Results · Follow-up · Diagnostic Desk · Report Review · Investigation Master
                  Diagnostics ▸ Diagnoses · Test orders · Test results
                  Referrals · Prescriptions · Drug catalog · Templates · Documents
Care plans ...... Care plans ▸ Exercise · Diet · Injections · Patient journey
Finance & ops ... Invoices · Billing · Accounts · Inventory · Reports · Messages
Research ........ Research ▸ Datasets · Projects · Variables · Cohorts · CRFs · Exports · Call for proposals
Governance ...... Specialty governance ▸ Platform · Readiness · Meetings · Authority
Administration .. Team, clinic & departments · Roles & permissions · Doctor profile · Audit log · Clinic setup · Settings
```

Patient page tabs (12): Overview · Cross-specialty journey · Clinical records · Investigations · Timeline · Clinical history · Vitals · Prescriptions · Documents · Attachments · Billing · Consent & portal.

---

## 2. Feature overlap audit

| ID | Affected page(s) | Current implementation | Problem | Related | Recommendation | Priority |
|---|---|---|---|---|---|---|
| **OV-01** | Front desk → Test reports; Clinical → Diagnostics → Test orders / Test results; Patient Investigations | Three separate models: report tracks (`reportTracks`), generic records (`testOrder`, `testResult`), investigation orders and results (`invOrders`, `invResults`). Prescription issue feeds both report tracks and investigation orders. | Same test tracked twice. Staff do not know where to look; counts disagree. | Prescriptions, Queue (report tokens), Patient page | Make **Investigations** the only test module. Fold "Patient brought reports" in as an action on the order. Retire `testOrder` / `testResult` from menus (keep data read-only; migrate). | **Critical** |
| **OV-02** | Drug catalog → Investigations tab; Investigation Master; Clinic setup → Diagnostic tests | Two editors for the same catalogue. The Drug catalog tab writes directly, without duplicate check, fee, result type or code. | Entries added there skip validation. Three entry points. | Order form, prescription editor | Keep **one editor** (Investigation Master) reachable only from Clinic setup; turn the Drug catalog tab into a read-only link. | High |
| **OV-03** | Finance → Invoices (`Finance.tsx`); Finance → Billing (`Billing.tsx`); Diagnostic desk payment panel | Two list and editor screens over the same `bills`. Billing has its own "new bill" modal (hardcoded doctor). The diagnostic desk has its own payment modal instead of the shared `PaymentDialog`. | Duplicate lists, two creation forms, three payment UIs. | Appointments (consultation fee), Diagnostics (test fee), Accounts (ledger) | Merge into **Billing & invoices** (one list, tabs: Bills / Invoices / Dues). One `PaymentDialog` used everywhere. | High |
| **OV-04** | Team (staff, roles, clinic, departments tabs); `/roles`; Settings → Clinic; Clinic setup; Departments → Manage departments; Onboarding | Clinic name/currency in Settings, chamber/fees/letterhead in Team, departments in Team and Clinic setup, roles in Team and `/roles`. | Five entry points for configuration; easy to miss settings. | Clinic setup | **Clinic setup = all clinic configuration**. Settings = personal profile, preferences, security, backup. Remove the `/roles` duplicate (redirect). Onboarding stays as a first-run wizard only. | High |
| **OV-05** | Care plans → Patient journey (`/journey`); Department → Journey; Patient page: Journey, Timeline, Clinical history | Three chronological views built separately. | Same information three ways; 12-tab patient page. | Patient page | One **History** tab with filters (visits, Rx, tests, records, payments). Remove the global journey menu item (open it from the patient page). | Medium |
| **OV-06** | Visit → Nurse entry (`preconsults`); Consultations (record type); Intake forms (record type); Prescription editor (complaints, history, O/E, diagnosis) | Four models capture complaints, history, examination and provisional diagnosis. Nurse entry pre-fills the prescription, but the consultation record is separate and typed again. | Repeated data entry; doctors do not know which record is "the" encounter. | Visit, Prescription, Intake/body map, Department modules | One **Encounter** = the visit: nurse entry → (intake + body map as a section) → doctor notes → prescription. Consultation records become the doctor-notes part of the visit, not a separate module. | **Critical** |
| **OV-07** | Queue; Nurse station; Appointments (list/day); Dashboard "today's queue" | Each lists today's patients with its own filters and actions. | Same list, four places; actions differ per screen. | Tokens, visit workspace | **Queue** is the single live board with role views ("With nurse" = Nurse station). Appointments = scheduling (future/past). The Dashboard shows a summary only. | Medium |
| **OV-08** | Booking dialog; New visit wizard; Portal booking; Report check-in | Four booking flows calling `bookAppointment`. | Different fields and validation per flow. | Queue, Patients | Staff: one **New visit** wizard (book now or later) that reuses one booking form component. The portal keeps its own patient-facing UI. | Medium |
| **OV-09** | Vitals dialog (patient page, queue); Nurse entry vitals | Nurse entry syncs to `vitals`; the dialog writes `vitals` directly and does not update the nurse entry. | Two sources; the prescription pre-fill may miss dialog vitals. | Nurse entry, Prescription | Single vitals component and action; the dialog writes into the current visit's nurse entry when one exists. | High |
| **OV-10** | My clinical reviews; Investigations → Report review; Test reports → "With doctor" + visit review panel | Three queues for "things the doctor must review". | The doctor checks three places; items can be missed. | Notifications | One **Review inbox** with tabs: Clinical records · Diagnostic reports · Patient-brought reports. | High |
| **OV-11** | Documents page; Patient → Documents; Patient → Attachments; Investigation reports (stored as attachments) | Issued documents vs uploaded files vs reports in three places. | Hard to find a file. | Patient page, Investigations | Patient page: one **Files** tab (documents, uploads, reports with type filter). The Documents page stays for issuing letters/certificates. | Medium |
| **OV-12** | Dashboard; Investigation dashboard; Department dashboards; Reports; stat rows on Appointments, Billing, Messages, Recall, Test reports, Audit | 14 pages with their own stat cards. | Inconsistent metrics; same numbers computed differently. | All | Role-based **home dashboard** + module dashboards that share a metrics helper. The Reports page becomes **Analytics**. | Low |
| **OV-13** | Notifications; Tasks; Messages; Portal messages | Separate inboxes. | Mild overlap. | Review inbox | Keep, but group Notifications and Tasks under one "Inbox" header item. | Low |
| **OV-14** | Investigation Master import (own parser); generic Bulk import | Two import implementations. | Different behaviour (mapping, report). | Clinic setup | Use the generic **Bulk import** everywhere. | Medium |
| **OV-15** | 11 files call `printNode` with their own layouts (prescription, receipt, invoice, patient summary, investigation sheets, documents) | Several letterhead/footer variants. | Inconsistent print output. | All prints | One **PrintSheet** shell (letterhead, patient block, signature) used by all printouts. | Medium |
| **OV-16** | Templates page (templates, ready sets, protocols, letterhead); Clinic setup embeds Templates | Letterhead in Templates and in Team → clinic. | Letterhead in two places. | Prescription editor | Letterhead only in Clinic setup → Clinic profile. | Low |
| **OV-17** | Body map in Intake and Consultation | The patient page shows intake maps only. | Consultation body maps are not visible in history. | Patient page | The patient body-map card lists maps from all encounter sources. | Medium |
| **OV-18** | Research, Governance groups | Always in the menu for permitted roles. | Not part of daily clinic work; adds 12 items. | — | Keep; move under one "Research & governance" area, collapsed or role-gated. | Low |

---

## 3. Feature relationship audit

### 3.1 Relationship matrix

● = strong link (shares data or is the next step) · ○ = weak link

| Feature ↓ / related → | Patients | Appointments / Queue | Visit (nurse + doctor) | Prescription | Investigations / Diagnostics | Billing | Body map / Intake | Master data | Review inbox |
|---|---|---|---|---|---|---|---|---|---|
| **Patients** | — | ● | ● | ● | ● | ● | ○ | ○ | ○ |
| **Appointments / Queue** | ● | — | ● | ○ | ○ (report tokens) | ● (fees) | — | ○ (visit types) | — |
| **Visit** | ● | ● | — | ● (pre-fill) | ● (order tests) | ○ | ● | ● (symptoms, chips) | ○ |
| **Prescription** | ● | ○ | ● | — | ● (advised tests → order) | ○ | ○ | ● (frequencies, routes…) | ○ |
| **Investigations** | ● | ○ | ● | ● | — | ● (test fees) | — | ● (catalogue, fees) | ● |
| **Billing** | ● | ● | ○ | — | ● | — | — | ● (methods, categories) | — |
| **Body map / Intake** | ○ | — | ● | ○ | — | — | — | ● (body parts) | — |
| **Master data** | ○ | ○ | ● | ● | ● | ● | ● | — | — |
| **Review inbox** | ○ | — | ○ | ○ | ● | — | — | — | — |

### 3.2 Groupings and shared building blocks

| Group | Features | Shared UI components | Shared data |
|---|---|---|---|
| Patient context | Patient header, allergy alert, token, visit | `PatientContextHeader` (one), `PatientPicker` (already shared in 15 files) | `patients`, `appointments` |
| Encounter | Nurse entry, intake + body map, doctor notes, prescription | `EncounterSection`, `VitalsFields`, `ComplaintChips`, `BodyMapField` | one encounter record per visit |
| Orders & results | Lab orders, diagnostic tests, results, reports, review | `InvestigationPicker`, `ResultFields`, `ReportList`, `DxSteps` (exist) | `invOrders`, `invResults`, `invReports` |
| Money | Consultation fee, test fee, invoices, receipts | `PaymentDialog` (one), `PrintSheet` receipt | `bills`, `ledger` |
| Configuration | All catalogues and lists | `MasterListEditor`, `BulkImportModal`, `ExportButtons` (exist) | `masterItems`, catalogues |

### 3.3 Missing connections (related tasks not reachable from connected pages)

- **Order detail:** has no link to its consultation or to the prescription editor (only a visit link).
- **Patient page:** cannot collect a pending test fee; you have to go to the Diagnostic desk.
- **Queue card:** does not show unpaid test fees or pending reports for the patient.
- **Report review:** "Review & prescribe" opens a prescription without the visit when the order had no visit.
- **Clinic setup → Diagnostic tests:** does not show which tests appear in which department's quick lists.

---

## 4. Workflow & navigation audit

### 4.1 Current main journey (with duplicates marked)

```mermaid
flowchart LR
  R[Register patient<br/>Patients modal OR New visit wizard OR Portal] --> B[Book<br/>Booking dialog OR Wizard OR Portal]
  B --> Q[Queue / Nurse station / Appointments]
  Q --> N[Nurse entry<br/>+ Vitals dialog ⚠ 2nd source]
  N --> I[Intake page ⚠ separate page]
  N --> C[Consultation record ⚠ separate module]
  N --> P[Prescription editor]
  C -.typed again.-> P
  P --> O1[Investigation order]
  P --> O2[Report track ⚠ parallel]
  O1 --> F[Diagnostic desk: test fee bill ⚠ 2nd bill]
  B --> F0[Consultation fee bill]
  F --> T[Token → Processing → Report] --> RV[Report review ⚠ 1 of 3 inboxes]
  O2 --> TR[Test reports: patient brought reports] --> RV2[Visit review panel ⚠ 2 of 3]
```

### 4.2 Proposed journey (one path, fewer screens)

```mermaid
flowchart LR
  A[New visit wizard<br/>find or register → book] --> Q[Queue board<br/>role views]
  Q --> E[Encounter page<br/>nurse section → intake/body map section → doctor notes]
  E --> P[Prescription<br/>pre-filled from encounter; tests chosen here]
  P --> CO[Checkout<br/>one bill: consultation + tests + procedures]
  CO --> TK[Serial / token slip]
  TK --> DX[Diagnostic desk / lab<br/>processing → findings → final report]
  DX --> RI[Review inbox<br/>doctor confirms; one click → follow-up Rx]
  RI --> FU[Follow-up booking / recall]
```

### 4.3 Diagnostic sub-flow (kept, minor changes)

```mermaid
sequenceDiagram
  participant D as Doctor
  participant C as Cashier/Reception
  participant P as Physiologist
  D->>C: Tests advised (from Rx / encounter)
  C->>C: Checkout (fee) → serial/token
  C->>P: Test queue (by token)
  P->>P: Start → findings → final report (+ images/PDF)
  P->>D: Submit (notification + review inbox)
  D->>D: Review, diagnosis, plan → Rx / follow-up
```

### 4.4 Workflow issues

| ID | Affected page | Current | Problem | Related | Recommendation | Priority |
|---|---|---|---|---|---|---|
| **WF-01** | Patients → Register; New visit | After registering on the Patients page, the user must navigate to book. | Extra navigation. | Booking | After registration, offer "Book now / Add to queue" in the same dialog. | Medium |
| **WF-02** | Visit, Consultations, Prescription | No single "encounter". The doctor can create a consultation record and a prescription separately. | Ambiguity, duplicate notes. | OV-06 | Encounter page = visit workspace with doctor-notes section; the prescription links to it. | **Critical** |
| **WF-03** | Appointments fee, Diagnostic desk | Consultation fee and test fees are separate bills and counters. | Two payments per visit; cashier switches screens. | OV-03 | One **Checkout** per visit (adds test lines to the visit bill); tokens are issued on payment. | High |
| **WF-04** | Test reports, Diagnostic desk, Report review, Visit panel | Two report paths (outside lab reports brought by the patient vs in-house diagnostic reports). | Two review UIs. | OV-01, OV-10 | Both feed **Investigations results** and the **Review inbox**. | High |
| **WF-05** | Report review → "Review & prescribe" | Opens a prescription without the visit when missing. | Lost link. | Prescription | Create or reuse a follow-up visit automatically. | Medium |
| **WF-06** | Nurse station → Visit → Intake page → back | Three navigations to complete triage. | Slow nurse flow. | OV-06 | Intake and body map as an inline section of the encounter (full-screen body map editor already exists). | Medium |
| **WF-07** | Nurse entry, Consultation, Prescription, Diagnosis records | Provisional diagnosis in 3+ places; complaints retyped in consultations. | Repeated entry. | Master data (diagnoses) | Enter once in the encounter; the prescription and records reference it. | High |
| **WF-08** | Rx follow-up, Recall page, Investigation follow-up visits | "Follow-up" means three things. | Naming confusion. | — | Rename: "Next visit" (Rx), "Recall list", "Lab follow-up comparison". | Medium |
| **WF-09** | Queue | Unpaid tests or pending reports are not visible on the queue card. | Front desk misses tasks. | Billing, Investigations | Small badges on queue cards: "Fee due", "Report ready". | Medium |

---

## 5. Module structure — proposed hierarchy

Principle: **one module per job**, everything about a patient reachable from the patient page, all configuration in Clinic setup.

```
Home ............ Dashboard (role-based) · Inbox (Notifications + Tasks) · Review inbox
Front desk ...... New visit · Queue (views: All · With nurse · Ready · Report tokens) · Appointments · Patients · Recall list
Clinical ........ Encounters (visit workspace) · Prescriptions · Investigations ▸ Orders · Results · Diagnostic desk · Lab follow-up
                  Departments ▸ (department dashboards and specialty modules) · Care plans ▸ Exercise · Diet · Injections · Referrals
Billing ......... Billing & invoices (Bills · Invoices · Dues) · Accounts · Inventory
Analytics ....... Reports
Communication ... Messages
Research & governance (role-gated, collapsed)
Administration .. Clinic setup (catalogues, master lists, team, roles, departments, templates, letterhead, fees) · Settings (me, security, backup) · Audit log
```

Patient page (6 tabs): **Overview** (demographics, alerts, latest vitals, body map, open items) · **Encounters & Prescriptions** · **Investigations** · **History** · **Files** · **Billing**. Consent and portal move to a header button.

**Result:** about 45 menu items become about 18; 12 patient tabs become 6.

---

## 6. UI/UX consistency audit

| ID | Area | Current | Problem | Recommendation | Priority |
|---|---|---|---|---|---|
| **UX-01** | Typography | 134 arbitrary sizes (`text-[11.5px]`, `text-[13px]` …) | No type scale; small text varies. | Define 5–6 tokens (caption, small, body, label, title, display) in the theme; replace arbitrary sizes. | Medium |
| **UX-02** | Colours | 50 hex values inside components (category colours, charts, departments) | Theme changes do not reach them. | Move to theme tokens or data (department colour stays data). | Low |
| **UX-03** | Record viewing | Drawer (generic records), popup (intake), full page (consultation, order, visit) | Users cannot predict where a record opens. | Rule: **list → drawer for quick view → full page for work**. Popup only for confirmation or short forms. | Medium |
| **UX-04** | Forms | Modal forms, full-page forms, inline forms; a sticky save bar on only 4 pages | Inconsistent save location. | Long forms are full pages with a sticky action bar; short forms (≤ 6 fields) are modals. | Medium |
| **UX-05** | Payment | `PaymentDialog` and a custom diagnostic modal | Different fields and look. | One dialog (see OV-03). | High |
| **UX-06** | Status badges | 7 separate status maps (appointment, Rx, review, order, item, diagnostic stage, audit) | Similar states have different colours or wording. | One `StatusBadge` registry with a shared colour language (amber = waiting, blue = in progress, green = done, red = problem). | Low |
| **UX-07** | Tables | 64 use the shared `Table`, ~16 raw tables (mostly prints) | Fine for prints; a few screens use raw tables. | Screens use `DataTable` (sort, paginate, export, empty state); prints use `PrintTable`. | Low |
| **UX-08** | Responsive | `Patients.tsx` and `Prescriptions.tsx` have no breakpoints; 37 fixed pixel widths | Horizontal squeeze on phones. | Card list on mobile for those two lists; replace fixed widths with responsive classes. Recheck at 390 / 768 / 1280 px. | Medium |
| **UX-09** | Language | Bangla toggle translates ~22 labels (mostly navigation) | Mixed-language screens. | Decide scope: full i18n for front desk and patient-facing pages, English for admin. | Low |
| **UX-10** | Loading | 18 hand-written fake delays (`setTimeout`) | Inconsistent loading feedback. | Remove when the API arrives; use the mutation state from the data layer. | Low |
| **UX-11** | Page headers | Most pages use `PageHeader` + breadcrumbs; embedded pages in Clinic setup show a second header | Double headers inside the hub. | `PageShell` with an `embedded` mode. | Low |
| **UX-12** | Filters | `FilterSelect` pills used widely; some pages still use full-width selects | Visual mismatch. | `FilterBar` component (search + pills + date range + sort) for all lists. | Medium |

**Recommended reusable components** (several already exist and only need wider use): `PageShell`, `FilterBar`, `DataTable`, `RecordDrawer`, `FormPage` (sticky bar), `PaymentDialog`, `PrintSheet`, `StatusBadge`, `PatientContextHeader`, `EntityPicker` (patient / doctor / test / medicine), `EmptyState`, `BulkImportModal`, `MasterListEditor`.

**Positive:** shared UI kit, focus handling, confirmation dialogs (no native `confirm`), accessible labels on most inputs, consistent card and badge styling, the sidebar keeps its scroll position.

---

## 7. Frontend data & state architecture

| ID | Area | Current | Problem | Recommendation | Priority |
|---|---|---|---|---|---|
| **DS-01** | Writes | **139 direct `db.insert/update/patch/remove` calls in 20 page/component files** (Library 20, Team 16, Templates 12, Onboarding 9, Finance 9, Governance 8, Portal 8 …) | Skips validation, permissions and consistent audit; every one must be rewritten for an API. | Move all writes into domain **service** modules (as already done for investigations, diagnostics and master data). Pages call services only. | **Critical** |
| **DS-02** | Reads | One global store; every component subscribes to the whole database (`useDB()`); React Query is installed but used only for mutation state | Whole-app re-render on any change; no per-resource loading or error state; hard to swap in API calls. | Resource hooks per domain (`usePatients`, `useOrders(patientId)` …) backed by React Query; the local store becomes one adapter. | High |
| **DS-03** | Options | ~64 inline option arrays. Real enums (status, priority, sex) are fine; but religion, marital status, education, letterhead layouts and visit reasons are data. Referral sources live in Settings, not master lists. | Admin cannot change them. | Move non-enum lists to master lists; keep enums as typed constants in one `enums.ts`. | Medium |
| **DS-04** | Identity | Hardcoded `'u_owner'` in 5 places (patient summary print, Billing "new bill", Documents blank form, booking default, Rx template sample) | Wrong doctor on prints and bills in multi-doctor clinics. | Use the current user or the visit's doctor. | High |
| **DS-05** | Duplicate models | `reportTracks` ∥ `invOrders`; `preconsults` ∥ intake record ∥ consultation record; diagnosis as Rx text ∥ `diagnoses` catalogue ∥ diagnosis record; bills linked by `appointmentId` or `invOrderId` | Data can disagree; joins are fragile. | Target model: **Encounter** (visit) → Prescription, Orders, Bill lines; report tracks become order items; diagnoses reference the catalogue code. | High |
| **DS-06** | Mock data | Seed builders and one-time upgrades (`seed.ts`, `seed2.ts`, `seedInvestigations.ts`, `seedBodyMap.ts`, migrations in `repair()`) live inside the store | Mock logic will leak into production. | Isolate in a `mock/` adapter behind the same service interfaces; production uses the API adapter. | High |
| **DS-07** | IDs and numbers | Client-generated IDs and running numbers (MRN, Rx ref, ORD-, receipt, DX serial, tokens) | Duplicates when several devices are used. | Keep the generators behind the service API; the backend issues numbers. | Medium |
| **DS-08** | Files | Attachments and reports stored as data URLs in the browser (≈5 MB limit) | Not viable in production. | `FileService.upload()` contract (returns a URL / id); previews use URLs. | High |
| **DS-09** | Permissions | Checked in UI and in client actions only | Must be enforced server-side. | Publish the permission matrix (roles × permissions) as a shared contract; the UI keeps checks for display only. | Medium |
| **DS-10** | Types | One 1,100-line `types.ts` | Hard to share as API contracts. | Split per domain (`patients`, `encounters`, `orders`, `billing`, `master`) as DTO + view types. | Medium |
| **DS-11** | Derived data | Counts and statuses recomputed in many components (dashboard stats, nav badges, queue order) | Repeated logic. | Selector functions per domain (already started: `queueOrder`, `followupMatrix`, `orderFees`). | Low |

### 7.1 Module data dependencies (who reads what)

| Data | Written by | Read by |
|---|---|---|
| patients | Patients, New visit, Portal | almost every module |
| appointments (visits, tokens) | Booking flows, Queue, Visit | Queue, Dashboard, Visit, Rx, Orders, Billing, Reports |
| preconsults (nurse entry) | Visit | Rx editor (pre-fill), Queue badges |
| prescriptions | Rx editor | Patient page, Portal, Orders (auto), Report tracks, Analytics |
| invOrders / invResults / invReports | Investigations, Diagnostic desk, Report check-in | Patient page, Review, Dashboard |
| bills / ledger | Billing, Invoices, Diagnostic desk, Appointments | Accounts, Analytics, Patient page |
| masterItems / catalogues | Clinic setup | Rx editor, Visit, Intake, Orders, Billing, Team |

---

## 8. Duplicate features to merge

| Merge | Into | Note |
|---|---|---|
| Test reports + Diagnostics (test orders / results) + Investigations | **Investigations** | Report check-in becomes an order action |
| Invoices + Billing + diagnostic payment modal | **Billing & invoices** + one `PaymentDialog` | Checkout per visit |
| My clinical reviews + Report review + visit report panel | **Review inbox** | Tabs by source |
| Team + Roles page + Settings → Clinic + Manage departments | **Clinic setup** | Settings keeps personal and security |
| Journey (global) + department journey + Timeline + Clinical history | **Patient → History** | Filters by type and department |
| Documents tab + Attachments tab (+ reports) | **Patient → Files** | Type filter |
| Nurse station + Queue | **Queue** with role views | Nurse view preset |
| Investigation import + generic import | **Bulk import** | Same UX everywhere |
| Drug catalog → Investigations tab + Investigation Master | **Investigation Master** | Single editor |
| Consultation record + visit workspace | **Encounter** | Consultation becomes the doctor-notes section |

## 9. Keep / remove / reorganise

| Feature | Decision | Reason |
|---|---|---|
| Visit workspace, Queue, tokens, Rx editor, Investigations, Diagnostic desk, Clinic setup, Body map | **Keep** (core) | Clear purpose, already connected |
| Department dashboards and specialty modules | **Keep** | Specialty data (oncology, nephrology) |
| Care plans (exercise, diet, injections), Referrals | **Keep, move** under Clinical | Related to the encounter |
| Messages, Notifications, Tasks | **Keep, regroup** as Inbox | Communication |
| Research, Governance | **Keep, role-gate / collapse** | Not daily clinic work |
| `testOrder` / `testResult` menus | **Remove from menu** (data kept read-only, then migrated) | Replaced by Investigations |
| `/roles`, `/journey`, `/library` duplicates | **Redirect** | Duplicate routes |
| Patient page "Export JSON" card | **Move** to Settings → Backup | Admin feature |
| Patient page "At a glance" card | **Reduce** to a header line | Repeats the header |
| Consent & portal tab | **Move** to a header action | Rare use |
| Reports | **Rename** to Analytics | Avoid confusion with test reports |

---

## 10. Phase-wise frontend roadmap

| Phase | Goal | Main items (issue IDs) | Effort | Risk |
|---|---|---|---|---|
| **0 — Decisions** | Approve this report and the decisions in § 11 | — | 1 meeting | — |
| **1 — Navigation & quick fixes** | Same features, clean menu | New menu hierarchy (§ 5); merge Invoices + Billing (OV-03); remove old test menus (OV-01 step 1); single catalogue entry (OV-02); Clinic setup as the only config area (OV-04); rename Reports; redirects for old URLs; fix `u_owner` (DS-04); patient page to 6 tabs (OV-05, OV-11) | Small–medium | Low (no data change) |
| **2 — Connected workflow** | One path from visit to review | Encounter page (OV-06, WF-02, WF-06, WF-07); single vitals source (OV-09); checkout per visit (WF-03); Review inbox (OV-10, WF-04); report check-in into Investigations (OV-01 step 2); queue badges (WF-09); post-registration booking (WF-01); follow-up naming (WF-08) | Medium–large | Medium (data mapping for encounters and report tracks) |
| **3 — Shared components & UX** | Consistent look and behaviour | `PageShell`, `FilterBar`, `DataTable`, `PrintSheet`, `StatusBadge`, `PaymentDialog` everywhere (OV-14, OV-15, UX-03…UX-07, UX-11, UX-12); type scale and colour tokens (UX-01, UX-02); responsive fixes (UX-08) | Medium | Low |
| **4 — API readiness** | Swap the browser store for a backend without touching pages | Services for all writes (DS-01); resource hooks with React Query (DS-02); mock adapter isolation (DS-06); file upload contract (DS-08); numbering via service (DS-07); split types into DTOs (DS-10); permission matrix contract (DS-09); remaining option lists to master data (DS-03) | Large | Medium |
| **5 — Polish** | Language and accessibility | i18n scope (UX-09); remove fake delays (UX-10); accessibility pass; final responsive check at 390 / 768 / 1280 px | Small–medium | Low |

Each phase ends with a type check, a production build and browser tests of the affected flows. No existing data is deleted; replaced modules keep their data read-only until migrated.

---

## 11. Decisions needed before implementation

1. **Encounter model:** is the visit workspace the single encounter, with "Consultation" becoming its doctor-notes section? (Recommended: yes.)
2. **Billing:** one bill per visit (consultation + tests + procedures), or keep a separate test-fee bill? (Recommended: one bill per visit, separate receipts allowed.)
3. **Old test modules:** may the `testOrder` / `testResult` menus and the Test reports page be retired after their data is shown under Investigations? (Recommended: yes, phased.)
4. **Research & Governance:** keep visible for permitted roles, or move to a separate area? (Recommended: collapsed group, role-gated.)
5. **Language scope:** full Bangla for front desk and patient-facing screens only? (Recommended: yes.)
6. **Phase order:** start with Phase 1 (low risk) or Phase 4 (API readiness) if the backend team starts soon?

*Awaiting approval. No implementation will start until the decisions above are confirmed.*
