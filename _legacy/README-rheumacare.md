# RheumaCare — Clinic Management mockup (React)

A **frontend-only**, fully clickable copy of the RheumaCare clinic app. The screens, components and styles are the original app's own source, so the design is identical. Every menu and page works.

It needs no backend, API, database or login. Instead, `src/mock/` intercepts every `/api/*` request in the browser and answers it from demo data kept in `localStorage`. Anything you create, edit or delete is saved and is still there after a reload.

## Stack
React 19 · TypeScript · Vite 7 · Tailwind CSS 4 · Radix UI (shadcn) · TanStack Query · wouter · recharts · lucide-react · date-fns

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static build in dist/, can be hosted on any static host
npm run preview    # serve the build locally
```

To restore the original demo records, open the avatar menu (top right) and choose **Reset demo data**.

## What's included
You are signed in as an administrator with access to every department. You can switch department from the header and switch workspace from the top of the sidebar.

- **Clinical workflow:**
  - patients and patient detail
  - appointments
  - consultations, a 6-step wizard
  - prescriptions: composer, issue, print, revoke
  - diagnoses, test orders and results, referrals
  - task board
  - my clinical reviews
  - the governance screens
- **Rheumatology:**
  - dashboard
  - patient journey
  - documentation
  - intake forms
  - physiotherapy, nutrition, injections
  - drug catalog
- **Oncology:**
  - dashboard
  - cancer profiles and patient detail
  - journey
  - protocols, cycles, toxicities
- **Nephrology:**
  - dashboard and patients
  - renal labs, dialysis
  - vascular access, transplants
  - follow-ups, journey
- **Research:**
  - CFP tracker
  - research datasets, with cohort, variables and CSV export
- **Administration:**
  - invoices, with payments and automatic totals
  - inventory
  - accounts and ledger
  - audit log
  - notifications
  - roles and access
  - settings and staff
  - doctor profile
- **Patient portal** at `/patient`: a demo patient account with consent, appointments, released records and messages. Clinic staff manage it from a patient's *Patient portal access* page.

The demo data is the original project's seed data, plus extra demo records for prescriptions, nephrology, research, roles and audit history. Clinical dates are moved relative to today, so "today's schedule" and upcoming lists always have entries.

## Structure

```
src/
  mock/
    server.ts           fake API: routes, generic REST, localStorage database
    seed-captured.json  the original project's seed data
    extra-seed.ts       additional demo records
    spec.ts, openapi.json  API contract, used to shape any response not handled above
  lib/api-client-react/ generated API hooks (unchanged from the original)
  lib/clerk-mock.tsx    stand-in for sign-in (always signed in)
  pages/, components/   the original screens
```

`openapi.json` is generated from the original project by `npm run spec`, which needs `../rheumatology-workflow-suite` alongside this folder.
