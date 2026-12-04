// ============================================================
// OWNER   : Lepon
// FEATURE : Feature 5 - My Queue (API Calls)
//
// Backend connection:
//   - GET /api/patient/queue?patientId=... -> PatientQueueController.patientSnapshot
// ============================================================

import api from "./api";

// Fetch the logged-in patient's live queue ticket(s) and wait estimate
export function getMyQueue(patientId) {
  if (patientId != null) {
    return api.get(`/patient/queue?patientId=${encodeURIComponent(patientId)}`);
  }
  return api.get("/patient/queue");
}
