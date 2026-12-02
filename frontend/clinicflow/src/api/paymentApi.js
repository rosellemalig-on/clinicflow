// ============================================================
// OWNER   : Malig-on
// FEATURE : Payments
// ============================================================

import api from "./api";

export const confirmPayment = (appointmentId, payload) =>
  api.post(`/payments/${appointmentId}/confirm`, payload);
