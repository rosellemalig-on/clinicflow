// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 3 - Payment & Billing (API Calls)
//
// Backend connection:
//   - POST /api/payments/{appointmentId}/confirm -> PaymentController.confirm
// ============================================================

import api from "./api";

// Submit or verify a payment (supports Clinic Wallet with PIN, GCash, Maya, Card, or Cash)
export function confirmPayment(appointmentId, payload) {
  return api.post(`/payments/${appointmentId}/confirm`, payload);
}
