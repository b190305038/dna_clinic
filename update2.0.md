1. Introduction

1.1 Purpose

This document defines the frontend requirements for RheumaCare, a multi-specialty clinical workflow management application.

It specifies the UI/UX, navigation, pages, components, forms, user interactions, responsive layouts, accessibility, visual consistency, and frontend behavior.

The document is intended for:

Frontend Developers

UI/UX Designers

QA Engineers

Product Managers

Clinical Stakeholders

1.2 Frontend Scope

The frontend application shall provide interfaces for:

Authentication and user onboarding.

Patient registration and patient management.

Appointment scheduling and management.

Clinical documentation and consultations.

Electronic prescriptions.

Drug catalog management.

Exercise manuals, diet charts and injection records.

Rheumatology workflows.

Oncology workflows.

Nephrology workflows.

Tasks and notifications.

Billing, invoices and payments.

Inventory management.

AI clinical assistant.

Research workspace.

Patient portal.

Specialty governance and approval tracking.

User settings, profiles and administrative management.

Clinical dashboards and patient journey visualization.

1.3 Out of Scope

The frontend shall not independently implement:

Backend business logic.

Database operations.

Server-side authorization.

Clinical diagnosis or treatment decisions.

Autonomous AI clinical actions.

Offline clinical data storage.

Direct database access.

Real patient portal activation before approval.

The frontend shall communicate with the backend through the defined REST API contracts.

2. Frontend Architecture

2.1 Technology Stack

Technology

Responsibility

React

Component-based UI

TypeScript

Type safety

Vite

Frontend build tooling

Wouter

Client-side routing

Tailwind CSS

Styling

React Query

Server-state management

Orval

Generated API hooks

Zod

Form and input validation

Lucide Icons

Interface icons

PWA

Installable application experience

2.2 Frontend Structure

The frontend shall maintain a modular architecture.

Major UI areas:

Shared Application Shell

Authentication Layout

Department Layout

Clinical Workflow Components

Patient Management Components

Financial Components

Research Components

Governance Components

Patient Portal Layout

Reusable UI Component Library

2.3 Application Layout

The staff application shall have:

Responsive sidebar navigation.

Top navigation bar.

Page title and breadcrumb.

Main content area.

User profile menu.

Notification access.

Department context.

Consistent page-level action placement.

The sidebar shall display navigation items according to the current user's accessible permissions and departments.

The interface must not rely on frontend navigation guards as a replacement for server authorization.

3. Global UI/UX Requirements

3.1 Design Consistency

All application pages shall follow a consistent design system.

Requirements:

Consistent typography.

Consistent spacing.

Consistent border radius.

Consistent button styles.

Consistent form controls.

Consistent table layouts.

Consistent modal and drawer behavior.

Consistent status badges.

Consistent icon sizing.

Consistent page headers.

Consistent loading, empty and error states.

3.2 Responsive Design

The application shall support:

Desktop screens.

Laptop screens.

Tablet screens.

Mobile-friendly layouts where applicable.

Requirements:

Sidebar shall collapse appropriately on smaller screens.

Tables shall support responsive horizontal scrolling or appropriate alternative layouts.

Forms shall adapt to screen width.

Dialogs shall remain usable on smaller displays.

Primary actions shall remain accessible.

No unintended horizontal overflow.

Content shall not be clipped or overlap.

3.3 Navigation

The application shall provide:

Sidebar navigation.

Active navigation indicators.

Nested navigation for specialty modules.

Breadcrumb navigation.

Page-level navigation.

Back navigation where appropriate.

Permission-aware menu visibility.

3.4 Reusable UI Components

The following components shall be reusable:

Buttons

Input fields

Select fields

Date pickers

Search inputs

Data tables

Pagination

Status badges

Confirmation dialogs

Alert dialogs

Dropdown menus

Tabs

Cards

Drawers

Modals

Tooltips

Toast notifications

Loading skeletons

Empty states

Error states

File upload controls

Timeline components

Patient information cards

Clinical review indicators

3.5 Interaction Requirements

Buttons must have clear labels and functional actions.

Forms must show validation errors.

Destructive actions must require confirmation.

Unsaved changes must be preserved or explicitly discarded.

Duplicate submissions must be prevented at the interface level.

Loading indicators must appear during asynchronous operations.

Success and failure feedback must be visible.

Disabled controls must have understandable states.

Dialogs must not silently save data when closed.

4. Authentication UI

4.1 Required Pages

Public Landing Page

Sign In

Sign Up

Authentication Error

Session Expired

4.2 Requirements

Provide a clean and professional login interface.

Support authentication through the configured identity provider.

Display validation and authentication errors.

Provide appropriate loading states.

Redirect authenticated users to their accessible application area.

Unauthenticated users shall not see protected application screens.

Provide logout functionality through the user menu.

5. Dashboard UI

5.1 Main Dashboard

The dashboard shall display:

Total patients.

Today's appointments.

Completed consultations.

Pending clinical reviews.

Outstanding invoices.

Revenue summary.

Recent activities.

Pending tasks.

Notification summary.

Workflow overview.

5.2 Department Dashboards

Each department shall have its own dashboard.

Rheumatology Dashboard

Patient statistics.

Disease activity overview.

Appointment summary.

Consultation workload.

Pending investigations.

Follow-up overview.

Oncology Dashboard

Oncology patient overview.

Active treatment journeys.

Treatment cycle summary.

Pending pathology and imaging reviews.

Toxicity monitoring overview.

Follow-up schedule.

Nephrology Dashboard

Nephrology patient overview.

Renal laboratory summary.

Dialysis schedule.

Vascular access overview.

Transplant follow-up.

Pending reviews.

6. Patient Management UI

6.1 Patient List

Route: /patients

Required features:

Patient list.

Search functionality.

Active, inactive and archived filters.

Patient count.

Pagination.

Patient registration button.

Patient detail navigation.

Archive action.

6.2 Patient Registration

Required fields:

First name.

Last name.

Date of birth.

Gender.

Phone.

Email.

Address.

Emergency contact.

Blood group.

Allergies.

Referral source.

Notes.

UI requirements:

Required-field indicators.

Inline validation.

Clear error messages.

Focus on the first invalid field.

Submit loading state.

Preserve entered data after failed submission.

Prevent accidental duplicate submissions.

6.3 Patient Details

Route: /patients/:id

The patient details page shall display:

Patient demographics.

Contact information.

Medical information.

Allergies.

Patient status.

Department associations.

Appointment history.

Consultation history.

Prescription history.

Test orders and results.

Referrals.

Care plans.

Billing history.

Cross-specialty clinical timeline.

The interface shall distinguish records by department and encounter.

6.4 Patient Archival

Use the label "Archive" instead of "Delete".

Show a confirmation dialog.

Identify the exact patient being archived.

Display the updated patient status.

Keep archived patients accessible through the archive filter.

7. Appointment Management UI

Route: /appointments

7.1 Appointment List

Display:

Patient name.

Appointment date.

Appointment time.

Department.

Assigned doctor.

Appointment status.

Available actions.

7.2 Appointment Features

Create appointment.

Edit appointment.

View appointment details.

Cancel appointment.

Mark appointment as completed.

Mark appointment as no-show.

Filter appointments by department and status.

Today's appointment view.

7.3 Appointment Dialog

The appointment dialog shall:

Display patient selection.

Provide department selection.

Provide doctor selection.

Include appointment date and time.

Include relevant notes.

Validate required fields.

Warn about unsaved changes.

Different appointments for the same patient on the same day must remain individually identifiable.

8. Clinical Documentation UI

8.1 Consultation Management

Route: /consultations

The consultation interface shall provide:

Patient information.

Encounter information.

Department information.

Doctor information.

Clinical notes.

Consultation history.

Diagnosis section.

Test order section.

Prescription section.

Referral section.

Clinical review status.

8.2 Intake Forms

Route: /intake

Requirements:

Structured patient intake forms.

Symptom collection.

Body-part selection.

Clinical observation fields.

Save and review actions.

Validation feedback.

8.3 Diagnoses

Route: /diagnoses

Display:

Patient.

Department.

Diagnosis details.

Author.

Creation date.

Review status.

Available actions.

8.4 Test Orders

Route: /test-orders

Provide:

Test order list.

Patient selection.

Test name.

Order date.

Ordering doctor.

Status.

Review information.

8.5 Test Results

Route: /test-results

Provide:

Patient details.

Test information.

Result values.

Reference ranges where available.

Result attachments where supported.

Review status.

Reviewer information.

8.6 Referrals

Route: /referrals

Provide:

Referral list.

Patient details.

Referral type.

Destination department or specialist.

Referral reason.

Referral status.

Referral details.

8.7 Clinical Review Interface

All reviewable clinical records shall provide a consistent review interface.

Supported actions:

Approve.

Reject.

Request amendment where supported.

Add review rationale.

View reviewer information.

View review timestamp.

The interface shall clearly distinguish pending and reviewed records.

9. Prescription UI

9.1 Prescription List

Route: /prescriptions

Display:

Prescription ID.

Patient.

Doctor.

Prescription date.

Status.

Available actions.

9.2 Prescription Creation

Provide:

Patient selection.

Drug selection.

Brand name.

Generic name.

Strength.

Dosage form.

Dosage instructions.

Frequency.

Duration.

Additional instructions.

9.3 Prescription Status

Display:

Draft.

Issued.

Cancelled.

9.4 Prescription Preview and Printing

The prescription preview shall provide:

Clinic information.

Doctor's professional information.

Patient information.

Prescription date.

Medicine details.

Dosage instructions.

Doctor's signature area.

Issued prescriptions must display their original stored information.

The print layout shall be clean, professional and optimized for A4 paper.

10. Drug Catalog UI

Route: /drug-catalog

Required features:

Drug list.

Search.

Add drug.

Edit drug.

Deactivate drug.

Brand and generic information.

Strength.

Dosage form.

Disease mapping where supported.

Active/inactive indicators.

11. Care Plan UI

11.1 Exercise Manuals

Route: /exercises

Exercise manual list.

Patient selection.

Exercise instructions.

Exercise details.

Review status.

Create and edit actions.

11.2 Diet Charts

Route: /diets

Diet chart list.

Patient information.

Dietary recommendations.

Meal details.

Review status.

11.3 Injection Records

Route: /injections

Patient information.

Injection details.

Administration date.

Administering staff.

Notes.

Review status.

12. Rheumatology UI

The Rheumatology workspace shall provide:

Rheumatology dashboard.

Consultations.

Intake forms.

Diagnoses.

Test orders.

Test results.

Referrals.

Exercise manuals.

Diet charts.

Injection records.

Patient journey.

Clinical documentation.

12.1 Patient Journey

Route: /journey

The interface shall visually organize:

Registration.

Appointments.

Intake.

Consultations.

Diagnoses.

Investigations.

Prescriptions.

Referrals.

Follow-ups.

Care plans.

The timeline shall clearly display completed, pending and upcoming workflow stages.

13. Oncology UI

13.1 Oncology Dashboard

Route: /oncology

Display:

Oncology patient statistics.

Active cancer journeys.

Treatment protocols.

Treatment cycles.

Pending reviews.

Follow-up summary.

13.2 Oncology Patient Management

Routes:

/oncology/patients

/oncology/patients/:id

Provide:

Oncology patient profiles.

Cancer journey information.

Pathology reports.

Imaging reports.

Biomarkers.

Response assessments.

Treatment history.

13.3 Treatment Protocols

Route: /oncology/protocols

Provide:

Protocol list.

Protocol details.

Treatment information.

Review status.

13.4 Treatment Cycles

Route: /oncology/cycles

Provide:

Patient.

Protocol.

Cycle number.

Treatment date.

Cycle status.

Related clinical records.

13.5 Toxicity Management

Route: /oncology/toxicities

Provide:

Patient information.

Toxicity details.

Assessment information.

Severity display.

Review status.

13.6 Oncology Journey

Route: /oncology/journey

Display the patient's oncology workflow as a chronological timeline.

The UI shall never independently calculate or apply cancer staging, treatment changes or clinical decisions.

14. Nephrology UI

14.1 Nephrology Dashboard

Route: /nephrology

Display:

Patient statistics.

Renal laboratory overview.

Dialysis schedule.

Vascular access information.

Transplant follow-ups.

Pending reviews.

14.2 Nephrology Pages

/nephrology/patients

/nephrology/labs

/nephrology/dialysis

/nephrology/access

/nephrology/transplants

/nephrology/followups

/nephrology/journey

14.3 Required UI Features

Patient Profiles

Display nephrology-specific patient information.

Renal Labs

Display laboratory records, values, reference ranges and review status.

Dialysis

Display dialysis sessions, dates, relevant records and review information.

Vascular Access

Display access type, details and related records.

Transplant

Display transplant history and follow-up records.

Follow-ups

Display scheduled and completed nephrology follow-ups.

The interface shall never autonomously change dialysis prescriptions or treatment decisions.

15. Tasks and Notifications UI

15.1 Tasks

Route: /tasks

Required features:

Task list.

Create task.

Assign task.

Update task.

Close task.

Task status.

Priority.

Due date.

Assigned user.

Pipeline/board view.

15.2 Notifications

Route: /notifications

Required features:

Notification list.

Unread count.

Mark as read.

Mark all as read.

Notification timestamp.

Relevant page navigation.

15.3 Clinical Reviews

Route: /my-clinical-reviews

Display all records awaiting the current user's review, subject to accessible permissions and department scope.

16. Billing and Financial UI

16.1 Invoice Management

Route: /invoices

Display:

Invoice number.

Patient.

Invoice date.

Total amount.

Paid amount.

Outstanding amount.

Invoice status.

Required features:

Create invoice.

Edit draft invoice.

View invoice.

Print invoice.

Record payment.

View payment history.

Filter by invoice status.

16.2 Invoice Status

Draft.

Sent.

Paid.

Partial.

Overdue.

Cancelled.

16.3 Accounts

Route: /accounts

Provide:

Account list.

Account details.

Balance information.

Account transactions.

Financial summaries.

16.4 Transactions

Provide:

Transaction list.

Transaction type.

Amount.

Date.

Account.

Description.

16.5 Ledger Exceptions

The interface shall display invoice and ledger mismatches.

Requirements:

Clear exception indicators.

Relevant invoice details.

Related ledger entries.

Exception status.

The frontend shall not automatically generate balancing entries.

17. Inventory UI

Route: /inventory

Required features:

Inventory list.

Add item.

Edit item.

View item.

Remove item.

Search and filter.

Stock quantity.

Low-stock indicator.

The interface shall provide clear visual feedback for low-stock items.

18. AI Clinical Assistant UI

18.1 Assistant Availability

A shared AI assistant shall be accessible within clinical workflows.

Requirements:

Initially collapsed interface.

Expandable assistant panel.

Context-aware workflow display.

Clear patient and encounter context.

Doctor-only generation controls according to permissions.

18.2 Supported Outputs

Clinical suggestions.

Workflow suggestions.

E-prescription drafts.

18.3 AI Response Interface

Every generated response shall display:

AI provider.

Model information.

Generated content.

Workflow context.

Missing-information warnings.

Safety warnings.

Clinician verification notice.

Review status.

18.4 Review Actions

Provide:

Approve.

Reject.

Amend.

Add rationale.

View history.

The interface shall clearly communicate that AI output is advisory only.

No AI-generated content shall automatically become an approved diagnosis, prescription, treatment or clinical decision.

19. Research Workspace UI

19.1 Research Dashboard

Route: /research/datasets

Display:

Research projects.

Project status.

Protocol information.

Investigator.

Cohort summary.

Data collection progress.

Pending validation.

19.2 Research Projects

Provide:

Create project.

View project.

Edit project.

Protocol version.

Project purpose.

Eligibility criteria.

Investigator details.

Approval references.

19.3 Research Variables

Provide:

Variable name.

Definition.

Data type.

Source information.

Validation rules.

19.4 Cohorts

Provide:

Cohort list.

Patient information according to permissions.

Human review status.

Enrollment information.

19.5 Case Report Forms

Route: /consultations/:id/research-crf

Provide:

Structured CRF fields.

Data entry.

Validation feedback.

Save functionality.

Project association.

19.6 Research Exports

Provide:

Export interface.

De-identification indicator.

Export preview.

Permission-based identifiable export controls.

Export confirmation.

Audit status feedback.

19.7 CFP Tracker

Route: /research/cfp

Provide:

Call for Papers list.

Submission information.

Deadlines.

Status.

Dashboard summary.

20. Patient Portal UI

Route: /patient/

The patient portal shall have a separate interface from the staff application.

20.1 Patient Portal Dashboard

Display:

Patient profile.

Released medical records.

Appointments.

Prescriptions.

Clinical documents.

Notifications.

Messages.

20.2 Portal Features

Patient sign-in.

Caregiver access where authorized.

View released records.

View prescriptions.

View appointments.

Manage consent.

Send messages.

Receive staff replies.

Revoke access grants where applicable.

20.3 Privacy UI Requirements

Clearly distinguish released and unreleased records.

Never expose internal clinical drafts.

Display consent status.

Display access status.

Show appropriate privacy messages.

No offline clinical writes or queued messages.

Real patient access must remain locked until the required institutional approvals and witnessed UAT are completed.

21. Specialty Governance UI

21.1 Specialty Platform

Route: /specialty-platform

Provide:

Department catalog.

Specialty list.

Specialty details.

Workflow pack information.

Engineering readiness.

Approval status.

Evidence records.

Acceptance runs.

Demo-UAT records.

21.2 Specialty Detail

Route: /specialty-platform/:department

Display:

Specialty information.

Current development state.

Evidence checklist.

Technical readiness.

Owner approval status.

Clinical approval status.

Privacy approval status.

UAT status.

Release readiness.

21.3 Governance Readiness

Route: /governance-readiness

Display:

Specialty-wise readiness.

Pending approval gates.

Completed gates.

Blocked capabilities.

Required evidence.

21.4 Governance Meetings

Route: /governance-meeting

Provide:

Meeting sessions.

Decisions.

Decision versions.

Action items.

Comments.

Meeting status.

21.5 Governance Authority

Route: /governance-authority

Provide:

Institutional authority records.

Owner information.

Role and scope.

Effective period.

Verification status.

21.6 Owner Decisions

Provide:

Owner nomination.

Eligibility status.

Assignment information.

Response interface.

Approval/rejection.

Evidence submission.

Comments.

The UI must never fabricate institutional authority or approval status.

22. Settings and Profile UI

22.1 Settings

Route: /settings

Provide:

Clinic information.

Staff settings.

Department settings.

General preferences.

Relevant configuration interfaces.

22.2 User Management

Route: /settings or applicable user-management route.

Provide:

User list.

User details.

Create user.

Edit user.

Role assignment.

Department assignment.

User status.

22.3 Roles and Permissions

Route: /roles

Provide:

Role list.

Create role.

Edit role.

Permission selection.

System-role indicators.

Role details.

System roles shall be visibly protected from deletion.

22.4 Doctor Profile

Route: /doctor-profile

Provide:

Doctor name.

Professional qualifications.

Registration information.

Chamber details.

Contact information.

Profile editing.

Changes to doctor information must not alter previously issued prescription previews.

22.5 Audit Logs

Route: /audit-logs

Provide:

Audit event list.

User information.

Action.

Resource.

Timestamp.

Severity.

Filters.

Summary statistics.

Before/after change visualization where permitted.