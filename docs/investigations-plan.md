# Patient Investigation Management — integration plan

This plan is for the RxCanvas clinic app (React 19 + TypeScript + Vite). It explains how the spec is mapped onto the existing project before any code is written.

## 1. What the project already has (and is kept)

| Existing piece | Where | How the new module uses it |
|---|---|---|
| Patients, users (doctors), appointments (= visits), roles & permissions, audit log | `src/store` (`patients`, `users`, `appointments`, `roles`, `audit`) | Referenced by id. Patient data is never copied, except a name snapshot used for printing. |
| Investigation list (37 tests: name, category, specimen, preparation, favourite) | `investigations` collection, *Drug catalog → Investigations* tab, prescription editor, templates | **Becomes the master catalogue.** It is extended in place, not duplicated, so the prescription editor and templates keep working. |
| Prescription investigations ("advised tests") | `prescriptions[].data.investigations` | Issuing a prescription with tests creates an **investigation order** (source = prescription) for that visit. A prescription never creates a second order. |
| Test-report tracker (patient brings reports after a visit) | `reportTracks`, `/test-reports` | Unchanged. Results recorded at "Patient brought reports" are also written into the matching open order items. |
| Patient files | `attachments` | Report files are stored here (category `report`/`imaging`), so they also show under *Patient → Attachments*. The new `investigationReports` entries link each file to a patient, visit, order, item and result. |
| Generic record kinds `testOrder` / `testResult` (Diagnostics menu) | `records` | Left untouched (the spec says not to modify existing modules). The new module is the full replacement; the old menu can be retired later. |
| Letterhead, A4 print host | `components/documents.tsx` (`Letterhead`), `components/overlays.tsx` (`printNode`) | Used for every printed sheet. |
| Charts | `recharts` (already a dependency) | Follow-up trend lines. No new dependencies are needed. |

## 2. Architecture note: frontend-only app

The project has **no server**. Data lives in the browser (`localStorage`, key `rxcanvas.db`). Every write already goes through the action layer (`src/store/actions.ts`), which validates input, checks permissions and writes the audit log. The spec's "database / backend API / server-side authorisation" items are mapped as follows:

| Spec | Implemented as |
|---|---|
| Database tables (§15) | Typed collections in `DB` (`src/store/types.ts`), migrated by `repair()` in `src/store/db.ts`. Existing saved data is upgraded in place and nothing is wiped. |
| Backend API + validation | `src/store/investigations.ts`: one function per operation. Each one checks the permission, validates the input, prevents duplicates and writes the audit log. The UI never writes collections directly. |
| Server-side authorisation | Permission checks inside every action, plus route guards and hidden buttons in the UI. These are client-side only. When a real backend is added, the same functions become the API contract. |
| Secure report storage | File type (PDF/JPG/PNG) and size (≤ 2 MB) are validated, and there is a browser storage quota check before saving. Files are stored as data URLs in `attachments`. A real deployment should move them to server storage. |
| Pagination, efficient queries | The existing `Pagination` component, with memoised filtering. |

## 3. Data model (spec §15 → collections)

| Spec entity | Collection / field |
|---|---|
| investigation_categories | `investigationCategories` {id, name, order, active, custom} — the 17 spec categories, plus custom ones. |
| investigation_master | `investigations` (extended): `code` (INV-0001), name, category, `subcategory`, `type` (laboratory / imaging / procedure / other), `resultType` (numeric / text / posneg / report / structured), `unit`, `refLow`, `refHigh`, `refText`, `parameters[]` (structured tests), `description`, `active`, `sampleRequired`, `aliases[]`, plus the existing specimen / preparation / favourite / usage. |
| patient_investigation_orders + order_items | `invOrders` {id, ref ORD-…, patientId, doctorId, appointmentId, prescriptionId, date, priority, clinicalNotes, instructions, status, source, items[]}. Items are embedded: {id, investigationId, name, category, custom, instructions, status, sampleCollectedAt/By, resultId}. |
| patient_investigation_results + result_parameters | `invResults` {id, patientId, investigationId, name, context (order / baseline / followup), orderId, itemId, followupId, appointmentId, date, resultType, value, unit, refLow/High/Text, flag, interpretation, parameters[], reportIds[], remarks, enteredBy/At, history[]}. Structured parameters are embedded. Corrections append the previous version to `history`, so the original is kept. |
| patient_baseline_investigations | `invResults` with `context = 'baseline'` (one baseline form saves many results). |
| patient_followup_visits + followup_investigations | `invFollowups` {id, patientId, date, time, doctorId, appointmentId, medicationChanges, events, pgaDai, values: {investigationId → {value, flag, remark}}, reportIds[], remarks}. |
| investigation_reports | `invReports` {id, patientId, attachmentId, orderId, itemId, resultId, followupId, appointmentId, title, reportDate, description, remarks, uploadedBy/At}. |
| investigation_audit_logs | The existing `audit` collection (entity `investigation`, `invOrder`, `invResult`, …), plus per-result `history`. |

Order status: Draft → Ordered → Sample collection pending → Sample collected → Processing. **Partially completed** and **Completed** are set automatically from the item results. Cancelled requires a reason. Sample statuses only apply to items whose catalogue entry has `sampleRequired`.

## 4. Permissions (spec §12) — added to the existing role system

| New permission | Owner/Admin | Doctor | Nurse | Assistant / Receptionist | Lab staff (new role) |
|---|---|---|---|---|---|
| `investigations.view` — dashboard, history, results | ✓ | ✓ | ✓ | ✓ | ✓ |
| `investigations.order` — create / cancel orders | ✓ | ✓ | | ✓ | |
| `investigations.status` — order & sample status | ✓ | ✓ | ✓ | ✓ | ✓ |
| `investigations.result` — results, baseline, follow-up values | ✓ | ✓ | ✓ | | ✓ |
| `investigations.reports` — upload / remove reports | ✓ | ✓ | ✓ | ✓ | ✓ |
| `investigations.catalogue` — master & categories | ✓ | | | | |

Existing saved roles receive these permissions through `repair()`. A **Lab / Investigation staff** role and a demo user are added. The permissions appear in *Roles & permissions*, so admins can change them.

## 5. Screens and navigation

New sidebar group **Patient Investigations** (same nav conventions):

| Menu | Route | Content |
|---|---|---|
| Investigation Dashboard | `/investigations` | Stat cards (total, pending, sample pending, reports pending, completed, today's orders); recent orders; recent reports; pending list; patient-wise history; date range and search (name / ID / phone / test) |
| Investigation Orders | `/investigations/orders`, `/new`, `/:id` | List with filters. Order page: patient auto-filled (age, sex, phone, doctor, visit), category navigation, searchable multi-select picker, custom test, per-item instructions, priority, notes. Order detail: status flow, per-item sample status, result entry, reports, print. |
| Baseline Investigations | `/investigations/baseline` | Patient → category → multi-select → date, value/unit/range/flag, attachment, remarks; earlier baselines listed |
| Investigation Results | `/investigations/results` | Work list of ordered items awaiting results; result entry by type (numeric / text / positive-negative / report / structured); save one or all; correction with reason and history |
| Follow-up Investigations | `/investigations/follow-up` (`?patient=`) | Clinical info per visit (time, medication changes, events, PGA / other DAIs); comparison table (Baseline + Visit 1…n, horizontal scroll, flags, change arrows); add visit; per-cell remarks; reports per visit; trend chart; "fill from latest results" |
| Investigation Master | `/investigations/catalogue` | Categories (with custom), search and filter, add / edit / deactivate / delete (only if unused), duplicate prevention (normalised name and code), bulk import (CSV / paste) |

Also:
- *Patient → Investigations* tab: orders, baseline, results, pending, reports, follow-up, with filters (date, category, name, status, doctor).
- Printing (A4, letterhead, signature area): order sheet, baseline sheet, result sheet, follow-up sheet, complete history.

## 6. Catalogue content

The reference documents are **not in the project**. The catalogue is therefore seeded with:
1. the existing 37 tests (re-categorised into the spec's categories);
2. the 37 follow-up tracking parameters in spec §8;
3. a common rheumatology, immunology and general set.

All entries are de-duplicated. Use **Investigation Master → Import** to load the official list (CSV columns: name, category, subcategory, type, resultType, unit, refLow, refHigh, description). Existing names are matched, so there are no duplicates.

## 7. Build order

1. Types, catalogue seed, `repair()` migration (catalogue upgrade, new collections, permissions, Lab role)
2. Action layer `src/store/investigations.ts` (validation, permissions, audit, duplicate checks, status derivation, report storage)
3. Shared components (investigation picker, result input, report upload/preview, status badges, print sheets)
4. Pages: catalogue → orders → results → baseline → follow-up → dashboard
5. Integration: navigation, routes, role UI, patient tab, prescription → order, report check-in → results
6. Type check, build, browser tests per role, regression suite, README

## 8. Acceptance check (spec §16)

Each criterion is covered by a browser test: search/select; multi-test order; baseline; every result type; report upload and view; unlimited follow-ups; comparison; patient history; order printing; permissions per role; patient/visit links; mobile width; existing regression suite still passes.

## 9. Implementation status

Built as planned. Files:
- **Store:** `src/store/types.ts` (types), `src/store/investigations.ts` (actions: permissions, validation, duplicates, audit, status rules, reports), `src/store/seedInvestigations.ts` (categories, catalogue, roles, demo data, migration), with hooks in `src/store/db.ts` (`repair`) and `src/store/actions.ts` (prescription issue, report check-in).
- **Shared logic and UI:** `src/lib/investigations.ts` (flags, ranges, status derivation, follow-up comparison), `src/components/investigations.tsx` (picker, result fields, reports), `src/components/invPrint.tsx` (A4 sheets).
- **Pages:** `src/pages/investigations/*` (Dashboard + patient history, Orders, Results + Baseline, FollowUp, Catalogue).
- **Navigation and access:** routes in `src/App.tsx`, menu in `src/components/Layout.tsx`, permission labels in `src/pages/Team.tsx`, patient tab in `src/pages/PatientDetail.tsx`.

Decisions made during the build:
- Typing in the investigation picker searches **all** categories (the category list is for browsing).
- Text results are only auto-flagged against word references (Nil, Negative, No growth). Doctors can set Normal/Abnormal themselves.
- Change arrows in the follow-up table are shown only for numeric parameters.

Open items:
- Load the official investigation lists (reference documents) with *Import*.
- Confirm reference ranges with the clinic's laboratory.
- Move report files to server storage when a backend is added.
