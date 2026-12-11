# suga.health Care Coordinator Portal — Integration Guide

All reading, writing, validation, and IST/India (`+91`) normalization for the Care Coordinator Portal live in a **single module**:
- File: `coordinator-data.js`
- Global namespace: `window.SugaCoordinatorStore`

Teammates building the **Patient**, **Doctor**, and **Pharmacy** pages can connect to this module directly during local prototyping, or replace the `localStorage` / `sessionStorage` backing inside `coordinator-data.js` with shared REST/Database calls without changing any UI code in `index.html` (`coordinator.html` redirects to `index.html`).

---

## 1. Storage Keys

| Key | Storage | Purpose |
| :--- | :--- | :--- |
| `suga_coord_db_v4` | `localStorage` | Single JSON store containing `profile`, `patients`, `tasks`, `templates`, `consultations`, `escalations`, `timeline`, `reminderConfig`, `reminders`. |
| `suga_coord_auth_persist_v4` | `localStorage` | Persisted login session when `"Keep me signed in"` is checked. |
| `suga_coord_auth_session_v4` | `sessionStorage` | Tab-scoped session when `"Keep me signed in"` is unchecked. |

---

## 2. Exact Status Values

### Order Status (`patient.orderStatus` — Read-Only on Coordinator Page)
Updated only by Pharmacy / System (or via the `TEST ONLY` Test events panel):
- `awaiting_payment`
- `paid`
- `verifying`
- `packed`
- `shipped`
- `delivered`
- `on_hold`
- `cancelled`

### Intake Status (`patient.intakeStatus`)
- `pending_review`
- `info_requested`
- `ready_for_doctor` (disabled until required patient details and all 3 `intake` flags are complete)

### Consultation Status (`consultation.status`)
- `booked`
- `rescheduled`
- `cancelled`

### Escalation Status (`escalation.status`) & Urgency (`escalation.urgency`)
- Status values: `open`, `acknowledged`, `closed`
  - **Rule:** Only the Doctor (simulated via Test events panel with `{ fromTestEvent: true }`) may transition `open` → `acknowledged`.
- Urgency values: `normal`, `high`, `urgent`

### Side-Effect Check-In Severity (`severity`)
- `none`, `mild`, `moderate`, `serious`
  - **Rule:** `serious` automatically creates an `urgent` (`open`) escalation and surfaces: `"advise the patient to seek emergency care now"`.

---

## 3. Data Schemas & Field Names

### Patient (`patients[]`)
```json
{
  "id": "pt_101",
  "name": "Aarav Mehta (Sample)",
  "phone": "",
  "cond": "Weight Loss",
  "note": "Coordinator note in IST",
  "contacted": true,
  "archived": false,
  "intakeStatus": "ready_for_doctor",
  "intakeNote": "All baseline onboarding details verified.",
  "intake": {
    "identityVerified": true,
    "consentRecorded": true,
    "questionnaireComplete": true
  },
  "orderId": "ORD-9001",
  "orderStatus": "delivered",
  "deliveredDate": "2026-12-06",
  "createdAt": 1796900000000,
  "updatedAt": 1796900000000
}
```
> Note: Sample patients start with `phone: ""` (no made-up phone numbers). Coordinators enter Indian mobile numbers (`+91 XXXXX XXXXX`) manually via Add/Edit Patient. Patients are never permanently deleted — only `archived: true` / `archived: false` (Archive & Restore) is supported.

### Consultation (`consultations[]`)
```json
{
  "id": "cns_401",
  "patientId": "pt_101",
  "patientName": "Aarav Mehta (Sample)",
  "doctorId": "doc_1",
  "doctorName": "Dr. Siddharth Verma (Sample)",
  "date": "2026-12-12",
  "slotIST": "10:30 AM IST",
  "status": "booked",
  "notes": "Scheduled follow-up consultation",
  "createdAt": 1796900000000,
  "updatedAt": 1796900000000
}
```

### Escalation (`escalations[]`)
```json
{
  "id": "esc_501",
  "patientId": "pt_103",
  "patientName": "Rohan Kulkarni (Sample)",
  "urgency": "normal",
  "reason": "Patient requested doctor callback regarding schedule timing.",
  "status": "open",
  "source": "coordinator",
  "createdAt": 1796900000000,
  "acknowledgedAt": null,
  "closedAt": null
}
```

### Post-Delivery Reminder Config & Items (`reminderConfig`, `reminders[]`)
```json
{
  "reminderConfig": {
    "daysAfterDelivery": [3, 14, 30]
  },
  "reminders": [
    {
      "id": "rem_ORD-9001_3",
      "patientId": "pt_101",
      "patientName": "Aarav Mehta (Sample)",
      "orderId": "ORD-9001",
      "dayOffset": 3,
      "deliveredDate": "2026-12-06",
      "dueDate": "2026-12-09",
      "status": "pending",
      "createdAt": 1796900000000
    }
  ]
}
```

### Timeline Entry (`timeline[]`)
```json
{
  "id": "tl_1",
  "patientId": "pt_101",
  "eventType": "order_delivered",
  "summary": "Order ORD-9001 delivered; post-delivery reminders generated (3, 14, 30 days).",
  "actor": "Pharmacy (Sample)",
  "ts": 1796900000000
}
```

### Task (`tasks[]`) & Template (`templates[]`)
- Task: `{ id, title, due ("YYYY-MM-DD" IST), done, patientId, createdAt }`
- Template: `{ id, title, body }` — Patient messages must **never** contain medicine names or medical conditions (`findRestrictedMessageTerm(text)` validates this).

---

## 4. Public Functions (`window.SugaCoordinatorStore`)

### Auth & Profile
- `getAuthSession()` → `{ isLoggedIn, remember, email }`
- `signIn(email, passcode, remember)` → `{ ok, session, profile, error }` *(Client-side test login only — replace with server auth in production)*
- `signOut()` → `{ ok }`
- `getProfile()` / `saveProfile({ name, email, phone, id, license, shift, bio })`

### Patients & Intake
- `listPatients(includeArchived)` / `getPatientById(id)`
- `addPatient({ name, phone, cond, note })`
- `updatePatient(id, patch)`
- `archivePatient(id)` / `restorePatient(id)`
- `isIntakeComplete(patient)` → `boolean`
- `updateIntakeChecklist(patientId, { identityVerified, consentRecorded, questionnaireComplete, intakeNote })`
- `requestIntakeInfo(patientId, infoNote)` → sets `intakeStatus = "info_requested"`
- `markIntakeReadyForDoctor(patientId)` → requires `isIntakeComplete(patient) === true` and `!patient.archived`

### Consultations (IST, No Past Dates, No Double Booking)
- `listDoctors()` / `listISTSlots()` / `listConsultations(patientId?)`
- `bookConsultation({ patientId, doctorId, date, slotIST, notes })`
- `rescheduleConsultation(consultId, { doctorId, date, slotIST, notes })`
- `cancelConsultation(consultId, reason)`

### Escalations & Side-Effect Check-In
- `listEscalations(patientId?)`
- `createEscalation({ patientId, urgency, reason, source? })`
- `acknowledgeEscalation(escalationId, { fromTestEvent: true })` *(Doctor endpoint)*
- `closeEscalation(escalationId)`
- `logSideEffectCheckIn({ patientId, severity, note })` → returns `{ ok, timelineEntry, escalation, emergencyAlert }`

### Timeline, Orders & Post-Delivery Reminders
- `listTimeline(patientId?)`
- `getReminderConfig()` / `setReminderSchedule(daysArrayOrCsvString)`
- `listReminders(patientId?)` / `toggleReminderStatus(reminderId, done)`

### External Test Simulators (`TEST ONLY`)
- `simulateNewIntake(input?)` *(Patient app event)*
- `simulateDoctorAcknowledgeEscalation(escalationId?)` *(Doctor app event)*
- `simulatePrescriptionIssued(patientId)` *(Doctor app event)*
- `simulateOrderShipped(patientId)` *(Pharmacy app event)*
- `simulateOrderDelivered(patientId)` *(Pharmacy app event; sets `orderStatus = "delivered"`, generates 3/14/30-day reminders once)*

### Tasks & Templates
- `listTasks()`, `addTask({ title, due })`, `updateTask(id, patch)`, `deleteTask(id)`
- `listTemplates()`, `addTemplate({ title, body })`, `updateTemplate(id, { title, body })`, `deleteTemplate(id)`

### Helpers & Constants
- `normalizeIndiaPhone(raw)` → validates 10-digit Indian mobile and returns `+91 XXXXX XXXXX` / `e164` / `waDigits`
- `findRestrictedMessageTerm(text)` → detects prohibited medicine/condition keywords
- `getTodayIST()`, `offsetDateIST(days)`, `addDaysYMD(ymd, days)`, `isPastISTDateTime(date, slotIST)`, `formatTimeIST(d)`, `formatDateTimeIST(ts)`
- `ORDER_STATUSES`, `ESCALATION_STATUSES`, `INTAKE_STATUSES`, `SIDE_EFFECT_SEVERITIES`, `DEFAULT_REMINDER_DAYS`

---

## 5. Pre-Launch Checklist
1. Remove the `#demoWarningBanner`, `<!-- TEST ONLY PANEL START --> ... <!-- TEST ONLY PANEL END -->` HTML section, and the `#te*` event listeners from `index.html`.
2. Replace `TEST_LOGIN` and `localStorage` calls inside `coordinator-data.js` with your real authentication & backend API endpoints.
3. `index.html` is the single source file (`coordinator.html` already redirects to `index.html`).
