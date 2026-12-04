/* eslint-disable react-refresh/only-export-components */
// ============================================================
// AUTH CONTEXT (PROVIDES `useAuth()` TO THE ENTIRE REACT APP)
//
// Exposes:
//   - user               : current logged-in patient or staff object (or null)
//   - login()            : calls backend /api/auth/login + shows welcome transition
//   - register()         : calls backend /api/auth/register
//   - registerStaff()    : calls backend /api/auth/register-staff
//   - logout()           : clears localStorage session + shows goodbye transition
// ============================================================

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AuthLoadingScreen } from "@/components/common/AuthLoadingScreen";
import { authService } from "@/services/auth.service";

const AuthContext = createContext(null);

// Transition overlay timing constants (in milliseconds)
const FADE_DURATION_MS = 300;
const MIN_LOGIN_MS = 2250;
const POST_LOGIN_HOLD_MS = 800;
const LOGOUT_HOLD_MS = 2000;
const POST_LOGOUT_SETTLE_MS = 250;

const INITIAL_TRANSITION = {
  mounted: false,
  visible: false,
  mode: "login",
  role: "patient",
  title: "",
  subtitle: "",
};

function getFirstName(name) {
  if (!name || typeof name !== "string") return "";
  return name.trim().split(/\s+/)[0] || "";
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => authService.currentUser());
  const [transition, setTransition] = useState(INITIAL_TRANSITION);
  const timersRef = useRef([]);
  const rafRef = useRef(null);
  const logoutInFlightRef = useRef(false);

  // ------------------------------------------------------------
  // 1. LOADING OVERLAY ANIMATION HELPERS (VISUAL ONLY)
  // ------------------------------------------------------------

  const clearScheduled = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (rafRef.current != null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const schedule = useCallback((fn, delay) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, delay);
    timersRef.current.push(id);
    return id;
  }, []);

  const showTransition = useCallback(
    (next) => {
      clearScheduled();
      setTransition({ mounted: true, visible: false, ...next });
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          setTransition((prev) => (prev.mounted ? { ...prev, visible: true } : prev));
        });
      });
    },
    [clearScheduled],
  );

  const fadeOutTransition = useCallback(
    (delay = 0) => {
      schedule(() => {
        setTransition((prev) => (prev.mounted ? { ...prev, visible: false } : prev));
        schedule(() => {
          setTransition(INITIAL_TRANSITION);
        }, FADE_DURATION_MS);
      }, delay);
    },
    [schedule],
  );

  const hideTransitionNow = useCallback(() => {
    clearScheduled();
    setTransition(INITIAL_TRANSITION);
  }, [clearScheduled]);

  // Keep React user state in sync when session changes in localStorage or another tab
  const syncUser = useCallback(() => {
    setUser(authService.currentUser());
  }, []);

  useEffect(() => {
    window.addEventListener("clinicflow:session", syncUser);
    window.addEventListener("storage", syncUser);
    return () => {
      window.removeEventListener("clinicflow:session", syncUser);
      window.removeEventListener("storage", syncUser);
      clearScheduled();
    };
  }, [syncUser, clearScheduled]);

  // ------------------------------------------------------------
  // 2. AUTH ACTIONS (LOGIN, REGISTER, LOGOUT)
  // ------------------------------------------------------------

  const login = useCallback(
    async (email, password, role) => {
      const normalizedRole = role === "staff" ? "staff" : "patient";
      const startedAt = Date.now();

      showTransition({
        mode: "login",
        role: normalizedRole,
        title: "Signing you in...",
        subtitle:
          normalizedRole === "staff"
            ? "Verifying your staff credentials"
            : "Verifying your patient account",
      });

      try {
        const loggedIn = await authService.login(email, password, role);
        const firstName = getFirstName(loggedIn?.name);

        setTransition((prev) => ({
          ...prev,
          mounted: true,
          visible: true,
          mode: "login",
          role: loggedIn?.role || normalizedRole,
          title: firstName ? `Welcome back, ${firstName}!` : "Welcome back!",
          subtitle:
            (loggedIn?.role || normalizedRole) === "staff"
              ? "Preparing your staff workspace..."
              : "Opening your patient portal...",
        }));

        setUser(loggedIn);

        const elapsed = Date.now() - startedAt;
        const holdMs = Math.max(POST_LOGIN_HOLD_MS, MIN_LOGIN_MS - elapsed);
        fadeOutTransition(holdMs);

        return loggedIn;
      } catch (error) {
        hideTransitionNow();
        throw error;
      }
    },
    [showTransition, fadeOutTransition, hideTransitionNow],
  );

  const register = useCallback(async (data) => {
    const created = await authService.register(data);
    setUser(created);
    return created;
  }, []);

  const registerStaff = useCallback(async (data) => {
    const created = await authService.registerStaff(data);
    setUser(created);
    return created;
  }, []);

  const logout = useCallback(
    (onRedirect) => {
      if (logoutInFlightRef.current) return Promise.resolve();
      logoutInFlightRef.current = true;

      const currentRole = user?.role === "staff" ? "staff" : "patient";
      const firstName = getFirstName(user?.name);

      showTransition({
        mode: "logout",
        role: currentRole,
        title: "Signing you out...",
        subtitle:
          currentRole === "staff"
            ? "Safely ending your staff session"
            : firstName
              ? `See you soon, ${firstName}`
              : "Thanks for visiting ClinicFlow",
      });

      return new Promise((resolve) => {
        schedule(() => {
          onRedirect?.();
          authService.logout();
          setUser(null);
          logoutInFlightRef.current = false;
          fadeOutTransition(POST_LOGOUT_SETTLE_MS);
          resolve();
        }, LOGOUT_HOLD_MS);
      });
    },
    [user, showTransition, schedule, fadeOutTransition],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        register,
        registerStaff,
        logout,
        isAuthTransitioning: transition.mounted,
      }}
    >
      {children}
      <AuthLoadingScreen transition={transition} />
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
