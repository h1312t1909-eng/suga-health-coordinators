/* ============================================================================
 * suga.health Care Coordinator Portal — Centralized Data & Storage Layer
 * ----------------------------------------------------------------------------
 * ALL reading and saving lives in this single file so a shared backend
 * database / API can replace localStorage/sessionStorage cleanly later.
 * ============================================================================ */
(function (global) {
  "use strict";

  const DB_KEY = "suga_coord_db_v4";
  const AUTH_PERSIST_KEY = "suga_coord_auth_persist_v4";
  const AUTH_SESSION_KEY = "suga_coord_auth_session_v4";

  // NOT SECURE: Dummy client-side test credentials for demo verification only.
  // Do NOT put a real password here. Replace with real backend auth later.
  const TEST_LOGIN = {
    email: "test.coordinator@suga.health",
    passcode: "demo-pass-0000"
  };

  const ORDER_STATUSES = [
    "awaiting_payment",
    "paid",
    "verifying",
    "packed",
    "shipped",
    "delivered",
    "on_hold",
    "cancelled"
  ];

  const ESCALATION_STATUSES = ["open", "acknowledged", "closed"];
  const INTAKE_STATUSES = ["pending_review", "info_requested", "ready_for_doctor"];
  const SIDE_EFFECT_SEVERITIES = ["none", "mild", "moderate", "serious"];
  const DEFAULT_REMINDER_DAYS = [3, 14, 30];

  const DOCTORS = [
    { id: "doc_1", name: "Dr. Siddharth Verma (Sample)", track: "Weight Loss" },
    { id: "doc_2", name: "Dr. Kavita Menon (Sample)", track: "Hair Health" },
    { id: "doc_3", name: "Dr. Vikramaditya Joshi (Sample)", track: "Sexual Health" }
  ];

  const IST_SLOTS = [
    "09:30 AM IST",
    "10:00 AM IST",
    "10:30 AM IST",
    "11:00 AM IST",
    "11:30 AM IST",
    "12:00 PM IST",
    "02:00 PM IST",
    "02:30 PM IST",
    "03:00 PM IST",
    "03:30 PM IST",
    "04:00 PM IST",
    "04:30 PM IST",
    "05:00 PM IST",
    "05:30 PM IST",
    "06:00 PM IST"
  ];

  function getNowISTDateObj() {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    return new Date(utcMs + 5.5 * 3600000);
  }

  function formatDateYMD(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getTodayIST() {
    return formatDateYMD(getNowISTDateObj());
  }

  function offsetDateIST(days) {
    const d = getNowISTDateObj();
    d.setDate(d.getDate() + days);
    return formatDateYMD(d);
  }

  function addDaysYMD(ymd, days) {
    const parts = String(ymd || "").split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return offsetDateIST(days);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() + Number(days || 0));
    return formatDateYMD(d);
  }

  function parseSlotMinutes(slotIST) {
    const m = String(slotIST || "").match(/^(\d{1,2}):(\d{2})\s*(AM|PM)\s*IST$/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const ap = m[3].toUpperCase();
    if (ap === "PM" && h !== 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    return h * 60 + min;
  }

  function isPastISTDateTime(dateYMD, slotIST) {
    const today = getTodayIST();
    if (!dateYMD || !/^\d{4}-\d{2}-\d{2}$/.test(dateYMD)) {
      return { past: true, reason: "Select a valid date (YYYY-MM-DD)." };
    }
    if (dateYMD < today) {
      return { past: true, reason: "Past dates are not allowed. Choose today or a future date (IST)." };
    }
    if (slotIST && dateYMD === today) {
      const slotMins = parseSlotMinutes(slotIST);
      if (slotMins === null) return { past: true, reason: "Select a valid IST time slot." };
      const nowIST = getNowISTDateObj();
      const nowMins = nowIST.getHours() * 60 + nowIST.getMinutes();
      if (slotMins <= nowMins) {
        return { past: true, reason: "Selected IST slot has already passed today. Choose a later slot or future date." };
      }
    }
    return { past: false };
  }

  function formatTimeIST(dateObj) {
    const d = dateObj || new Date();
    try {
      return d.toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      }) + " IST";
    } catch (e) {
      return "IST";
    }
  }

  function formatDateTimeIST(isoOrTs) {
    const d = isoOrTs ? new Date(isoOrTs) : new Date();
    try {
      return d.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      }) + " IST";
    } catch (e) {
      return String(d);
    }
  }

  function normalizeIndiaPhone(raw) {
    const cleaned = String(raw || "").trim();
    if (!cleaned) return { valid: false, error: "Phone number is required." };
    let digits = cleaned.replace(/\D/g, "");
    if (digits.length === 12 && digits.startsWith("91")) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith("0")) {
      digits = digits.slice(1);
    }
    if (!/^[6-9]\d{9}$/.test(digits)) {
      return {
        valid: false,
        error: "Enter a valid 10-digit Indian mobile number (+91 XXXXX XXXXX)."
      };
    }
    return {
      valid: true,
      digits10: digits,
      e164: "+91" + digits,
      waDigits: "91" + digits,
      formatted: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`
    };
  }

  function hashLegacyPhone10(digits10) {
    const input = "suga-legacy:" + digits10;
    let h = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  }

  // Hashed fingerprints of removed demo numbers so none appear in source code,
  // while clearing saved old demo numbers in localStorage and preserving user-entered ones.
  const LEGACY_SAMPLE_PHONE_HASHES = new Set(["2ea0ed95","96e4a4f5","13f986d1","f06f832d","6e110196","5994df9d","20b332ae","6ace4345","2ccb2796","e9bd22a5","d211bd60","05e4a5ac","5f95e51d","bab0e15e","634893cf","dbff7a34","fff93f0f","97076682","b6d7472b","e3611859","d85cc7a6","66116d6f","b05f9d2a","0b22b475","3f188179","8cd1fccb","d4b03f84","5d10a7f1","a561131d","bd74f448","82d7ded3","9f32e242","29acd363","9b93bb48","810ddbb6","3394ae3f"]);

  function isLegacySamplePhone(rawPhone) {
    const str = String(rawPhone || "").trim();
    if (!str) return false;
    const digits = str.replace(/\D/g, "");
    const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
    if (last10.length !== 10) return false;
    return LEGACY_SAMPLE_PHONE_HASHES.has(hashLegacyPhone10(last10));
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
  }

  // Enforces rule: no medicine names or medical conditions in patient messages
  const RESTRICTED_MSG_TERMS = [
    "glp-1", "glp1", "semaglutide", "tirzepatide", "ozempic", "wegovy",
    "mounjaro", "rybelsus", "minoxidil", "finasteride", "dutasteride",
    "tadalafil", "sildenafil", "pde-5", "pde5", "viagra", "cialis",
    "alopecia", "weight loss", "hair loss", "hair health", "sexual health",
    "erectile", "obesity", "diabetes", "nausea", "dosage", "dose",
    "titration", "prescription", "medication", "medicine", "mg", "tablet", "scalp"
  ];

  function findRestrictedMessageTerm(text) {
    const lower = String(text || "").toLowerCase();
    for (const term of RESTRICTED_MSG_TERMS) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
      if (rx.test(lower)) return term;
    }
    return null;
  }

  function isIntakeComplete(patient) {
    if (!patient) return false;
    const hasName = String(patient.name || "").trim().length >= 2;
    const phoneOk = normalizeIndiaPhone(patient.phone).valid;
    const hasTrack = Boolean(String(patient.cond || "").trim());
    const intake = patient.intake || {};
    return hasName && phoneOk && hasTrack &&
      !!intake.identityVerified &&
      !!intake.consentRecorded &&
      !!intake.questionnaireComplete;
  }

  function appendTimelineEntry(db, patientId, eventType, summary, actor) {
    const entry = {
      id: "tl_" + Date.now() + "_" + Math.floor(Math.random() * 10000),
      patientId,
      eventType,
      summary,
      actor: actor || "Coordinator",
      ts: Date.now()
    };
    db.timeline.unshift(entry);
    return entry;
  }

  function ensureDeliveryRemindersInDb(db, patient, orderId, deliveredDate) {
    if (!patient || patient.archived) return [];
    if (!orderId || !deliveredDate) return [];
    const offsets = Array.isArray(db.reminderConfig && db.reminderConfig.daysAfterDelivery)
      ? db.reminderConfig.daysAfterDelivery
      : DEFAULT_REMINDER_DAYS;

    const created = [];
    for (const dayOffset of offsets) {
      const exists = db.reminders.some(r =>
        r.patientId === patient.id &&
        r.orderId === orderId &&
        Number(r.dayOffset) === Number(dayOffset)
      );
      if (!exists) {
        const rem = {
          id: "rem_" + orderId + "_" + dayOffset,
          patientId: patient.id,
          patientName: patient.name,
          orderId,
          dayOffset: Number(dayOffset),
          deliveredDate,
          dueDate: addDaysYMD(deliveredDate, dayOffset),
          status: "pending",
          createdAt: Date.now()
        };
        db.reminders.push(rem);
        created.push(rem);
      }
    }
    return created;
  }

  function createDefaultProfile() {
    return {
      email: TEST_LOGIN.email,
      name: "Ananya Rao",
      phone: "",
      role: "Care Coordinator",
      id: "COORD-IN-104",
      license: "IST-DESK-04",
      shift: "Mon - Sat • 09:30 AM - 06:30 PM IST",
      department: "Patient Care Coordination (IST)",
      bio: "Care coordinator handling check-ins, intake readiness, IST scheduling, and record-and-escalate workflows. Does not give medical advice, edit prescriptions, or view doctor-patient chat.",
      lastSaved: ""
    };
  }

  function createSeedData() {
    const now = Date.now();
    const deliveredDateAarav = offsetDateIST(-5);
    const db = {
      profile: createDefaultProfile(),
      patients: [
        {
          id: "pt_101",
          name: "Aarav Mehta (Sample)",
          phone: "",
          cond: "Weight Loss",
          note: "Week 3 check-in due; prefers callback 4:00 PM - 6:00 PM IST. Record updates and escalate clinical queries.",
          contacted: true,
          archived: false,
          intakeStatus: "pending_review",
          intakeNote: "Add +91 phone number before marking Ready for doctor.",
          intake: { identityVerified: true, consentRecorded: true, questionnaireComplete: true },
          orderId: "ORD-9001",
          orderStatus: "delivered",
          deliveredDate: deliveredDateAarav,
          createdAt: now - 3600000 * 12,
          updatedAt: now - 3600000 * 2
        },
        {
          id: "pt_102",
          name: "Priya Nair (Sample)",
          phone: "",
          cond: "Hair Health",
          note: "Onboarding check-in pending; confirm IST availability for coordinator call.",
          contacted: false,
          archived: false,
          intakeStatus: "pending_review",
          intakeNote: "Awaiting onboarding questionnaire completion.",
          intake: { identityVerified: true, consentRecorded: true, questionnaireComplete: false },
          orderId: "ORD-9002",
          orderStatus: "verifying",
          deliveredDate: "",
          createdAt: now - 3600000 * 24,
          updatedAt: now - 3600000 * 5
        },
        {
          id: "pt_103",
          name: "Rohan Kulkarni (Sample)",
          phone: "",
          cond: "Sexual Health",
          note: "Confirmed evening IST callback slot. Package coordination complete.",
          contacted: true,
          archived: false,
          intakeStatus: "pending_review",
          intakeNote: "Add +91 phone number before marking Ready for doctor.",
          intake: { identityVerified: true, consentRecorded: true, questionnaireComplete: true },
          orderId: "ORD-9003",
          orderStatus: "shipped",
          deliveredDate: "",
          createdAt: now - 3600000 * 48,
          updatedAt: now - 3600000 * 8
        },
        {
          id: "pt_104",
          name: "Meera Iyer (Sample)",
          phone: "",
          cond: "Weight Loss",
          note: "Awaiting basic onboarding contact confirmation before scheduling doctor slot.",
          contacted: false,
          archived: false,
          intakeStatus: "info_requested",
          intakeNote: "Requested updated ID confirmation.",
          intake: { identityVerified: false, consentRecorded: true, questionnaireComplete: true },
          orderId: "ORD-9004",
          orderStatus: "awaiting_payment",
          deliveredDate: "",
          createdAt: now - 3600000 * 72,
          updatedAt: now - 3600000 * 12
        },
        {
          id: "pt_105",
          name: "Kabir Verma (Sample)",
          phone: "",
          cond: "Hair Health",
          note: "Completed initial 30-day cycle and moved to archive for future check-in.",
          contacted: true,
          archived: true,
          intakeStatus: "pending_review",
          intakeNote: "Completed initial cycle (archived).",
          intake: { identityVerified: true, consentRecorded: true, questionnaireComplete: true },
          orderId: "ORD-9005",
          orderStatus: "delivered",
          deliveredDate: offsetDateIST(-35),
          createdAt: now - 3600000 * 96,
          updatedAt: now - 3600000 * 24
        }
      ],
      tasks: [
        {
          id: "tsk_201",
          title: "Call Priya Nair (Sample) to confirm IST callback slot",
          due: offsetDateIST(-2),
          done: false,
          patientId: "pt_102",
          createdAt: now - 3600000 * 10
        },
        {
          id: "tsk_202",
          title: "Follow up with Meera Iyer (Sample) on onboarding info",
          due: offsetDateIST(0),
          done: false,
          patientId: "pt_104",
          createdAt: now - 3600000 * 8
        },
        {
          id: "tsk_203",
          title: "Confirm delivery receipt with Rohan Kulkarni (Sample)",
          due: offsetDateIST(2),
          done: false,
          patientId: "pt_103",
          createdAt: now - 3600000 * 6
        },
        {
          id: "tsk_204",
          title: "Log week 3 check-in summary for Aarav Mehta (Sample)",
          due: offsetDateIST(-1),
          done: true,
          patientId: "pt_101",
          createdAt: now - 3600000 * 4
        }
      ],
      templates: [
        {
          id: "tpl_301",
          title: "Routine Care Check-In",
          body: "Hi {name}, this is {coordinator} from suga.health checking in on your care schedule. How has your week been going? Reply here if you would like us to arrange a doctor callback in IST."
        },
        {
          id: "tpl_302",
          title: "Follow-Up Reminder (IST)",
          body: "Hi {name}, {coordinator} from suga.health here. Just a gentle reminder about your scheduled check-in. Please share a convenient time between 9:30 AM and 6:30 PM IST."
        },
        {
          id: "tpl_303",
          title: "Delivery & Support Check-In",
          body: "Hi {name}, this is {coordinator} from suga.health following up to confirm your package arrived smoothly. Reply anytime if you need coordinator assistance."
        }
      ],
      consultations: [
        {
          id: "cns_401",
          patientId: "pt_101",
          patientName: "Aarav Mehta (Sample)",
          doctorId: "doc_1",
          doctorName: "Dr. Siddharth Verma (Sample)",
          date: offsetDateIST(1),
          slotIST: "10:30 AM IST",
          status: "booked",
          notes: "Scheduled follow-up consultation",
          createdAt: now - 3600000 * 6,
          updatedAt: now - 3600000 * 6
        }
      ],
      escalations: [
        {
          id: "esc_501",
          patientId: "pt_103",
          patientName: "Rohan Kulkarni (Sample)",
          urgency: "normal",
          reason: "Patient requested doctor callback regarding schedule timing.",
          status: "open",
          source: "coordinator",
          createdAt: now - 3600000 * 3,
          acknowledgedAt: null,
          closedAt: null
        }
      ],
      timeline: [
        {
          id: "tl_1",
          patientId: "pt_101",
          eventType: "order_delivered",
          summary: "Order ORD-9001 delivered; post-delivery reminders generated (3, 14, 30 days).",
          actor: "Pharmacy (Sample)",
          ts: now - 3600000 * 5
        },
        {
          id: "tl_2",
          patientId: "pt_101",
          eventType: "consultation_booked",
          summary: "Booked consultation with Dr. Siddharth Verma (Sample) for " + offsetDateIST(1) + " at 10:30 AM IST.",
          actor: "Coordinator",
          ts: now - 3600000 * 6
        },
        {
          id: "tl_3",
          patientId: "pt_103",
          eventType: "escalation_opened",
          summary: "Escalated to doctor (normal): Patient requested doctor callback regarding schedule timing.",
          actor: "Coordinator",
          ts: now - 3600000 * 3
        }
      ],
      reminderConfig: { daysAfterDelivery: [...DEFAULT_REMINDER_DAYS] },
      reminders: []
    };

    // Generate reminders once for active delivered patients (skips archived pt_105)
    db.patients.forEach(p => {
      if (!p.archived && p.orderStatus === "delivered" && p.deliveredDate) {
        ensureDeliveryRemindersInDb(db, p, p.orderId, p.deliveredDate);
      }
    });

    return db;
  }

  function safeParse(raw) {
    try {
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function scrubLegacyStorageKeys() {
    // Also clear any legacy sample phone stored under older keys while keeping custom numbers
    try {
      ["suga_coord_db_v3", "suga_coord_auth_v3"].forEach(k => {
        const raw = localStorage.getItem(k);
        if (!raw) return;
        const data = safeParse(raw);
        if (!data || typeof data !== "object") return;
        let changed = false;
        if (data.phone && isLegacySamplePhone(data.phone)) {
          data.phone = "";
          changed = true;
        }
        if (data.profile && data.profile.phone && isLegacySamplePhone(data.profile.phone)) {
          data.profile.phone = "";
          changed = true;
        }
        if (Array.isArray(data.patients)) {
          data.patients.forEach(p => {
            if (p && isLegacySamplePhone(p.phone, p)) {
              p.phone = "";
              changed = true;
            }
          });
        }
        if (changed) localStorage.setItem(k, JSON.stringify(data));
      });
    } catch (e) {}
  }

  function readDB() {
    scrubLegacyStorageKeys();
    const parsed = safeParse(localStorage.getItem(DB_KEY));
    if (!parsed || typeof parsed !== "object") {
      const fresh = createSeedData();
      writeDB(fresh);
      return fresh;
    }
    const defaults = createSeedData();
    let migrated = false;

    const profile = { ...defaults.profile, ...(parsed.profile || {}) };
    if (isLegacySamplePhone(profile.phone)) {
      profile.phone = "";
      migrated = true;
    }

    const patients = Array.isArray(parsed.patients) ? parsed.patients : defaults.patients;
    patients.forEach(p => {
      if (!p.intake) p.intake = { identityVerified: false, consentRecorded: false, questionnaireComplete: false };
      if (!p.intakeStatus) p.intakeStatus = "pending_review";
      if (!p.orderStatus) p.orderStatus = "awaiting_payment";
      if (!p.orderId) p.orderId = "ORD-" + String(p.id || "").slice(-4).toUpperCase();
      if (p.phone === undefined || p.phone === null) p.phone = "";
      if (isLegacySamplePhone(p.phone, p)) {
        p.phone = "";
        if (p.intakeStatus === "ready_for_doctor") {
          p.intakeStatus = "pending_review";
        }
        migrated = true;
      }
      if (p.intakeStatus === "ready_for_doctor" && !isIntakeComplete(p)) {
        p.intakeStatus = "pending_review";
        migrated = true;
      }
    });

    const db = {
      profile,
      patients,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : defaults.tasks,
      templates: Array.isArray(parsed.templates) ? parsed.templates : defaults.templates,
      consultations: Array.isArray(parsed.consultations) ? parsed.consultations : [],
      escalations: Array.isArray(parsed.escalations) ? parsed.escalations : [],
      timeline: Array.isArray(parsed.timeline) ? parsed.timeline : [],
      reminderConfig: parsed.reminderConfig && Array.isArray(parsed.reminderConfig.daysAfterDelivery)
        ? parsed.reminderConfig
        : { daysAfterDelivery: [...DEFAULT_REMINDER_DAYS] },
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : []
    };

    // Ensure no duplicates on refresh; only generates if active delivered order has missing reminder offsets
    let addedReminders = false;
    db.patients.forEach(p => {
      if (!p.archived && p.orderStatus === "delivered" && p.deliveredDate) {
        const created = ensureDeliveryRemindersInDb(db, p, p.orderId, p.deliveredDate);
        if (created.length > 0) addedReminders = true;
      }
    });
    if (migrated || addedReminders) writeDB(db);

    return db;
  }

  function writeDB(db) {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  }

  // ---- Auth & Session Persistence ----
  function getAuthSession() {
    const persistent = safeParse(localStorage.getItem(AUTH_PERSIST_KEY));
    if (persistent && persistent.isLoggedIn) {
      return { isLoggedIn: true, remember: true, email: persistent.email };
    }
    const temporary = safeParse(sessionStorage.getItem(AUTH_SESSION_KEY));
    if (temporary && temporary.isLoggedIn) {
      return { isLoggedIn: true, remember: false, email: temporary.email };
    }
    return { isLoggedIn: false, remember: false, email: "" };
  }

  function signIn(email, passcode, remember) {
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPass = String(passcode || "").trim();

    if (!isValidEmail(cleanEmail)) {
      return { ok: false, error: "Enter a valid coordinator email address." };
    }
    if (!cleanPass) {
      return { ok: false, error: "Enter the test passcode." };
    }
    if (cleanEmail !== TEST_LOGIN.email || cleanPass !== TEST_LOGIN.passcode) {
      return { ok: false, error: "Invalid test login credentials. Check the test login box below." };
    }

    const sessionPayload = {
      isLoggedIn: true,
      email: cleanEmail,
      remember: !!remember,
      signedInAt: Date.now()
    };

    if (remember) {
      localStorage.setItem(AUTH_PERSIST_KEY, JSON.stringify(sessionPayload));
      sessionStorage.removeItem(AUTH_SESSION_KEY);
    } else {
      sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(sessionPayload));
      localStorage.removeItem(AUTH_PERSIST_KEY);
    }

    const db = readDB();
    db.profile.email = cleanEmail;
    writeDB(db);
    return { ok: true, session: sessionPayload, profile: db.profile };
  }

  function signOut() {
    localStorage.removeItem(AUTH_PERSIST_KEY);
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    return { ok: true };
  }

  // ---- Profile CRUD ----
  function getProfile() {
    return readDB().profile;
  }

  function saveProfile(input) {
    const name = String(input.name || "").trim();
    const email = String(input.email || "").trim().toLowerCase();
    const rawPhone = String(input.phone || "").trim();
    let formattedPhone = "";
    if (rawPhone) {
      const phoneCheck = normalizeIndiaPhone(rawPhone);
      if (!phoneCheck.valid) return { ok: false, error: phoneCheck.error };
      formattedPhone = phoneCheck.formatted;
    }
    const id = String(input.id || "").trim();
    const license = String(input.license || "").trim();
    const shift = String(input.shift || "").trim();
    const bio = String(input.bio || "").trim();

    if (!name || name.length < 2) return { ok: false, error: "Full name is required." };
    if (!isValidEmail(email)) return { ok: false, error: "Enter a valid email address." };
    if (!id) return { ok: false, error: "Staff Coordinator ID is required." };
    if (!shift) return { ok: false, error: "Shift schedule (IST) is required." };

    const db = readDB();
    db.profile = {
      ...db.profile,
      name,
      email,
      phone: formattedPhone,
      id,
      license: license || "IST-DESK-04",
      shift,
      bio: bio || db.profile.bio,
      lastSaved: "Saved today at " + formatTimeIST(new Date())
    };
    writeDB(db);
    return { ok: true, profile: db.profile };
  }

  // ---- Patients CRUD (Archive & Restore only, no permanent delete) ----
  function listPatients(includeArchived) {
    const all = readDB().patients;
    return includeArchived ? all : all.filter(p => !p.archived);
  }

  function getPatientById(id) {
    return readDB().patients.find(p => p.id === id) || null;
  }

  function addPatient(input) {
    const name = String(input.name || "").trim();
    const rawPhone = String(input.phone || "").trim();
    let formattedPhone = "";
    if (rawPhone) {
      const phoneCheck = normalizeIndiaPhone(rawPhone);
      if (!phoneCheck.valid) return { ok: false, error: phoneCheck.error };
      formattedPhone = phoneCheck.formatted;
    }
    const cond = String(input.cond || "Weight Loss").trim();
    const note = String(input.note || "").trim();

    if (!name || name.length < 2) return { ok: false, error: "Patient full name is required." };

    const db = readDB();
    const pid = "pt_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
    const ordNum = 9010 + db.patients.length;
    const patient = {
      id: pid,
      name,
      phone: formattedPhone,
      cond,
      note,
      contacted: false,
      archived: false,
      intakeStatus: "pending_review",
      intakeNote: "",
      intake: { identityVerified: false, consentRecorded: false, questionnaireComplete: false },
      orderId: "ORD-" + ordNum,
      orderStatus: "awaiting_payment",
      deliveredDate: "",
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    db.patients.unshift(patient);
    appendTimelineEntry(db, pid, "patient_added", `Added ${name} (${cond}) to Care Roster.`, "Coordinator");
    writeDB(db);
    return { ok: true, patient };
  }

  function updatePatient(id, patch) {
    const db = readDB();
    const idx = db.patients.findIndex(p => p.id === id);
    if (idx === -1) return { ok: false, error: "Patient not found." };

    const current = db.patients[idx];
    const next = { ...current };

    if (patch.name !== undefined) {
      const name = String(patch.name).trim();
      if (!name || name.length < 2) return { ok: false, error: "Patient full name is required." };
      next.name = name;
    }
    if (patch.phone !== undefined) {
      const rawPhone = String(patch.phone || "").trim();
      if (!rawPhone) {
        next.phone = "";
        if (next.intakeStatus === "ready_for_doctor") {
          next.intakeStatus = "pending_review";
        }
      } else {
        const phoneCheck = normalizeIndiaPhone(rawPhone);
        if (!phoneCheck.valid) return { ok: false, error: phoneCheck.error };
        next.phone = phoneCheck.formatted;
      }
    }
    if (patch.cond !== undefined) next.cond = String(patch.cond).trim() || current.cond;
    if (patch.note !== undefined) next.note = String(patch.note).trim();
    if (patch.contacted !== undefined) next.contacted = !!patch.contacted;
    if (patch.archived !== undefined) next.archived = !!patch.archived;

    next.updatedAt = Date.now();
    db.patients[idx] = next;
    writeDB(db);
    return { ok: true, patient: next };
  }

  function archivePatient(id) {
    const db = readDB();
    const p = db.patients.find(x => x.id === id);
    if (!p) return { ok: false, error: "Patient not found." };
    p.archived = true;
    p.updatedAt = Date.now();
    appendTimelineEntry(db, id, "patient_archived", `Patient ${p.name} archived.`, "Coordinator");
    writeDB(db);
    return { ok: true, patient: p };
  }

  function restorePatient(id) {
    const db = readDB();
    const p = db.patients.find(x => x.id === id);
    if (!p) return { ok: false, error: "Patient not found." };
    p.archived = false;
    p.updatedAt = Date.now();
    appendTimelineEntry(db, id, "patient_restored", `Patient ${p.name} restored to Active roster.`, "Coordinator");
    // Ensure any delivered active order reminders exist once restored
    if (p.orderStatus === "delivered" && p.deliveredDate) {
      ensureDeliveryRemindersInDb(db, p, p.orderId, p.deliveredDate);
    }
    writeDB(db);
    return { ok: true, patient: p };
  }

  // ---- Step 3A: Intake Check ----
  function updateIntakeChecklist(patientId, checklistPatch) {
    const db = readDB();
    const p = db.patients.find(x => x.id === patientId);
    if (!p) return { ok: false, error: "Patient not found." };
    p.intake = {
      ...(p.intake || {}),
      identityVerified: checklistPatch.identityVerified !== undefined ? !!checklistPatch.identityVerified : !!(p.intake && p.intake.identityVerified),
      consentRecorded: checklistPatch.consentRecorded !== undefined ? !!checklistPatch.consentRecorded : !!(p.intake && p.intake.consentRecorded),
      questionnaireComplete: checklistPatch.questionnaireComplete !== undefined ? !!checklistPatch.questionnaireComplete : !!(p.intake && p.intake.questionnaireComplete)
    };
    if (checklistPatch.intakeNote !== undefined) {
      p.intakeNote = String(checklistPatch.intakeNote).trim();
    }
    if (!isIntakeComplete(p) && p.intakeStatus === "ready_for_doctor") {
      p.intakeStatus = "pending_review";
    }
    p.updatedAt = Date.now();
    writeDB(db);
    return { ok: true, patient: p, complete: isIntakeComplete(p) };
  }

  function requestIntakeInfo(patientId, infoNote) {
    const note = String(infoNote || "").trim();
    if (!note) return { ok: false, error: "Enter what information is needed from the patient." };
    const db = readDB();
    const p = db.patients.find(x => x.id === patientId);
    if (!p) return { ok: false, error: "Patient not found." };
    p.intakeStatus = "info_requested";
    p.intakeNote = note;
    p.updatedAt = Date.now();
    appendTimelineEntry(db, patientId, "intake_info_requested", `Intake info requested: ${note}`, "Coordinator");
    writeDB(db);
    return { ok: true, patient: p };
  }

  function markIntakeReadyForDoctor(patientId) {
    const db = readDB();
    const p = db.patients.find(x => x.id === patientId);
    if (!p) return { ok: false, error: "Patient not found." };
    if (p.archived) return { ok: false, error: "Restore archived patient before marking Ready for doctor." };
    if (!isIntakeComplete(p)) {
      return { ok: false, error: "Complete all required intake details (name, +91 phone, track, and all 3 intake checkboxes) first." };
    }
    p.intakeStatus = "ready_for_doctor";
    p.updatedAt = Date.now();
    appendTimelineEntry(db, patientId, "intake_ready", "Intake verified and marked Ready for doctor.", "Coordinator");
    writeDB(db);
    return { ok: true, patient: p };
  }

  // ---- Step 3B: Consultations (Book, Reschedule, Cancel — No Double Booking, No Past Dates, IST Only) ----
  function listDoctors() {
    return DOCTORS.slice();
  }

  function listISTSlots() {
    return IST_SLOTS.slice();
  }

  function listConsultations(patientId) {
    const all = readDB().consultations;
    const filtered = patientId ? all.filter(c => c.patientId === patientId) : all;
    return filtered.slice().sort((a, b) => (a.date + a.slotIST).localeCompare(b.date + b.slotIST));
  }

  function checkConsultationConflict(db, { patientId, doctorId, date, slotIST, excludeId }) {
    const active = db.consultations.filter(c => c.status !== "cancelled" && c.id !== excludeId);
    const docConflict = active.find(c => c.doctorId === doctorId && c.date === date && c.slotIST === slotIST);
    if (docConflict) {
      return `Double booking blocked: Doctor already has a booking on ${date} at ${slotIST}.`;
    }
    const patConflict = active.find(c => c.patientId === patientId && c.date === date && c.slotIST === slotIST);
    if (patConflict) {
      return `Double booking blocked: Patient already has a consultation on ${date} at ${slotIST}.`;
    }
    return null;
  }

  function isValidCalendarYMD(dateYMD) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateYMD || "").trim());
    if (!m) return false;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && (dt.getUTCMonth() + 1) === mo && dt.getUTCDate() === d;
  }

  function validateConsultationDateAndSlot(date, slotIST) {
    if (!isValidCalendarYMD(date)) {
      return "Select a valid date (YYYY-MM-DD).";
    }
    if (!slotIST || !listISTSlots().includes(slotIST)) {
      return "Select a valid IST time slot.";
    }
    const pastCheck = isPastISTDateTime(date, slotIST);
    if (pastCheck.past) return pastCheck.reason;
    return null;
  }

  function bookConsultation(input) {
    const safeInput = input || {};
    const patientId = String(safeInput.patientId || "").trim();
    const doctorId = String(safeInput.doctorId || "").trim();
    const date = String(safeInput.date || "").trim();
    const slotIST = String(safeInput.slotIST || "").trim();
    const notes = String(safeInput.notes || "").trim();

    if (!patientId) return { ok: false, error: "Select a patient." };
    const db = readDB();
    const patient = db.patients.find(p => p.id === patientId);
    if (!patient) return { ok: false, error: "Patient not found." };
    if (patient.archived) {
      return { ok: false, error: "Archived patients cannot have new bookings. Restore the patient first." };
    }

    const doctor = DOCTORS.find(d => d.id === doctorId);
    if (!doctor) return { ok: false, error: "Select a doctor." };

    const dateSlotErr = validateConsultationDateAndSlot(date, slotIST);
    if (dateSlotErr) return { ok: false, error: dateSlotErr };

    const conflict = checkConsultationConflict(db, { patientId, doctorId, date, slotIST, excludeId: null });
    if (conflict) return { ok: false, error: conflict };

    const consult = {
      id: "cns_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      patientId,
      patientName: patient.name,
      doctorId,
      doctorName: doctor.name,
      date,
      slotIST,
      status: "booked",
      notes,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    db.consultations.unshift(consult);
    appendTimelineEntry(db, patientId, "consultation_booked", `Booked consultation with ${doctor.name} for ${date} at ${slotIST}.`, "Coordinator");
    writeDB(db);
    return { ok: true, consultation: consult };
  }

  function rescheduleConsultation(consultId, input) {
    const db = readDB();
    const c = db.consultations.find(x => x.id === consultId);
    if (!c) return { ok: false, error: "Consultation not found." };
    if (c.status === "cancelled") return { ok: false, error: "Cancelled consultations cannot be rescheduled." };

    const patient = db.patients.find(p => p.id === c.patientId);
    if (patient && patient.archived) {
      return { ok: false, error: "Restore archived patient before rescheduling consultations." };
    }

    const safeInput = input || {};
    const doctorId = String(safeInput.doctorId || c.doctorId).trim();
    const doctor = DOCTORS.find(d => d.id === doctorId);
    if (!doctor) return { ok: false, error: "Select a valid doctor." };

    const date = String(safeInput.date || "").trim();
    const slotIST = String(safeInput.slotIST || "").trim();
    const dateSlotErr = validateConsultationDateAndSlot(date, slotIST);
    if (dateSlotErr) return { ok: false, error: dateSlotErr };

    const conflict = checkConsultationConflict(db, {
      patientId: c.patientId,
      doctorId,
      date,
      slotIST,
      excludeId: c.id
    });
    if (conflict) return { ok: false, error: conflict };

    c.doctorId = doctor.id;
    c.doctorName = doctor.name;
    c.date = date;
    c.slotIST = slotIST;
    c.status = "rescheduled";
    if (safeInput.notes !== undefined) c.notes = String(safeInput.notes).trim();
    c.updatedAt = Date.now();

    appendTimelineEntry(db, c.patientId, "consultation_rescheduled", `Rescheduled consultation with ${doctor.name} to ${date} at ${slotIST}.`, "Coordinator");
    writeDB(db);
    return { ok: true, consultation: c };
  }

  function cancelConsultation(consultId, reason) {
    const db = readDB();
    const c = db.consultations.find(x => x.id === consultId);
    if (!c) return { ok: false, error: "Consultation not found." };
    if (c.status === "cancelled") return { ok: false, error: "Consultation is already cancelled." };

    c.status = "cancelled";
    c.cancelReason = String(reason || "Cancelled by coordinator").trim();
    c.updatedAt = Date.now();
    appendTimelineEntry(db, c.patientId, "consultation_cancelled", `Cancelled consultation (${c.date} ${c.slotIST}): ${c.cancelReason}`, "Coordinator");
    writeDB(db);
    return { ok: true, consultation: c };
  }

  // ---- Step 3C: Escalations & Side-Effect Check-In ----
  function listEscalations(patientId) {
    const all = readDB().escalations;
    const filtered = patientId ? all.filter(e => e.patientId === patientId) : all;
    return filtered.slice().sort((a, b) => b.createdAt - a.createdAt);
  }

  function createEscalation(input) {
    const patientId = String(input.patientId || "").trim();
    const urgency = ["normal", "high", "urgent"].includes(input.urgency) ? input.urgency : "normal";
    const reason = String(input.reason || "").trim();
    const source = String(input.source || "coordinator");

    if (!patientId) return { ok: false, error: "Select a patient." };
    if (!reason || reason.length < 3) return { ok: false, error: "Escalation reason is required." };

    const db = readDB();
    const p = db.patients.find(x => x.id === patientId);
    if (!p) return { ok: false, error: "Patient not found." };

    const escItem = {
      id: "esc_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      patientId,
      patientName: p.name,
      urgency,
      reason,
      status: "open",
      source,
      createdAt: Date.now(),
      acknowledgedAt: null,
      closedAt: null
    };
    db.escalations.unshift(escItem);
    appendTimelineEntry(db, patientId, "escalation_opened", `Escalated to doctor (${urgency}): ${reason}`, source === "side_effect_checkin" ? "Side-Effect Check-In" : "Coordinator");
    writeDB(db);
    return { ok: true, escalation: escItem };
  }

  function acknowledgeEscalation(escalationId, options) {
    // Strict rule: ONLY the doctor (simulated via Test events panel) can acknowledge escalations.
    if (!options || options.fromTestEvent !== true) {
      return { ok: false, error: "Only the doctor can acknowledge escalations (simulate via the Test events panel)." };
    }
    const db = readDB();
    const escItem = db.escalations.find(e => e.id === escalationId);
    if (!escItem) return { ok: false, error: "Escalation not found." };
    if (escItem.status !== "open") {
      return { ok: false, error: `Escalation is currently "${escItem.status}" and cannot be acknowledged.` };
    }
    escItem.status = "acknowledged";
    escItem.acknowledgedAt = Date.now();
    appendTimelineEntry(db, escItem.patientId, "escalation_acknowledged", `Doctor acknowledged ${escItem.urgency} escalation: ${escItem.reason}`, "Doctor (Test Event)");
    writeDB(db);
    return { ok: true, escalation: escItem };
  }

  function closeEscalation(escalationId) {
    const db = readDB();
    const escItem = db.escalations.find(e => e.id === escalationId);
    if (!escItem) return { ok: false, error: "Escalation not found." };
    if (escItem.status === "closed") return { ok: false, error: "Escalation is already closed." };
    escItem.status = "closed";
    escItem.closedAt = Date.now();
    appendTimelineEntry(db, escItem.patientId, "escalation_closed", `Escalation closed by coordinator: ${escItem.reason}`, "Coordinator");
    writeDB(db);
    return { ok: true, escalation: escItem };
  }

  function logSideEffectCheckIn(input) {
    const patientId = String(input.patientId || "").trim();
    const severity = SIDE_EFFECT_SEVERITIES.includes(input.severity) ? input.severity : "";
    const note = String(input.note || "").trim();

    if (!patientId) return { ok: false, error: "Select a patient." };
    if (!severity) return { ok: false, error: "Select side-effect severity." };
    if (!note || note.length < 3) return { ok: false, error: "Record the patient's reported check-in notes." };

    const db = readDB();
    const p = db.patients.find(x => x.id === patientId);
    if (!p) return { ok: false, error: "Patient not found." };

    const tlEntry = appendTimelineEntry(
      db,
      patientId,
      severity === "serious" ? "side_effect_serious" : "side_effect_checkin",
      `Side-effect check-in recorded (${severity}): ${note}`,
      "Coordinator (Record & Escalate)"
    );

    let urgentEscalation = null;
    let emergencyAlert = "";

    if (severity === "serious") {
      urgentEscalation = {
        id: "esc_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        patientId,
        patientName: p.name,
        urgency: "urgent",
        reason: `Serious side-effect reported: ${note}`,
        status: "open",
        source: "side_effect_checkin",
        createdAt: Date.now(),
        acknowledgedAt: null,
        closedAt: null
      };
      db.escalations.unshift(urgentEscalation);
      appendTimelineEntry(
        db,
        patientId,
        "escalation_opened",
        `Urgent escalation created automatically from serious side-effect check-in. Action: advise the patient to seek emergency care now.`,
        "System"
      );
      emergencyAlert = "advise the patient to seek emergency care now";
    }

    writeDB(db);
    return { ok: true, timelineEntry: tlEntry, escalation: urgentEscalation, emergencyAlert };
  }

  // ---- Step 3D: Timeline & Read-Only Order Status ----
  function listTimeline(patientId) {
    const all = readDB().timeline;
    const filtered = patientId ? all.filter(t => t.patientId === patientId) : all;
    return filtered.slice().sort((a, b) => b.ts - a.ts);
  }

  // ---- Step 3E: Delivery Follow-Up Reminders (Editable Days, Default 3/14/30) ----
  function getReminderConfig() {
    return readDB().reminderConfig || { daysAfterDelivery: [...DEFAULT_REMINDER_DAYS] };
  }

  function setReminderSchedule(daysInput) {
    let rawList = Array.isArray(daysInput)
      ? daysInput
      : String(daysInput || "").split(",").map(s => s.trim()).filter(Boolean);

    if (!rawList.length) {
      return { ok: false, error: "Enter at least one follow-up day count (e.g. 3, 14, 30)." };
    }

    const parsed = [];
    for (const item of rawList) {
      const n = Number(item);
      if (!Number.isInteger(n) || n < 1 || n > 365) {
        return { ok: false, error: `Invalid day value "${item}". Use whole numbers between 1 and 365.` };
      }
      if (!parsed.includes(n)) parsed.push(n);
    }
    parsed.sort((a, b) => a - b);

    const db = readDB();
    db.reminderConfig = { daysAfterDelivery: parsed };
    // Generate missing offsets for existing active delivered orders without duplicating any
    db.patients.forEach(p => {
      if (!p.archived && p.orderStatus === "delivered" && p.deliveredDate) {
        ensureDeliveryRemindersInDb(db, p, p.orderId, p.deliveredDate);
      }
    });
    writeDB(db);
    return { ok: true, reminderConfig: db.reminderConfig };
  }

  function listReminders(patientId) {
    const all = readDB().reminders;
    const filtered = patientId ? all.filter(r => r.patientId === patientId) : all;
    return filtered.slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }

  function toggleReminderStatus(reminderId, done) {
    const db = readDB();
    const r = db.reminders.find(x => x.id === reminderId);
    if (!r) return { ok: false, error: "Reminder not found." };
    r.status = done ? "done" : "pending";
    writeDB(db);
    return { ok: true, reminder: r };
  }

  // ---- TEST ONLY: Simulated External Events (Patient / Doctor / Pharmacy) ----
  function simulateNewIntake(input) {
    const tracks = ["Weight Loss", "Hair Health", "Sexual Health"];
    const sampleNames = ["Diya Kapoor (Sample)", "Arjun Menon (Sample)", "Sneha Joshi (Sample)", "Karan Malhotra (Sample)"];
    const db = readDB();
    const idx = db.patients.length % sampleNames.length;
    const pid = "pt_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
    let initialPhone = "";
    if (input && input.phone) {
      const check = normalizeIndiaPhone(input.phone);
      if (check.valid) initialPhone = check.formatted;
    }
    const patient = {
      id: pid,
      name: (input && input.name) ? String(input.name).trim() : sampleNames[idx],
      phone: initialPhone,
      cond: (input && input.cond) || tracks[db.patients.length % tracks.length],
      note: "New patient intake received via Patient Portal (Test Event).",
      contacted: false,
      archived: false,
      intakeStatus: "pending_review",
      intakeNote: "Submitted from patient portal; add phone & complete intake check.",
      intake: { identityVerified: true, consentRecorded: true, questionnaireComplete: false },
      orderId: "ORD-" + (9020 + db.patients.length),
      orderStatus: "awaiting_payment",
      deliveredDate: "",
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    db.patients.unshift(patient);
    appendTimelineEntry(db, pid, "new_intake", `New intake submitted by ${patient.name} (${patient.cond}).`, "Patient Portal (Test Event)");
    writeDB(db);
    return { ok: true, patient };
  }

  function simulateDoctorAcknowledgeEscalation(escalationId) {
    const db = readDB();
    const target = escalationId
      ? db.escalations.find(e => e.id === escalationId)
      : db.escalations.find(e => e.status === "open");
    if (!target) return { ok: false, error: "No open escalation available to acknowledge." };
    return acknowledgeEscalation(target.id, { fromTestEvent: true });
  }

  function simulatePrescriptionIssued(patientId) {
    const db = readDB();
    const p = db.patients.find(x => x.id === patientId);
    if (!p) return { ok: false, error: "Select a patient first." };
    if (p.archived) return { ok: false, error: "Cannot simulate prescription for archived patient." };
    if (p.orderStatus === "awaiting_payment" || p.orderStatus === "paid") {
      p.orderStatus = "verifying";
    }
    p.updatedAt = Date.now();
    appendTimelineEntry(db, p.id, "prescription_issued", `Doctor issued prescription for order ${p.orderId}. Pharmacy status: ${p.orderStatus}.`, "Doctor (Test Event)");
    writeDB(db);
    return { ok: true, patient: p };
  }

  function simulateOrderShipped(patientId) {
    const db = readDB();
    const p = db.patients.find(x => x.id === patientId);
    if (!p) return { ok: false, error: "Select a patient first." };
    if (p.archived) return { ok: false, error: "Cannot simulate shipping for archived patient." };
    p.orderStatus = "shipped";
    p.updatedAt = Date.now();
    appendTimelineEntry(db, p.id, "order_shipped", `Order ${p.orderId} packed and shipped.`, "Pharmacy (Test Event)");
    writeDB(db);
    return { ok: true, patient: p };
  }

  function simulateOrderDelivered(patientId) {
    const db = readDB();
    const p = db.patients.find(x => x.id === patientId);
    if (!p) return { ok: false, error: "Select a patient first." };
    if (p.archived) return { ok: false, error: "Archived patients do not receive new delivery reminders." };
    const today = getTodayIST();
    p.orderStatus = "delivered";
    p.deliveredDate = today;
    p.updatedAt = Date.now();
    const createdReminders = ensureDeliveryRemindersInDb(db, p, p.orderId, today);
    const daysTxt = (db.reminderConfig && db.reminderConfig.daysAfterDelivery || DEFAULT_REMINDER_DAYS).join(", ");
    appendTimelineEntry(
      db,
      p.id,
      "order_delivered",
      `Order ${p.orderId} delivered on ${today} (IST). ${createdReminders.length} follow-up reminder(s) scheduled (${daysTxt} days).`,
      "Pharmacy (Test Event)"
    );
    writeDB(db);
    return { ok: true, patient: p, remindersCreated: createdReminders };
  }

  // ---- Tasks CRUD (with delete) ----
  function listTasks() {
    return readDB().tasks;
  }

  function addTask(input) {
    const title = String(input.title || "").trim();
    const due = String(input.due || "").trim();

    if (!title || title.length < 2) return { ok: false, error: "Task description is required." };
    if (!due) return { ok: false, error: "Due date is required." };

    const db = readDB();
    const task = {
      id: "tsk_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      title,
      due,
      done: false,
      patientId: input.patientId || "",
      createdAt: Date.now()
    };
    db.tasks.unshift(task);
    writeDB(db);
    return { ok: true, task };
  }

  function updateTask(id, patch) {
    const db = readDB();
    const idx = db.tasks.findIndex(t => t.id === id);
    if (idx === -1) return { ok: false, error: "Task not found." };

    const next = { ...db.tasks[idx] };
    if (patch.title !== undefined) {
      const title = String(patch.title).trim();
      if (!title || title.length < 2) return { ok: false, error: "Task description is required." };
      next.title = title;
    }
    if (patch.due !== undefined) {
      const due = String(patch.due).trim();
      if (!due) return { ok: false, error: "Due date is required." };
      next.due = due;
    }
    if (patch.done !== undefined) next.done = !!patch.done;

    db.tasks[idx] = next;
    writeDB(db);
    return { ok: true, task: next };
  }

  function deleteTask(id) {
    const db = readDB();
    const before = db.tasks.length;
    db.tasks = db.tasks.filter(t => t.id !== id);
    if (db.tasks.length === before) return { ok: false, error: "Task not found." };
    writeDB(db);
    return { ok: true };
  }

  // ---- Templates CRUD ----
  function listTemplates() {
    return readDB().templates;
  }

  function addTemplate(input) {
    const title = String(input.title || "").trim();
    const body = String(input.body || "").trim();
    if (!title) return { ok: false, error: "Template title is required." };
    if (!body) return { ok: false, error: "Template message text is required." };

    const badTitle = findRestrictedMessageTerm(title);
    if (badTitle) {
      return { ok: false, error: `Rule check: remove medicine/condition term "${badTitle}" from template title.` };
    }
    const badBody = findRestrictedMessageTerm(body);
    if (badBody) {
      return { ok: false, error: `Rule check: remove medicine/condition term "${badBody}" from patient message.` };
    }

    const db = readDB();
    const tpl = {
      id: "tpl_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      title,
      body
    };
    db.templates.push(tpl);
    writeDB(db);
    return { ok: true, template: tpl };
  }

  function updateTemplate(id, input) {
    const title = String(input.title || "").trim();
    const body = String(input.body || "").trim();
    if (!title) return { ok: false, error: "Template title is required." };
    if (!body) return { ok: false, error: "Template message text is required." };

    const badTitle = findRestrictedMessageTerm(title);
    if (badTitle) {
      return { ok: false, error: `Rule check: remove medicine/condition term "${badTitle}" from template title.` };
    }
    const badBody = findRestrictedMessageTerm(body);
    if (badBody) {
      return { ok: false, error: `Rule check: remove medicine/condition term "${badBody}" from patient message.` };
    }

    const db = readDB();
    const idx = db.templates.findIndex(t => t.id === id);
    if (idx === -1) return { ok: false, error: "Template not found." };

    db.templates[idx] = { ...db.templates[idx], title, body };
    writeDB(db);
    return { ok: true, template: db.templates[idx] };
  }

  function deleteTemplate(id) {
    const db = readDB();
    if (db.templates.length <= 1) {
      return { ok: false, error: "Keep at least one outreach template." };
    }
    const before = db.templates.length;
    db.templates = db.templates.filter(t => t.id !== id);
    if (db.templates.length === before) return { ok: false, error: "Template not found." };
    writeDB(db);
    return { ok: true };
  }

  function resetDemoData() {
    const fresh = createSeedData();
    writeDB(fresh);
    return fresh;
  }

  global.SugaCoordinatorStore = {
    TEST_LOGIN,
    ORDER_STATUSES,
    ESCALATION_STATUSES,
    INTAKE_STATUSES,
    SIDE_EFFECT_SEVERITIES,
    DEFAULT_REMINDER_DAYS,
    DOCTORS,
    IST_SLOTS,
    getTodayIST,
    offsetDateIST,
    addDaysYMD,
    isPastISTDateTime,
    formatTimeIST,
    formatDateTimeIST,
    normalizeIndiaPhone,
    isValidEmail,
    findRestrictedMessageTerm,
    isIntakeComplete,
    readDB,
    writeDB,
    getAuthSession,
    signIn,
    signOut,
    getProfile,
    saveProfile,
    listPatients,
    getPatientById,
    addPatient,
    updatePatient,
    archivePatient,
    restorePatient,
    updateIntakeChecklist,
    requestIntakeInfo,
    markIntakeReadyForDoctor,
    listDoctors,
    listISTSlots,
    listConsultations,
    bookConsultation,
    rescheduleConsultation,
    cancelConsultation,
    listEscalations,
    createEscalation,
    acknowledgeEscalation,
    closeEscalation,
    logSideEffectCheckIn,
    listTimeline,
    getReminderConfig,
    setReminderSchedule,
    listReminders,
    toggleReminderStatus,
    simulateNewIntake,
    simulateDoctorAcknowledgeEscalation,
    simulatePrescriptionIssued,
    simulateOrderShipped,
    simulateOrderDelivered,
    listTasks,
    addTask,
    updateTask,
    deleteTask,
    listTemplates,
    addTemplate,
    updateTemplate,
    deleteTemplate,
    resetDemoData
  };
})(window);
