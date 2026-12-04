// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 3 - Simulated Clinic Wallet (API Calls)
//
// Backend connection:
//   - GET   /api/wallet?patientId=... -> WalletController.getWallet
//   - POST  /api/wallet/topup         -> WalletController.topUp
//   - PATCH /api/wallet/pin           -> WalletController.changePin
// ============================================================

import api from "./api";

// Fetch the patient's wallet balance and transaction history
export function getWallet(patientId) {
  if (patientId != null) {
    return api.get(`/wallet?patientId=${encodeURIComponent(patientId)}`);
  }
  return api.get("/wallet");
}

// Add simulated funds to the patient's wallet
export function topUpWallet(patientId, amount) {
  return api.post("/wallet/topup", { patientId, amount });
}

// Change the patient's 4-digit wallet security PIN
export function changeWalletPin(patientId, currentPin, newPin) {
  return api.patch("/wallet/pin", { patientId, currentPin, newPin });
}
