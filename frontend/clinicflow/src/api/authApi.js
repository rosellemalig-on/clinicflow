// ============================================================
// OWNER   : Malig-on
// FEATURE : Authentication (API Calls)
//
// Backend connection:
//   - POST  /api/auth/login           -> AuthController.loginAccount
//   - POST  /api/auth/register        -> AuthController.registerAccount
//   - POST  /api/auth/register-staff  -> AuthController.registerStaffAccount
//   - PATCH /api/auth/change-password -> AuthController.changePassword
// ============================================================

import api from "./api";

export function login(payload) {
  return api.post("/auth/login", payload);
}

export function register(payload) {
  return api.post("/auth/register", payload);
}

export function registerStaff(payload) {
  return api.post("/auth/register-staff", payload);
}

export function changePassword(payload) {
  return api.patch("/auth/change-password", payload);
}
