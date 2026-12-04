import { useCallback, useEffect, useState } from "react";
import { changePassword } from "@/api/authApi";

const INPUT_CLASS =
  "w-full min-w-0 rounded-xl border border-teal-200/80 bg-teal-50/30 px-3.5 py-2.5 text-sm font-medium text-[#062b26] outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-600/20";

export function LockIcon({ className = "size-3.5 shrink-0" }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="9" width="12" height="8" rx="2" />
      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" strokeLinecap="round" />
    </svg>
  );
}

export default function ChangePasswordModal({ open, onClose, user, onSuccess }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const resetAndClose = useCallback(() => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowPasswords(false);
    setError("");
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !saving) {
        resetAndClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, saving, resetAndClose]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!currentPassword) {
      setError("Please enter your current or temporary password.");
      return;
    }
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("New password must be different from your current password.");
      return;
    }

    setSaving(true);
    try {
      await changePassword({
        userId: user?.userId ?? null,
        email: user?.email ?? "",
        currentPassword,
        newPassword,
      });
      onSuccess?.("Password updated successfully. Use your new password on your next sign-in.");
      resetAndClose();
    } catch (err) {
      setError(err.message || "Unable to update password.");
    } finally {
      setSaving(false);
    }
  };

  const inputType = showPasswords ? "text" : "password";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-title"
      onClick={() => {
        if (!saving) resetAndClose();
      }}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-teal-200/80 bg-white shadow-2xl shadow-teal-950/25"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 bg-gradient-to-br from-[#052622] via-[#073630] to-[#0d544b] px-5 py-4 text-white">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-teal-300">
              Account security
            </p>
            <h2 id="change-password-title" className="mt-1 text-lg font-bold tracking-tight">
              Change Password
            </h2>
            {user?.email && <p className="mt-0.5 text-xs text-teal-100/80">{user.email}</p>}
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={resetAndClose}
            aria-label="Close change password dialog"
            className="rounded-lg px-2 py-1 text-xs font-semibold text-teal-200 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          <label className="block min-w-0">
            <span className="mb-1.5 block text-xs font-semibold text-[#062b26]">
              Current / Temporary Password
            </span>
            <input
              type={inputType}
              autoComplete="current-password"
              placeholder="Enter your current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={INPUT_CLASS}
              required
            />
          </label>

          <label className="block min-w-0">
            <span className="mb-1.5 block text-xs font-semibold text-[#062b26]">New Password</span>
            <input
              type={inputType}
              autoComplete="new-password"
              minLength={8}
              placeholder="At least 8 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={INPUT_CLASS}
              required
            />
          </label>

          <label className="block min-w-0">
            <span className="mb-1.5 block text-xs font-semibold text-[#062b26]">
              Confirm New Password
            </span>
            <input
              type={inputType}
              autoComplete="new-password"
              minLength={8}
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={INPUT_CLASS}
              required
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 select-none">
            <input
              type="checkbox"
              checked={showPasswords}
              onChange={(e) => setShowPasswords(e.target.checked)}
              className="size-3.5 rounded border-slate-300 accent-teal-700"
            />
            Show passwords
          </label>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={saving}
              onClick={resetAndClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="primary-button px-5 py-2.5 text-xs disabled:opacity-60"
            >
              {saving ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
