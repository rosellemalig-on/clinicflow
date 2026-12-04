// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 8 - Staff Queue Management (API Calls)
//
// Backend connection:
//   - GET  /api/queue        -> QueueController.snapshot
//   - POST /api/queue/action -> QueueController.handleAction
// ============================================================

import api from "./api";

// Fetch all doctor queues and entries for the Staff Queue Management page
export function getQueueSnapshot(patientId) {
  if (patientId != null) {
    return api.get(`/queue?patientId=${encodeURIComponent(patientId)}`);
  }
  return api.get("/queue");
}

// Run a staff queue action: "CALL_NEXT", "HOLD", "SKIP", or "RECALL"
export function performQueueAction(payload) {
  return api.post("/queue/action", payload);
}
