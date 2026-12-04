// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 7 - Doctor Services Assignment (API Calls)
//
// Backend connection:
//   - GET /api/doctor-services            -> DoctorServiceController.listAll
//   - PUT /api/doctor-services/{doctorId} -> DoctorServiceController.save
// ============================================================

import api from "./api";

export function getDoctorServices() {
  return api.get("/doctor-services");
}

export function saveDoctorServices(doctorId, serviceIds) {
  return api.put(`/doctor-services/${doctorId}`, { serviceIds });
}
