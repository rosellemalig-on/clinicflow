// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 1 - Patient Information (API Calls)
//
// Backend connection:
//   - GET  /api/patients/profile   -> PatientController.fetchProfile
//   - PUT  /api/patients/{id}      -> PatientController.saveProfile
//   - GET  /api/staff/patients     -> StaffPatientController
// ============================================================

import api from "./api";

// Fetch the logged-in patient's profile
export function getPatientProfile(patientId) {
  if (patientId != null) {
    return api.get(`/patients/profile?patientId=${encodeURIComponent(patientId)}`);
  }
  return api.get("/patients/profile");
}

// Save updated personal and medical details for a patient
export function updatePatientProfile(patientId, payload) {
  return api.put(`/patients/${patientId}`, payload);
}

// Fetch all patients (used on the Staff -> Patients page)
export function getStaffPatients() {
  return api.get("/staff/patients");
}
