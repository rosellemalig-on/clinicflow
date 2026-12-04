// ============================================================
// SHARED CLINICFLOW DATA STORE (USED BY ALL PATIENT & STAFF PAGES)
//
// How it works:
//   - Holds the app's live data (services, doctors, appointments,
//     queue, notifications, profile, reports) in one central object.
//   - Automatically refreshes from Spring Boot on login, tab focus,
//     after any action, and every 5 seconds while the tab is open.
//   - Any page can call `const { state, ...actions } = useClinicFlowStore()`.
// ============================================================

import { useCallback, useEffect, useSyncExternalStore } from "react";
import * as appointmentApi from "@/api/appointmentApi";
import * as doctorApi from "@/api/doctorApi";
import * as myQueueApi from "@/api/myQueueApi";
import * as notificationApi from "@/api/notificationApi";
import * as patientApi from "@/api/patientApi";
import * as paymentApi from "@/api/paymentApi";
import * as queueApi from "@/api/queueApi";
import * as reportApi from "@/api/reportApi";
import * as serviceApi from "@/api/serviceApi";
import * as staffApi from "@/api/staffApi";
import { getTodayIso } from "@/lib/schedule";
import { authService } from "@/services/auth.service";
import { playNotificationSound } from "@/utils/notificationSound";

// ============================================================
// 1. INITIAL EMPTY STATE
// ============================================================

const DEFAULT_DAILY_STATS = [
  { day: "Mon", patients: 0 },
  { day: "Tue", patients: 0 },
  { day: "Wed", patients: 0 },
  { day: "Thu", patients: 0 },
  { day: "Fri", patients: 0 },
  { day: "Sat", patients: 0 },
  { day: "Sun", patients: 0 },
];

const INITIAL_STATE = {
  patient: {
    id: "",
    patientId: null,
    fullName: "",
    email: "",
    phone: "",
    dateOfBirth: "",
    sex: "",
    bloodType: "Unknown",
    address: "",
    allergies: "",
    emergencyContact: "",
    medicalNotes: "",
  },
  patients: [],
  staffAccounts: [],
  services: [],
  doctors: [],
  slotsByDate: {},
  appointments: [],
  queue: {
    avgMinutesPerPatient: 5,
    entries: [],
    tickets: [],
    doctorQueues: [],
  },
  notifications: [],
  dailyStats: DEFAULT_DAILY_STATS,
  loading: false,
  error: null,
};

export function getSlotsForDate(slotsByDate, date) {
  return slotsByDate[date] || [];
}

// ============================================================
// 2. INTERNAL STORE & HELPERS
// ============================================================

let currentState = INITIAL_STATE;
const listeners = new Set();
let initialized = false;
let activeDate = getTodayIso();
let refreshInFlight = false;
let refreshSeq = 0;
let notificationsHydratedForKey = null;
const seenNotificationIds = new Set();

function emitChange() {
  listeners.forEach((listener) => listener());
}

function updateStore(updater) {
  const nextState = typeof updater === "function" ? updater(currentState) : updater;
  if (nextState === currentState) return;
  currentState = nextState;
  emitChange();
}

function getActiveSession() {
  return authService.currentUser();
}

function getScopedPatientId(session) {
  if (session?.role === "patient" && session?.patientId != null) {
    return session.patientId;
  }
  return null;
}

// Converts a display ID like "APT-201" or "1" back into its numeric database ID (e.g. 1)
function resolveNumericId(list, idOrDisplayId, numericKey) {
  if (idOrDisplayId == null) return null;
  const match = list.find(
    (item) =>
      String(item.id) === String(idOrDisplayId) ||
      String(item[numericKey]) === String(idOrDisplayId),
  );
  if (match && match[numericKey] != null) return match[numericKey];
  const digits = String(idOrDisplayId).replace(/[^0-9]/g, "");
  return digits ? Number(digits) : null;
}

// Helper to safely read an array result from Promise.allSettled
function arrayOrFallback(settledResult, fallback) {
  if (settledResult.status === "fulfilled" && Array.isArray(settledResult.value)) {
    return settledResult.value;
  }
  return fallback;
}

// ============================================================
// 3. LOAD DATA FROM SPRING BOOT BACKEND
// ============================================================

export async function loadSlotsForDate(date) {
  if (!date) return [];
  activeDate = date;
  try {
    const slots = await appointmentApi.getSlotsByDate(date);
    updateStore((prev) => ({
      ...prev,
      slotsByDate: { ...prev.slotsByDate, [date]: Array.isArray(slots) ? slots : [] },
      error: null,
    }));
    return slots;
  } catch (err) {
    updateStore((prev) => ({ ...prev, error: err.message }));
    return [];
  }
}

export async function refreshClinicFlowStore(dateOverride, { silent = false } = {}) {
  const session = getActiveSession();

  // If logged out, reset the store back to empty initial state
  if (!session) {
    refreshSeq += 1;
    notificationsHydratedForKey = null;
    seenNotificationIds.clear();
    updateStore(INITIAL_STATE);
    return;
  }

  // Skip overlapping background polls if one is already running
  if (silent && refreshInFlight) {
    return;
  }

  const requestSeq = ++refreshSeq;
  const targetDate = dateOverride || activeDate || getTodayIso();
  activeDate = targetDate;
  const isStaff = session.role === "staff";
  const patientId = getScopedPatientId(session);
  const sessionKey = `${session.role}:${session.userId ?? session.patientId ?? session.email ?? "anon"}`;

  refreshInFlight = true;
  if (!silent) {
    updateStore((prev) => ({ ...prev, loading: true }));
  }

  try {
    // Fetch all endpoints needed for the current role (patient vs staff) in parallel
    const [
      servicesRes,
      doctorsRes,
      appointmentsRes,
      queueRes,
      notificationsRes,
      reportRes,
      slotsRes,
      profileRes,
      staffPatientsRes,
      staffAccountsRes,
    ] = await Promise.allSettled([
      serviceApi.getServices(),
      doctorApi.getDoctors(),
      appointmentApi.getAppointments(patientId),
      isStaff ? queueApi.getQueueSnapshot(null) : myQueueApi.getMyQueue(patientId),
      isStaff ? Promise.resolve(null) : notificationApi.getNotifications(patientId),
      isStaff ? reportApi.getReportSummary(session?.staffId) : Promise.resolve(null),
      isStaff ? Promise.resolve(null) : appointmentApi.getSlotsByDate(targetDate),
      isStaff ? Promise.resolve(null) : patientApi.getPatientProfile(patientId),
      isStaff ? patientApi.getStaffPatients() : Promise.resolve(null),
      isStaff ? staffApi.getStaffAccounts() : Promise.resolve(null),
    ]);

    // Ignore outdated responses if the user logged out or a newer refresh started
    if (requestSeq !== refreshSeq || !getActiveSession()) {
      return;
    }

    const firstError =
      [servicesRes, doctorsRes, appointmentsRes, queueRes].find((r) => r.status === "rejected")
        ?.reason?.message || null;

    // Detect brand-new unread notifications so we can chime & show a toast
    const incomingNotifications = !isStaff ? arrayOrFallback(notificationsRes, null) : null;
    let newlyArrivedNotification = null;

    if (incomingNotifications) {
      if (notificationsHydratedForKey !== sessionKey) {
        seenNotificationIds.clear();
        incomingNotifications.forEach((n) => seenNotificationIds.add(String(n.id)));
        notificationsHydratedForKey = sessionKey;
      } else {
        const freshUnread = incomingNotifications.filter(
          (n) => !seenNotificationIds.has(String(n.id)) && !n.read,
        );
        incomingNotifications.forEach((n) => seenNotificationIds.add(String(n.id)));
        if (freshUnread.length > 0) {
          newlyArrivedNotification =
            freshUnread.find((n) => n.type === "next" || n.type === "approaching") ||
            freshUnread[0];
        }
      }
    }

    updateStore((prev) => ({
      ...prev,
      services: arrayOrFallback(servicesRes, prev.services),
      doctors: arrayOrFallback(doctorsRes, prev.doctors),
      appointments: arrayOrFallback(appointmentsRes, prev.appointments),
      queue:
        queueRes.status === "fulfilled" && queueRes.value
          ? {
              avgMinutesPerPatient: queueRes.value.avgMinutesPerPatient ?? 5,
              entries: Array.isArray(queueRes.value.entries) ? queueRes.value.entries : [],
              tickets: Array.isArray(queueRes.value.tickets) ? queueRes.value.tickets : [],
              doctorQueues: Array.isArray(queueRes.value.doctorQueues)
                ? queueRes.value.doctorQueues
                : [],
            }
          : prev.queue,
      notifications: isStaff ? [] : (incomingNotifications ?? prev.notifications),
      dailyStats:
        reportRes.status === "fulfilled" && Array.isArray(reportRes.value?.dailyStats)
          ? reportRes.value.dailyStats
          : prev.dailyStats,
      slotsByDate:
        !isStaff && slotsRes.status === "fulfilled" && Array.isArray(slotsRes.value)
          ? { ...prev.slotsByDate, [targetDate]: slotsRes.value }
          : prev.slotsByDate,
      patient: isStaff
        ? INITIAL_STATE.patient
        : profileRes.status === "fulfilled" && profileRes.value
          ? { ...prev.patient, ...profileRes.value }
          : prev.patient,
      patients: isStaff ? arrayOrFallback(staffPatientsRes, prev.patients) : [],
      staffAccounts: isStaff ? arrayOrFallback(staffAccountsRes, prev.staffAccounts) : [],
      loading: false,
      error: firstError,
    }));

    if (newlyArrivedNotification) {
      playNotificationSound(newlyArrivedNotification.type);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("clinicflow:notification", { detail: newlyArrivedNotification }),
        );
      }
    }
  } finally {
    if (requestSeq === refreshSeq) {
      refreshInFlight = false;
    }
  }
}

// ============================================================
// 4. AUTO-REFRESH LISTENERS & 5-SECOND LIVE POLLING
// ============================================================

function subscribe(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return currentState;
}

if (typeof window !== "undefined") {
  const handleSessionChange = () => refreshClinicFlowStore();
  const handleFocus = () => {
    if (getActiveSession()) refreshClinicFlowStore(undefined, { silent: true });
  };
  const handleVisibilityChange = () => {
    if (document.visibilityState === "visible" && getActiveSession()) {
      refreshClinicFlowStore(undefined, { silent: true });
    }
  };

  window.addEventListener("clinicflow:session", handleSessionChange);
  window.addEventListener("focus", handleFocus);
  document.addEventListener("visibilitychange", handleVisibilityChange);

  const pollTimer = window.setInterval(() => {
    if (document.visibilityState === "visible" && getActiveSession()) {
      refreshClinicFlowStore(undefined, { silent: true });
    }
  }, 5000);

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      window.removeEventListener("clinicflow:session", handleSessionChange);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.clearInterval(pollTimer);
    });
  }
}

// ============================================================
// 5. REACT HOOK & ACTION METHODS CALLED BY PAGES
// ============================================================

export function useClinicFlowStore() {
  const state = useSyncExternalStore(subscribe, getSnapshot);

  useEffect(() => {
    if (!initialized) {
      initialized = true;
      refreshClinicFlowStore();
    }
  }, []);

  // Feature 1: Save Patient Profile
  const updatePatientProfile = useCallback(async (updated) => {
    const session = getActiveSession();
    const patientId =
      updated?.patientId || currentState.patient?.patientId || session?.patientId;

    if (!patientId) {
      throw new Error("No patient record is loaded to update.");
    }

    const payload = {};
    const fields = [
      "fullName",
      "email",
      "phone",
      "dateOfBirth",
      "sex",
      "bloodType",
      "address",
      "allergies",
      "emergencyContact",
      "medicalNotes",
    ];
    for (const field of fields) {
      if (updated[field] !== undefined && updated[field] !== null) {
        payload[field] = String(updated[field]);
      }
    }

    const saved = await patientApi.updatePatientProfile(patientId, payload);
    updateStore((prev) => ({
      ...prev,
      patient: { ...prev.patient, ...saved },
      error: null,
    }));

    if (session?.role === "patient") {
      authService.updateSessionUser({
        name: saved.fullName || session.name,
        email: saved.email || session.email,
        contactNumber: saved.phone ?? session.contactNumber,
      });
    } else {
      await refreshClinicFlowStore();
    }
    return saved;
  }, []);

  // Feature 2: Book Appointment
  const bookAppointment = useCallback(async ({ serviceId, doctorName, doctorId, date, slotId }) => {
    const session = getActiveSession();
    const patientId = session?.patientId || currentState.patient?.patientId;
    const resolvedServiceId = resolveNumericId(currentState.services, serviceId, "serviceId");
    const daySlots = getSlotsForDate(currentState.slotsByDate, date);
    const resolvedSlotId = resolveNumericId(daySlots, slotId, "slotId");
    const resolvedDoctorId =
      doctorId || currentState.doctors.find((d) => d.name === doctorName)?.doctorId || null;

    try {
      const appointment = await appointmentApi.bookAppointment({
        patientId,
        serviceId: resolvedServiceId,
        doctorId: resolvedDoctorId,
        doctorName,
        slotId: resolvedSlotId,
      });
      await refreshClinicFlowStore(date);
      return { ok: true, appointment };
    } catch (err) {
      await loadSlotsForDate(date);
      return {
        ok: false,
        slotFull: err.status === 409,
        error: err.message || "Unable to book this slot.",
      };
    }
  }, []);

  // Staff: Update Appointment Status
  const updateAppointmentStatus = useCallback(async (appointmentId, status) => {
    const numericId = resolveNumericId(currentState.appointments, appointmentId, "appointmentId");
    if (!numericId) return;
    await appointmentApi.updateAppointmentStatus(numericId, status);
    await refreshClinicFlowStore();
  }, []);

  // Patient: Cancel Appointment
  const cancelAppointment = useCallback(async (appointmentId) => {
    const session = getActiveSession();
    const numericId = resolveNumericId(currentState.appointments, appointmentId, "appointmentId");
    if (!numericId) {
      throw new Error("Unable to identify the appointment to cancel.");
    }
    const cancelled = await appointmentApi.cancelAppointment(
      numericId,
      getScopedPatientId(session),
    );
    await refreshClinicFlowStore();
    return cancelled;
  }, []);

  // Feature 3: Submit or Verify Payment (supports Clinic Wallet + PIN, GCash, Maya, Card, Cash)
  const confirmPayment = useCallback(
    async (
      appointmentId,
      paymentMethod,
      referenceNumber = "",
      confirmedBy = "patient",
      walletPin = "",
    ) => {
      const numericId = resolveNumericId(currentState.appointments, appointmentId, "appointmentId");
      if (!numericId) return null;
      const saved = await paymentApi.confirmPayment(numericId, {
        method: paymentMethod,
        referenceNumber,
        confirmedBy,
        walletPin,
      });
      await refreshClinicFlowStore();
      return saved;
    },
    [],
  );

  // Feature 4: Notifications
  const markNotificationRead = useCallback(async (id) => {
    const numericId = resolveNumericId(currentState.notifications, id, "notificationId");
    if (!numericId) return;
    await notificationApi.markNotificationRead(numericId);
    await refreshClinicFlowStore();
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    const session = getActiveSession();
    await notificationApi.markAllNotificationsRead(getScopedPatientId(session));
    await refreshClinicFlowStore();
  }, []);

  // Feature 7: Services & Doctors
  const addService = useCallback(async (svc) => {
    await serviceApi.createService({
      name: svc.name.trim(),
      fee: Math.max(0, Number(svc.fee) || 0),
      durationMin: Math.max(5, Number(svc.durationMin) || 20),
      active: true,
    });
    await refreshClinicFlowStore();
  }, []);

  const updateService = useCallback(async (id, updates) => {
    const numericId = resolveNumericId(currentState.services, id, "serviceId");
    if (!numericId) return;
    await serviceApi.updateService(numericId, updates);
    await refreshClinicFlowStore();
  }, []);

  const addDoctor = useCallback(async (doc) => {
    await doctorApi.createDoctor({
      name: doc.name.trim(),
      specialty: doc.specialty.trim(),
      department: doc.department?.trim() || doc.specialty.trim(),
      schedule: doc.schedule?.trim() || "Mon–Fri, 9:00 AM – 5:00 PM",
      scheduleDates: Array.isArray(doc.scheduleDates) ? doc.scheduleDates : [],
      available: true,
    });
    await refreshClinicFlowStore();
  }, []);

  const updateDoctor = useCallback(async (id, updates) => {
    const numericId = resolveNumericId(currentState.doctors, id, "doctorId");
    if (!numericId) return;
    await doctorApi.updateDoctor(numericId, updates);
    await refreshClinicFlowStore();
  }, []);

  // Staff Accounts
  const addStaffAccount = useCallback(async (account) => {
    const created = await staffApi.createStaffAccount({
      name: account.name.trim(),
      email: account.email.trim(),
      contactNumber: account.contactNumber?.trim() || "",
      password: account.password,
    });
    await refreshClinicFlowStore();
    return created;
  }, []);

  const toggleStaffAccountStatus = useCallback(async (id, active) => {
    const session = getActiveSession();
    const numericId = resolveNumericId(currentState.staffAccounts, id, "staffId");
    if (!numericId) return;
    await staffApi.updateStaffStatus(numericId, active, session?.userId ?? null);
    await refreshClinicFlowStore();
  }, []);

  // Feature 8: Staff Queue Actions
  const queueAction = useCallback(async (action, targetEntryId = null, doctorId = null) => {
    const session = getActiveSession();
    const entryId = resolveNumericId(currentState.queue.entries, targetEntryId, "queueEntryId");
    await queueApi.performQueueAction({
      action,
      entryId,
      doctorId,
      patientId: getScopedPatientId(session),
    });
    await refreshClinicFlowStore();
  }, []);

  return {
    state,
    loadSlotsForDate,
    updatePatientProfile,
    bookAppointment,
    updateAppointmentStatus,
    cancelAppointment,
    confirmPayment,
    markNotificationRead,
    markAllNotificationsRead,
    addService,
    updateService,
    addDoctor,
    updateDoctor,
    addStaffAccount,
    toggleStaffAccountStatus,
    queueAction,
  };
}
