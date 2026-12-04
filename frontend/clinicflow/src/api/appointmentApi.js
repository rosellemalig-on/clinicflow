// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 2 - Appointments & Time Slots (API Calls)
//
// Backend connection:
//   - GET   /api/appointments            -> AppointmentController.list
//   - GET   /api/slots?date=...          -> TimeSlotController.getSlots
//   - POST  /api/appointments            -> AppointmentController.book
//   - PATCH /api/appointments/{id}/status -> AppointmentController.changeStatus
//   - PATCH /api/appointments/{id}/cancel -> AppointmentController.cancelByPatient
// ============================================================

import api from "./api";

// Fetch appointments (pass patientId for a single patient, or omit for all staff appointments)
export function getAppointments(patientId) {
  if (patientId != null) {
    return api.get(`/appointments?patientId=${encodeURIComponent(patientId)}`);
  }
  return api.get("/appointments");
}

// Fetch available time slots for a specific date (YYYY-MM-DD)
export function getSlotsByDate(date) {
  return api.get(`/slots?date=${encodeURIComponent(date)}`);
}

// Create a new appointment booking
export function bookAppointment(payload) {
  return api.post("/appointments", payload);
}

// Update an appointment's status ("Confirmed", "Completed", or "Cancelled")
export function updateAppointmentStatus(appointmentId, status) {
  return api.patch(`/appointments/${appointmentId}/status`, { status });
}

// Cancel an appointment as a patient
export function cancelAppointment(appointmentId, patientId) {
  const body = patientId != null ? { patientId } : {};
  return api.patch(`/appointments/${appointmentId}/cancel`, body);
}
