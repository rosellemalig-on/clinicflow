// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 7 - Doctors & Schedules (API Calls)
//
// Backend connection:
//   - GET  /api/doctors      -> DoctorController.listAll
//   - POST /api/doctors      -> DoctorController.create
//   - PUT  /api/doctors/{id} -> DoctorController.update
// ============================================================

import api from "./api";

export function getDoctors() {
  return api.get("/doctors");
}

export function createDoctor(payload) {
  return api.post("/doctors", payload);
}

export function updateDoctor(doctorId, payload) {
  return api.put(`/doctors/${doctorId}`, payload);
}
