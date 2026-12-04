// ============================================================
// AUTH SESSION STORAGE SERVICE
//
// Saves the logged-in user object in browser localStorage and
// fires a "clinicflow:session" event so AuthContext and
// clinicFlowStore refresh automatically on login/logout.
// ============================================================

import * as authApi from "@/api/authApi";

const SESSION_KEY = "clinicflow_session_user_v2";

function saveSession(user) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event("clinicflow:session"));
}

export const authService = {
  // Returns the currently logged-in user from localStorage (or null if logged out)
  currentUser() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  async login(email, password, role) {
    const user = await authApi.login({ email, password, role });
    saveSession(user);
    return user;
  },

  async register(data) {
    const user = await authApi.register({
      name: data.name,
      email: data.email,
      contactNumber: data.contactNumber,
      password: data.password,
    });
    saveSession(user);
    return user;
  },

  async registerStaff(data) {
    const user = await authApi.registerStaff({
      name: data.name,
      email: data.email,
      contactNumber: data.contactNumber,
      password: data.password,
      accessCode: data.accessCode,
    });
    saveSession(user);
    return user;
  },

  // Updates cached name/email/phone after the patient edits their Profile page
  updateSessionUser(partial) {
    const current = this.currentUser();
    if (!current) return null;
    const updated = { ...current, ...partial };
    saveSession(updated);
    return updated;
  },

  logout() {
    localStorage.removeItem(SESSION_KEY);
    window.dispatchEvent(new Event("clinicflow:session"));
  },
};
