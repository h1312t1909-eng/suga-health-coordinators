# suga.health — Care Coordinator Portal

A clinical operations and patient coordination portal built for **suga.health**, designed for India Standard Time (**IST**) workflows and Indian mobile numbers (**`+91 XXXXX XXXXX`**). Coordinates onboarding readiness, follow-up tasks, IST doctor scheduling, escalations, side-effect check-ins, post-delivery reminders, and neutral WhatsApp outreach without exposing doctor-patient clinical chat or enabling prescription edits.

**Live Production Demo:** https://suga-health-coordinators.vercel.app  
**Demo Banner Notice:** *"Demo version. Do not enter real patient details."*

---

## 🎯 Coordinator Scope & Guardrails

The portal enforces **suga.health** care-coordination boundaries across both UI controls and [`coordinator-data.js`](./coordinator-data.js):

| Rule / Boundary | Implementation |
| :--- | :--- |
| **Record & Escalate Only** | Coordinators track onboarding, log objective check-in updates, and escalate concerns to doctors — never give medical advice or alter prescriptions. |
| **Doctor-Patient Privacy** | Clinical doctor-patient chat is intentionally excluded from this portal; order statuses are strictly read-only for coordinators. |
| **Neutral Patient Outreach** | Templates and WhatsApp/clipboard messages automatically block medicine names and condition terms (e.g., `glp-1`, `semaglutide`, `minoxidil`, `finasteride`, `tadalafil`, `sildenafil`, `weight loss`, `alopecia`, `dosage`) via `findRestrictedMessageTerm()`. |
| **Privacy-Safe Phone Handling** | Sample patients ship with an empty `phone: ""` field (zero made-up phone numbers in code, seed data, profile, or CSV). Coordinators manually type `+91` numbers, Call/WhatsApp buttons are disabled until a number is added, and opening WhatsApp requires explicit confirmation (`"Send to <name>, +91 XXXXX XXXXX?"`). |
| **No Permanent Patient Deletion** | Patients use **Archive** and **Restore** only (`archived: true/false`). Tasks and outreach templates support confirmed deletion. |
| **IST Scheduling & Mobile Access** | All dates, time slots, timelines, and timestamps run in `Asia/Kolkata` (`IST`), with a responsive layout (mobile bottom navigation bar + card view below `640px`) and pinch-zoom enabled. |

---

## 🎨 Design Theme & Color Palette

| UI Token | Hex / Value | Usage |
| :--- | :--- | :--- |
| **Background & Cards** | `#FFFFFF` (`--bg`, `--studio-white`) | Clean white page canvas and primary cards |
| **Primary Brand Accent** | `#C8102E` (`--sparks-crimson`, `--obsidian`) | Hero editorial card gradient (`#C8102E` → `#9E0B22`), active navigation pills, primary CTAs, badges, toast banner |
| **Primary Text** | `#141616` (`--body-tx`) | High-contrast black text on white and pastel surfaces |
| **Muted Text & Borders** | `#646F6F` (`--mu`), `#E4E7E7` (`--bd`) | Labels, metadata, card outlines |
| **Cool Cloud Surface** | `#F4F6F6` (`--cool-cloud`) | Stat cards, subcards, mobile patient cards, task items, message preview |
| **Track & Status Tints** | `#F7FEA8` (Soft Lemon), `#C7EADD` (Sage Mint), `#EDE3DA` (Warm Linen) | Weight Loss / warning tags, Hair Health / ready tags, Sexual Health tags |
| **Urgent / Overdue Alert** | `#FFF0F2` bg + `#C8102E` border | Overdue tasks, serious side-effect emergency banner, active escalation alerts |

Typography uses **Plus Jakarta Sans** (`400`–`800`).

---

## 🚀 Key Functional Modules

### 1. Authentication & Coordinator Profile (`#loginView`, `#profile`)
- **Test Login Gate (Demo Only — Not Secure):**
  - Email: `test.coordinator@suga.health`
  - Passcode: `demo-pass-0000`
- **"Keep me signed in" Persistence:** Checked persists session in `localStorage` (`suga_coord_auth_persist_v4`); unchecked uses tab-scoped `sessionStorage` (`suga_coord_auth_session_v4`).
- **Profile View & Editor:** Dedicated Profile Details view and Edit form (`Full Name`, `Email`, optional `+91` direct line, `Staff Coordinator ID`, `Desk Ref`, `Shift Schedule (IST)`, and `Scope & Bio`), synced with header initials and outreach `{coordinator}` signature.

### 2. Overview & Live Metrics (`#overview`)
- Live clickable KPI tiles tracking:
  - Active care patients (with archived count)
  - Pending outreach (with open escalation count)
  - Contacted patients
  - Pending tasks (with overdue count)
- Navigation badges on the mobile bottom bar update automatically as roster outreach and task counts change.

### 3. Patient Care Roster & Manual Phone Safeguards (`#roster`)
- **Add & Edit Patient:** Add patients with track (`Weight Loss`, `Hair Health`, `Sexual Health`), notes, and optional `+91` phone number (validated if provided).
- **Missing-Phone Controls:**
  - Sample patients start with `phone: ""` and any legacy sample numbers in `localStorage` are scrubbed automatically on load while preserving coordinator-entered numbers.
  - When a patient has no phone number, **Call** and **WhatsApp** buttons are disabled across Roster rows (desktop & mobile), Care Hub, and Outreach Templates, and an **Add phone number** button opens Edit Patient focused on `#epPhone`.
- **Search, Filters & CSV Export:** Live search across name, `+91` phone, track, and notes; track filter pills; `Active` / `Archived` / `All` state filters; BOM-safe UTF-8 CSV export reflecting current filters.

### 4. Patient Care Hub (`#patientCareHub`)
Unified coordination workspace for any selected patient:
- **Intake Verification Check:** Tracks Identity/contact verification, Onboarding consent, and Questionnaire completion. **"Ready for doctor"** remains disabled until all 3 checkboxes, track, name, and a valid `+91` phone number are complete. Supports **"Request info"** (`info_requested`) with reason logged to timeline.
- **IST Doctor Consultations:** Book, reschedule, and cancel consultations across 15 IST time slots (`09:30 AM IST` – `06:00 PM IST`) and 3 sample doctors (`Dr. Siddharth Verma`, `Dr. Kavita Menon`, `Dr. Vikramaditya Joshi`). Strictly blocks past dates/times, invalid calendar dates, off-list IST slots, archived patients, and **both doctor and patient double-booking**.
- **Side-Effect Check-In & Doctor Escalations:**
  - Record check-in severity (`none`, `mild`, `moderate`, `serious`). Choosing **`serious`** automatically opens an `urgent` escalation and triggers the alert banner: **`advise the patient to seek emergency care now`**.
  - Escalation statuses: `open`, `acknowledged` (doctor action only via Test events), `closed`.
- **Read-Only Order Status & Patient Timeline:** Displays pharmacy order status (`awaiting_payment`, `paid`, `verifying`, `packed`, `shipped`, `delivered`, `on_hold`, `cancelled`) and reverse-chronological IST audit timeline.

### 5. Follow-Up Tasks & Post-Delivery Reminders (`#tasks`)
- **Follow-Up Tasks:** Add, edit, complete/reopen, and delete (with confirmation) IST-dated tasks; overdue and due-today tasks are automatically highlighted.
- **Delivery Reminders:** Generates follow-up reminders once per active delivered order without duplicating on refresh (default **`3, 14, 30`** days after delivery; editable comma-separated day offsets).

### 6. Outreach Templates & WhatsApp Confirmation (`#templates`)
- Create, edit, and delete (with confirmation) message templates supporting `{name}` and `{coordinator}` placeholders.
- Blocks restricted medication/condition terms before copying or sending.
- **Pre-Send Confirmation Modal:** Before opening `https://wa.me/...`, prompts **`Send to <name>, +91 XXXXX XXXXX?`** with **Confirm** and **Cancel**.

### 7. Test Events Panel (`#testEventsSection` — `TEST ONLY`)
Clearly marked simulation panel to test external portal integrations before connecting live backends:
- **New Intake (Patient):** Simulates incoming patient onboarding record (`phone: ""`).
- **Doctor Acknowledges Escalation:** Transitions an `open` escalation to `acknowledged`.
- **Prescription Issued (Doctor):** Moves `awaiting_payment`/`paid` order to `verifying`.
- **Order Shipped / Delivered (Pharmacy):** Updates order status and triggers once-per-order post-delivery reminders.
- **Reset Sample Data:** Restores default seed data (preserving empty sample phone fields).

---

## 🗄️ Data Layer & Backend Integration

All storage (`localStorage` / `sessionStorage`), validation, IST date helpers, and workflow state transitions live in a single module: **`coordinator-data.js`** (`window.SugaCoordinatorStore`).

- See [`INTEGRATION.md`](./INTEGRATION.md) for full JSON schemas, exact status enums, `window.SugaCoordinatorStore` API signatures, and backend replacement steps for Patient, Doctor, and Pharmacy teams.
- Direct links to `/serve.py`, `/INTEGRATION.md`, `*.bat`, `*.log`, and `.gitignore` are excluded from public Vercel hosting via [`.vercelignore`](./.vercelignore).

---

## 📁 Project Structure

```text
suga.health coordinators/
├── index.html                 # Single-source Care Coordinator Portal UI, styles, and scripts
├── coordinator.html           # Redirects to index.html
├── coordinator-data.js        # Centralized store (window.SugaCoordinatorStore), validation & IST logic
├── INTEGRATION.md             # Schemas, status enums & API guide for teammate integration
├── serve.py                   # Local dual-stack Python dev server (port 8080, no-cache headers)
├── START_DASHBOARD.bat        # 1-click local launch script (Windows)
├── 1-CLICK_VERCEL_DEPLOY.bat  # 1-click Vercel production deploy helper (Windows)
├── logo.png                   # Brand logo asset
├── vercel.json                # Vercel static framework configuration
├── .vercelignore              # Excludes local scripts, logs, and INTEGRATION.md from Vercel deploy
├── .gitignore                 # Excludes .vercel metadata and *.log files
└── README.md                  # Project documentation
```

---

## 💻 How to Run Locally

### Option 1: Using the included Python server (Recommended)
From the project folder:
```bash
python serve.py
```
Or double-click `START_DASHBOARD.bat` on Windows, then open **http://localhost:8080/**.

### Option 2: Generic static HTTP server
```bash
python -m http.server 8080
```
Then visit **http://localhost:8080/** (`coordinator.html` redirects automatically to `index.html`).

---

## ✅ Pre-Launch Checklist (Before Connecting Live Production Backend)

1. Remove `#demoWarningBanner`, the `<!-- TEST ONLY PANEL START --> ... <!-- TEST ONLY PANEL END -->` block, and `#te*` event listeners from [`index.html`](./index.html).
2. Replace `TEST_LOGIN` and `localStorage`/`sessionStorage` calls inside [`coordinator-data.js`](./coordinator-data.js) with real authenticated backend REST/database calls.
