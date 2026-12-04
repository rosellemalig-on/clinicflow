// ============================================================
// OWNER   : Padilla
// FEATURE : Staff Accounts (API Calls)
//
// Backend connection:
//   - GET   /api/staff/accounts              -> StaffAccountController.listStaffAccounts
//   - POST  /api/staff/accounts              -> StaffAccountController.createStaffAccount
//   - PATCH /api/staff/accounts/{id}/status  -> StaffAccountController.updateStaffStatus
// ============================================================

import api from "./api";

export function getStaffAccounts() {
  return api.get("/staff/accounts");
}

export function createStaffAccount(payload) {
  return api.post("/staff/accounts", payload);
}

export function updateStaffStatus(staffId, active, actingUserId) {
  return api.patch(`/staff/accounts/${staffId}/status`, { active, actingUserId });
}
