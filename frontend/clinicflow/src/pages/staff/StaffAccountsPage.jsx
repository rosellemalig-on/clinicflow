// ============================================================
// OWNER   : Padilla
// FEATURE : Staff - Staff Accounts Management
//
// Data flow:
//   StaffAccountsPage -> clinicFlowStore (addStaffAccount / toggleStaffAccountStatus)
//                     -> staffApi.js -> /api/staff/accounts (StaffAccountController)
//                     -> AuthService.java
// ============================================================

import { useState } from "react";
import ChangePasswordModal, { LockIcon } from "@/components/common/ChangePasswordModal";
import { useAuth } from "@/context/AuthContext";
import { useClinicFlowStore } from "@/data/clinicFlowStore";

const EMPTY_FORM = {
  name: "",
  email: "",
  contactNumber: "",
  password: "",
};

const INPUT_CLASS =
  "w-full min-w-0 rounded-xl border border-teal-200/80 bg-teal-50/30 px-3.5 py-2.5 text-sm font-medium text-[#062b26] outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-600/20";

function getInitials(name) {
  if (!name) return "ST";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function StaffAccountsPage() {
  const { user } = useAuth();
  const { state, addStaffAccount, toggleStaffAccountStatus } = useClinicFlowStore();

  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const activeStaffCount = state.staffAccounts.filter((a) => a.active).length;
  const inactiveStaffCount = state.staffAccounts.length - activeStaffCount;

  // Create a new staff login account
  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatusMessage(null);
    setSubmitting(true);
    try {
      const created = await addStaffAccount(form);
      setForm(EMPTY_FORM);
      setStatusMessage({
        type: "success",
        text: `Staff account created for ${created.name} (${created.email}).`,
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err.message || "Failed to create staff account.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Activate or deactivate a staff account
  const handleToggle = async (account) => {
    setStatusMessage(null);
    setTogglingId(account.staffId);
    try {
      await toggleStaffAccountStatus(account.staffId, !account.active);
      setStatusMessage({
        type: "success",
        text: `${account.name} has been ${account.active ? "deactivated" : "reactivated"}.`,
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err.message || "Unable to update staff account status.",
      });
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {statusMessage && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium shadow-2xs ${
            statusMessage.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-800"
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Top Row: Staff Administration Card & Add Staff Account Card (same width & equal height) */}
      <div className="grid gap-6 lg:grid-cols-2 lg:items-stretch">
        {/* Top-Left: Staff Administration Gradient Card */}
        <section className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#052622] via-[#073630] to-[#0d544b] p-6 text-white shadow-xl shadow-teal-950/15">
          <div className="pointer-events-none absolute -right-14 -top-14 size-48 rounded-full bg-teal-400/15 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-16 left-1/4 size-44 rounded-full bg-emerald-300/10 blur-2xl" />

          <div className="relative">
            <p className="text-[11px] font-bold uppercase tracking-[.18em] text-teal-300">
              Staff administration
            </p>

            <div className="mt-4 flex items-center gap-4">
              <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-teal-400 text-lg font-extrabold text-[#052622] shadow-md">
                {getInitials(user?.name)}
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Staff accounts
                </h1>
                <p className="mt-0.5 truncate text-xs text-teal-100/80">
                  Signed in as {user?.name || "Clinic Staff"}
                </p>
              </div>
            </div>

            <p className="mt-4 border-t border-white/10 pt-3.5 text-xs leading-relaxed text-teal-100/85">
              Create clinic staff logins and manage active portal access across your team.
            </p>
          </div>

          <div className="relative mt-5 space-y-3.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-emerald-300/30 bg-emerald-400/15 px-3.5 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                  Active
                </p>
                <p className="mt-0.5 text-lg font-extrabold text-white">{activeStaffCount}</p>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-teal-200/85">
                  Inactive
                </p>
                <p className="mt-0.5 text-lg font-extrabold text-teal-200">
                  {inactiveStaffCount}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition hover:border-teal-300/50 hover:bg-white/15"
            >
              <LockIcon />
              Change my password
            </button>
          </div>
        </section>

        {/* Top-Right: Add Staff Account Card */}
        <section className="flex h-full flex-col rounded-2xl border border-teal-200/75 bg-gradient-to-b from-white to-teal-50/35 p-5 shadow-2xs sm:p-6">
          <div className="flex items-center gap-2.5">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
              +
            </span>
            <div>
              <h2 className="text-sm font-bold text-[#062b26]">Add staff account</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                New staff members can immediately sign in through the Staff Portal.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-1 flex-col justify-between gap-4">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="block min-w-0">
                <span className="mb-1.5 block text-xs font-semibold text-[#062b26]">Full name</span>
                <input
                  placeholder="e.g., Elena Reyes"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className={INPUT_CLASS}
                  required
                />
              </label>

              <label className="block min-w-0">
                <span className="mb-1.5 block text-xs font-semibold text-[#062b26]">
                  Email address
                </span>
                <input
                  type="email"
                  placeholder="staff@clinicflow.ph"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  className={INPUT_CLASS}
                  required
                />
              </label>

              <label className="block min-w-0">
                <span className="mb-1.5 block text-xs font-semibold text-[#062b26]">
                  Contact number
                </span>
                <input
                  placeholder="+63 917 555 0100"
                  value={form.contactNumber}
                  onChange={(e) => setForm((p) => ({ ...p, contactNumber: e.target.value }))}
                  className={INPUT_CLASS}
                />
              </label>

              <label className="block min-w-0">
                <span className="mb-1.5 block text-xs font-semibold text-[#062b26]">
                  Temporary password
                </span>
                <input
                  type="password"
                  minLength={8}
                  placeholder="At least 8 characters"
                  value={form.password}
                  onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                  className={INPUT_CLASS}
                  required
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="primary-button w-full py-2.5 disabled:opacity-60"
            >
              {submitting ? "Adding..." : "Add staff account"}
            </button>
          </form>
        </section>
      </div>

      {/* Bottom Row: Full-Width Staff Accounts Directory */}
      <section className="overflow-hidden rounded-2xl border border-teal-200/75 bg-white shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-100 bg-teal-50/45 px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-sm font-bold text-[#062b26]">Staff Directory</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Manage portal access and status for every registered staff member.
              </p>
            </div>
            <span className="rounded-full bg-teal-100 px-2.5 py-1 text-[11px] font-bold text-teal-900">
              {state.staffAccounts.length}{" "}
              {state.staffAccounts.length === 1 ? "account" : "accounts"}
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {state.staffAccounts.map((account) => {
              const isSelf = user?.userId != null && user.userId === account.userId;
              const isUpdating = togglingId === account.staffId;
              return (
                <div
                  key={account.id}
                  className="flex flex-col justify-between gap-3 px-5 py-4 transition-colors hover:bg-teal-50/35 sm:flex-row sm:items-center sm:px-6"
                >
                  <div className="flex min-w-0 items-start gap-3.5">
                    <div
                      className={`flex size-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
                        account.active
                          ? "bg-teal-100 text-[#062b26]"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {getInitials(account.name)}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-[#062b26]">{account.name}</p>
                        <span className="rounded-md bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-teal-700">
                          {account.id}
                        </span>
                        {isSelf && (
                          <span className="rounded-full bg-teal-700 px-2 py-0.5 text-[10px] font-bold text-white">
                            You
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-xs font-medium text-slate-600">
                        {account.email}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {account.contactNumber || "No contact number"}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2.5 pl-13 sm:pl-0">
                    <span
                      className={`inline-flex min-w-[78px] items-center justify-center rounded-full px-3 py-1 text-xs font-bold ${
                        account.active
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {account.active ? "Active" : "Inactive"}
                    </span>

                    <button
                      type="button"
                      disabled={isUpdating || (isSelf && account.active)}
                      title={
                        isSelf && account.active
                          ? "You cannot deactivate your own account"
                          : undefined
                      }
                      onClick={() => handleToggle(account)}
                      className={`inline-flex min-w-[96px] items-center justify-center rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        account.active
                          ? "border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-400 hover:bg-rose-100"
                          : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-400 hover:bg-emerald-100"
                      }`}
                    >
                      {isUpdating
                        ? "Updating..."
                        : account.active
                          ? "Deactivate"
                          : "Reactivate"}
                    </button>
                  </div>
                </div>
              );
            })}

          {state.staffAccounts.length === 0 && (
            <div className="px-6 py-12 text-center text-sm text-slate-400">
              No staff accounts loaded yet.
            </div>
          )}
        </div>
      </section>

      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        user={user}
        onSuccess={(message) => setStatusMessage({ type: "success", text: message })}
      />
    </div>
  );
}
