// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 7 - Clinic Services (API Calls)
//
// Backend connection:
//   - GET  /api/services      -> ClinicServiceController.listAll
//   - POST /api/services      -> ClinicServiceController.create
//   - PUT  /api/services/{id} -> ClinicServiceController.update
// ============================================================

import api from "./api";

export function getServices() {
  return api.get("/services");
}

export function createService(payload) {
  return api.post("/services", payload);
}

export function updateService(serviceId, payload) {
  return api.put(`/services/${serviceId}`, payload);
}
