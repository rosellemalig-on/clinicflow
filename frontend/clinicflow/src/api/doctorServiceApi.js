// ============================================================
// FEATURE : Doctor Services (which doctor handles which service)
// ============================================================

import api from "./api";

export const getDoctorServices = () => api.get("/doctor-services");
export const saveDoctorServices = (doctorId, serviceIds) =>
  api.put(`/doctor-services/${doctorId}`, { serviceIds });