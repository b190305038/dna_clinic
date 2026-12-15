# Frontend Consolidation — Implementation Plan

This plan implements the approved solutions of [frontend-audit.md](frontend-audit.md). It follows the rules of the brief: no data deleted, routes stay compatible (redirect or read-only legacy view), no fake backend, existing stack and components reused, no drag-and-drop.

Each phase ends with: type check → production build → affected browser tests + regression suite → route check → data-consistency check → screenshots → status update in this file.

## Phase overview

| Phase | Scope | Audit IDs | Data change | Risk |
|---|---|---|---|---|
| **1 — Navigation & safe consolidation** | New menu hierarchy; Investigations as the single test entry (old test modules read-only); single catalogue editor; Clinic setup as the configuration hub (`/team`, `/roles` stay, redirects); Queue + Nurse view under one menu; Analytics rename; Research & governance collapsed; hardcoded `u_owner` fixed | OV-01 (step 1), OV-02, OV-04 (navigation), OV-07 (navigation), OV-18, DS-04, § 5 menu | None | Low |
| **2 — Encounter & clinical workflow** | Encounter page = visit workspace with nurse entry, vitals, intake + body map, doctor notes (consultation becomes a section), prescription link; single vitals source; diagnosis entered once; "Patient brought reports" as an Investigations order action | OV-06, OV-09, OV-17, WF-02, WF-06, WF-07, OV-01 (step 2), WF-04 | Consultation and intake linked to the visit; report tracks mapped to order items | Medium |
| **3 — Billing & Review inbox** | Billing & invoices (one list, tabs); one `PaymentDialog`; checkout per visit (consultation + tests + procedures); Review inbox (clinical records · diagnostic reports · patient-brought reports); queue badges (fee due, report ready) | OV-03, UX-05, WF-03, OV-10, WF-05, WF-09 | Test lines added to the visit bill | Medium |
| **4 — Patient profile** | 6 tabs: Overview · Encounters & Prescriptions · Investigations · History · Files · Billing; consent & portal in the header; history merges journey / timeline / clinical history; Files merges documents, attachments, reports | OV-05, OV-11, § 9 patient items | None | Low |
| **5 — Shared components & responsive UI** | `PageShell`, `FilterBar`, `DataTable`, `RecordDrawer`, `FormPage`, `PrintSheet`, `StatusBadge`; type-scale and colour tokens; loading / empty / error states; responsive fixes; 390 / 768 / 1280 px checks | UX-01…UX-12, OV-12, OV-14, OV-15, OV-16 | None | Low |
| **6 — API-ready architecture** | Domain services for every write (no direct store writes in pages); resource hooks on React Query; mock adapter (browser demo data) behind an API adapter contract; file upload contract; numbering behind services; types split into DTOs; permission-matrix contract | DS-01, DS-02, DS-05…DS-10, DS-03 | Storage stays the same (adapter wraps it) | Medium |
| **7 — Accessibility & final QA** | Keyboard / screen-reader pass, contrast, focus order; full regression; final reports (functional, responsive, risks) | UX-09, UX-10 + QA | None | Low |

## Phase 1 — detailed tasks

1. **Sidebar** (`components/Layout.tsx`), new hierarchy:
   - **Home:** Dashboard · Notifications · Tasks · My clinical reviews
   - **Front desk:** New visit · Queue ▸ (Live board · Nurse view) · Appointments · Patients · Recall list
   - **Clinical:** Prescriptions · Investigations ▸ (Dashboard · Orders · Results · Diagnostic desk · Report review · Patient-brought reports · Baseline · Lab follow-up) · Consultations · Intake forms · Diagnoses · Referrals · Care plans ▸ · Patient journey · Documents · Drug catalog · Templates
   - **Departments:** department menus (old "Test results" link removed; "Manage departments" opens Clinic setup)
   - **Billing:** Invoices · Billing · Accounts · Inventory (merged in Phase 3)
   - **Analytics & messages:** Analytics (was Reports) · Messages
   - **Research & governance:** one group, collapsed by default
   - **Administration:** Clinic setup · Settings · Audit log · Doctor profile
2. **Old test modules** (`testOrder`, `testResult`): removed from menus and department menus; their pages become **read-only legacy views** with a banner linking to Investigations (no new or edit; data kept and still visible).
3. **Single catalogue editor:** the Drug catalog → Investigations tab becomes read-only with a link to Clinic setup → Diagnostic test setup. The Investigation Master stays reachable from Clinic setup and its own URL.
4. **Configuration hub:** "Team, clinic & departments" and "Roles & permissions" leave the menu (both are in Clinic setup). `/team` and `/roles` keep working; `/team?tab=departments` deep links still work.
5. **Queue + nurse view:** a single Queue menu with Live board and Nurse view (`/nurse-station` unchanged).
6. **Rename:** Reports → Analytics (menu, page title, command palette). The URL `/reports` stays.
7. **DS-04:** remove hardcoded `u_owner` (patient summary print, new bill, document form, booking default, template sample); use the current user, the visit doctor or the first active doctor.
8. **Checks:** type check, build, navigation test (every menu link opens, old URLs still work, legacy pages are read-only), regression suite, before/after screenshots at 1280 / 768 / 390 px.

## Status

| Phase | Status | Notes |
|---|---|---|
| 1 | **Done** | See Phase 1 report |
| 2 | **Done** | See Phase 2 report |
| 3 | **Done** | See Phase 3 report |
| 4 | **Done — awaiting review** | See Phase 4 report |
| 5–7 | Not started | Start after Phase 4 approval |

## Phase 1 report

### Completed audit issues

| ID | What changed | Files |
|---|---|---|
| § 5 menu | New hierarchy: Overview · Front desk · Clinical · Departments · Billing · Analytics & messages · Research & governance (collapsed by default) · Administration. 42 top-level entries for the owner (was 49); parents group related pages. | `components/Layout.tsx` |
| OV-01 (step 1) | Investigations is the single test entry: Patient-brought reports (old "Test reports") moved under Investigations. Test orders / Test results are **read-only legacy views** (banner + link; no new, edit or archive; 15 + 15 existing entries still visible); removed from menus and department menus. | `Layout.tsx`, `lib/kinds.ts` (`legacy`), `components/records.tsx` |
| OV-02 | Drug catalog → Investigations tab is read-only and links to Clinic setup → Diagnostic test setup. Investigation Master removed from the Investigations menu (in Clinic setup; URL still works). | `pages/Library.tsx`, `Layout.tsx` |
| OV-04 (navigation) | "Team" and "Roles" leave the menu for admins (both are in Clinic setup); a Team entry remains for roles that manage the team without full settings rights. "Manage departments" opens Clinic setup. `/team`, `/roles`, `/team?tab=departments` still work. | `Layout.tsx` |
| OV-07 (navigation) | Queue ▸ Live board · Nurse view (one menu entry; nurses without queue rights still see Nurse station). | `Layout.tsx` |
| OV-18 | Research and Governance merged into one collapsed group. | `Layout.tsx` |
| WF-08 (part) | "Follow-up recall" → "Recall list"; investigation "Follow-up" → "Lab follow-up". | `Layout.tsx` |
| Rename | Reports → **Analytics** (menu, page title, search palette); URL unchanged. | `Layout.tsx`, `pages/Reports.tsx` |
| DS-04 | Hardcoded `u_owner` removed from all 5 screens (new bill, document form, patient summary print, template sample, booking default). New helper `defaultDoctorId()`: signed-in doctor → patient's latest visit doctor → first active doctor. | `lib/people.ts`, `Billing.tsx`, `Documents.tsx`, `PatientDetail.tsx`, `Templates.tsx`, `components/forms.tsx` |

### Tests

| Check | Result |
|---|---|
| TypeScript (`tsc -b`) | Pass |
| Production build | Pass |
| Navigation: every sidebar link for 8 roles (owner, doctor, nurse, receptionist, accountant, lab, physiologist, cashier) | 0 broken, 0 "no access" |
| Old URLs (16, incl. `/test-reports`, `/test-orders`, `/test-results`, `/team`, `/roles`, `/reports`, `/library`, `/diagnostics`, `/care-plans`, `/audit`) | All open (redirects unchanged) |
| Legacy pages read-only, data kept | Pass (banner, no create/edit, rows visible) |
| Regression suite (13 scripts: queue, visit, intake, popup, investigations, diagnostics, migrations, departments, scroll, full smoke of all pages) | 0 errors |
| Data consistency | No data was written or migrated in Phase 1 |

### Screenshots

`docs/screenshots/phase1/` — `before-*` and `after-*`: sidebars (owner, nurse, reception), Investigations at 1280 / 768 / 390 px, legacy test-results page, drug catalog.

### Outstanding / notes

- Invoices and Billing are still two pages (merged in Phase 3).
- My clinical reviews and Report review are still separate (Review inbox in Phase 3).
- Settings → Clinic tab still exists next to Clinic setup (moved in Phase 4/5 when Settings is split into personal vs clinic).
- Legacy record types can still be enabled as department modules in Clinic setup; they open read-only.

## Phase 2 report — Encounter & clinical workflow

### Completed audit issues

| ID | What changed | Files |
|---|---|---|
| OV-06, WF-02 | The visit page is now the **Encounter** (breadcrumb "Encounter N-05"). New **Doctor notes** section saves the visit's consultation record (one per visit, linked by visit). Complaints, history and examination are taken from the nurse entry — not typed again. Consultation pages show "Part of the encounter … — Open encounter". | `store/encounter.ts` (new), `pages/Visit.tsx`, `pages/clinical/ConsultationDetail.tsx` |
| WF-07 | Diagnosis entered once: the nurse entry's provisional diagnosis pre-fills the prescription (as before) and, on saving doctor notes, can be added to the patient's diagnosis list once (ICD code looked up in the catalogue; no duplicates on later saves). | `store/encounter.ts` |
| OV-09 | **Single vitals source:** the vitals dialog (patient page, queue) now writes into the open visit's nurse entry (which keeps the vitals log in step); outside a visit it logs a standalone reading. | `store/encounter.ts` (`recordVitals`), `components/forms.tsx` |
| Encounter links | New **Orders & reports** section (this visit's orders with result and fee status, *Order tests* pre-filled with patient and visit, *Patient brought reports*) and an **Encounter summary** panel (nurse entry → intake & body map → doctor notes → prescription → tests → consultation fee, each linked). | `pages/Visit.tsx` |
| OV-01 (step 2), WF-04 | *Patient brought reports* is an action on the investigation order (for orders from a prescription with pending tests) and in the encounter; the tracker page is renamed **Patient-brought reports** and links each row to its order. | `pages/investigations/Orders.tsx`, `pages/TestReports.tsx` |
| OV-17 | Patient page body map lists maps from intake forms **and consultations** (picker shows the source; view/edit opens the right record). | `pages/PatientDetail.tsx` |

### Defect found and fixed during testing

**Local vs UTC date.** 13 places used `new Date().toISOString().slice(0, 10)` (the UTC date). Between 00:00 and 06:00 in Bangladesh (UTC+6) that is *yesterday*. Affected: nurse badge in the menu, investigation dashboard date range, recall "this week", prescription editor, patient "next appointment", department due dates, invoice due date, portal booking horizon, report-track due dates, diagnostic serial date, investigation demo dates and export file names. All now use the local date (`isoDay`, `dayOffset` in `lib/utils.ts`).

### Not changed (by decision)

- **WF-06 (partly):** the intake form stays a full page (an earlier explicit request). The encounter links to it and returns to the encounter after saving; the body map can still be edited in its full-screen editor.

### Tests

| Check | Result |
|---|---|
| TypeScript, production build | Pass |
| Phase 2 test (`enc`): vitals dialog → nurse entry; doctor notes → consultation + diagnosis (no duplicates on re-save); summary links; consultation → encounter link; order tests pre-fill; patient-brought reports from the order; tracker → order links; body map from consultations; 768 / 390 px without horizontal overflow | 0 errors |
| Regression suite (14 scripts incl. full smoke of all pages, diagnostics workflow, investigations, queue, visit, intake, migrations) | 0 errors (test scripts were also corrected to use the local date) |
| Data consistency | No existing data changed; new consultation / diagnosis records are linked to the visit |

### Screenshots

`docs/screenshots/phase2/`: encounter at 1280 px (top: summary panel; bottom: doctor notes and orders), 768 px and 390 px.

### Outstanding / notes

- Demo data: today's seeded visits carry clock times later in the day; just after midnight they appear "in the future". This is a demo-data artefact only.
- Checkout per visit (consultation + tests in one bill) and the Review inbox follow in Phase 3.

## Phase 3 report — Billing & Review inbox

### Completed audit issues

| ID | What changed | Files |
|---|---|---|
| OV-03 | **Billing & invoices** is one page (`/billing`): Checkout · Bills · Invoices · Due list · Transactions · Fee settings. `/invoices` redirects to its tab; the menu has one "Billing & invoices" entry. | `pages/Billing.tsx`, `pages/Finance.tsx` (embedded mode), `App.tsx`, `Layout.tsx` |
| UX-05 | **One payment dialog** for every bill. Serial / token issue moved into the payment action itself, so diagnostic tests get their token whichever screen takes the payment. The diagnostic desk's own payment modal is removed. | `components/forms.tsx`, `store/actions.ts`, `pages/investigations/Diagnostics.tsx` |
| WF-03 | **Checkout per visit:** consultation fee + test fees of the visit's orders + procedures (from Clinic setup, with default fees) on **one bill**, one payment. Available from the encounter summary, the queue card, the Billing Checkout tab and the order page ("Checkout visit"). Orders without a visit still get their own bill. Bill lines record their kind and the order item they bill. | `store/billing.ts` (new), `components/Checkout.tsx` (new), `store/diagnostics.ts`, `store/types.ts` |
| OV-10, WF-04 | **Review inbox** (`/reviews`): Clinical records & AI drafts · Diagnostic reports · Patient-brought reports, with counts; menu badge = all pending. `/my-clinical-reviews` and `/investigations/review?item=…` redirect (notification links still open the exact report). | `pages/ReviewInbox.tsx` (new), `lib/reviews.ts`, `pages/Work.tsx`, `pages/investigations/Diagnostics.tsx` (embedded modes), `App.tsx`, `Layout.tsx` |
| WF-09 | **Queue badges:** "Fee due: tests" (unbilled test fees) and "Report ready"; the card menu offers "Checkout (fees & tests)" and "Open encounter". | `pages/Queue.tsx` |
| WF-05 | "Review & prescribe" opens the prescription on the order's visit, or the patient's open visit today. | `pages/investigations/Diagnostics.tsx` |

### Tests

| Check | Result |
|---|---|
| TypeScript, production build | Pass |
| Phase 3 test (`p3`): order tests on a visit → queue shows "Fee due: tests" → Billing Checkout lists the visit → checkout dialog shows consultation + 2 test lines + added procedure → one payment of ৳4,800 → **1 bill** (consultation, tests, procedure), order linked to it, **no separate test bill**, USG token issued → queue shows "Paid"; `/invoices` → Invoices tab (single header); Review inbox tabs and counts; old review URLs redirect (incl. `?item=` opening the report); role access (nurse, cashier, physiologist, lab); 390 / 768 px without horizontal overflow | 0 errors |
| Regression suite (14 scripts incl. full smoke, diagnostics workflow end to end) | 0 errors (the diagnostics test was updated: a visit-linked order is now paid through "Checkout visit") |
| Data consistency | No existing data changed; new test fees go on the visit bill; earlier separate test bills still display and work |

### Screenshots

`docs/screenshots/phase3/`: checkout dialog, Billing → Invoices tab, Review inbox, Billing at 390 px.

### Outstanding / notes

- Refunds after cancelling a paid test are still manual (Accounts) — unchanged behaviour.
- The Checkout tab also lists today's completed visits whose test orders were never billed (demo data contains several) — intended, so nothing stays uncollected.

## Phase 4 report — Patient profile

### Completed audit issues

| ID | What changed | Files |
|---|---|---|
| OV-05 | The patient page has **6 tabs**: Overview · Encounters & Prescriptions · Investigations · History · Files · Billing (it had 11). Related views became sub-tabs: Encounters & Prescriptions = Encounters / Prescriptions / Clinical records; History = Timeline / Vitals & trends / Clinical history / Journey. | `pages/PatientDetail.tsx` |
| OV-11 | **Files** is one list: documents, attachments and investigation reports, with a type filter (All · Documents · Reports · Imaging · Other) and an Upload button. Investigation reports can be opened here but not deleted (they belong to the order). | `pages/PatientDetail.tsx` (`FilesTab`) |
| § 9 header | One **summary line** (visits • prescriptions • next visit • dues) replaces the "At a glance" block. **Consent & portal** is a header button that opens a dialog. Less common actions are in a **More** menu: edit patient, new certificate / letter, print / PDF summary, and Export JSON (admins only). | `pages/PatientDetail.tsx` |
| § 9 overview | New **Open items** card: pending tests, outside reports still awaited, unfinished prescriptions, dues, next visit. Each item links to where it is handled. Latest vitals has a "Trends" link. | `pages/PatientDetail.tsx` (`OpenItems`) |
| § 9 encounters | New **Encounters** list: each visit shows whether it has a nurse entry, doctor notes, a prescription and tests, plus its status. A row opens the encounter page. | `pages/PatientDetail.tsx` (`EncountersList`) |
| § 9 billing | The patient's Billing tab has a **Checkout** button for today's visits (the same checkout dialog as Phase 3). | `pages/PatientDetail.tsx` (`BillingTab`), `components/Checkout.tsx` |
| Compatibility | Old links with `?tab=` still open the right place: journey, timeline, emr, vitals, rx, clinical, docs, files. `?tab=consent` opens the consent dialog. | `pages/PatientDetail.tsx` (`LEGACY_TAB`) |

### Tests

| Check | Result |
|---|---|
| TypeScript, production build | Pass |
| Phase 4 test (`p4`): the 6 tabs appear. The header summary shows "8 visits • 8 prescriptions • next visit 16 Dec • no dues". Open items links work. The consent dialog toggles SMS consent. In the More menu the owner sees Print and Export JSON; the receptionist does not see Export JSON. Encounter sub-tab counts are 14 encounters, 8 prescriptions and 15 clinical records, and a row opens `/visits/ap216`. All old `?tab=` values open the right place. Uploading a file adds a row (1 → 2), there is no drag-and-drop zone, and the type filters work. The Billing tab checkout dialog opens. At 768 and 390 px there is no horizontal overflow. | 0 errors |
| Regression suite (16 scripts, including the full smoke test of all pages, the diagnostics workflow and the Phase 2 and 3 tests) | 0 errors. One test (`popup`) was updated because the intake popup is now reached through Encounters & Prescriptions → Clinical records instead of the old "Clinical records" tab. |
| Data consistency | No data was changed or migrated. All existing documents, attachments and reports appear in Files. |

### Screenshots

`docs/screenshots/phase4/`: overview at 1280 px, encounters, files, overview at 768 px and at 390 px.

### Outstanding / notes

- The old drag-and-drop upload area on the Files tab was removed, following brief rule 9. Upload is button-only.
- Export JSON stays in the patient's More menu, visible only to admins (settings.manage / audit.view), and was not moved to Settings. A per-patient export belongs with the patient.
- Settings → Clinic still sits next to Clinic setup. It is handled with the shared components in Phase 5.
