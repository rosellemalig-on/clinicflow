// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 3 - Payment, Billing & Simulated Clinic Wallet
//
// Data flow:
//   1. Wallet balance & Top-Up:
//      BillingPage -> walletApi.js -> WalletController -> WalletService
//   2. Appointment Payment:
//      BillingPage -> clinicFlowStore.confirmPayment()
//                  -> paymentApi.confirmPayment()
//                  -> POST /api/payments/{id}/confirm (PaymentController)
//                  -> PaymentService -> WalletService (PIN + Balance check)
// ============================================================

import { useCallback, useEffect, useState } from "react";
import { useClinicFlowStore } from "@/data/clinicFlowStore";
import { changeWalletPin, getWallet, topUpWallet } from "@/api/walletApi";

const METHODS = ["Clinic Wallet", "GCash", "Maya", "Card", "Cash at Clinic"];

// ============================================================
// STYLING HELPERS (keeps JSX clean and easy to read)
// ============================================================

function getCardTheme(isCancelled, isPaid, isVerifying) {
  if (isCancelled) {
    return "border-rose-200/80 border-l-rose-400 bg-gradient-to-r from-rose-50/40 to-white";
  }
  if (isPaid) {
    return "border-emerald-200/80 border-l-emerald-500 bg-gradient-to-r from-emerald-50/45 to-white";
  }
  if (isVerifying) {
    return "border-sky-200/80 border-l-sky-500 bg-gradient-to-r from-sky-50/50 to-white";
  }
  return "border-amber-200/80 border-l-amber-500 bg-gradient-to-r from-amber-50/40 to-white";
}

function getStatusBadgeClasses(isCancelled, isPaid, isVerifying) {
  if (isCancelled) return "bg-rose-100 text-rose-800";
  if (isPaid) return "bg-emerald-100 text-emerald-900";
  if (isVerifying) return "bg-sky-100 text-sky-900";
  return "bg-amber-100 text-amber-900";
}

function getSubmitButtonText(isSubmitting, isWallet, isCash, isVerifying) {
  if (isSubmitting) return "Processing...";
  if (isWallet) return "Pay with Wallet";
  if (isCash) return "Pay at Clinic";
  if (isVerifying) return "Update Reference";
  return "Submit Reference";
}

function sumAppointmentFees(appointments, predicate) {
  let total = 0;
  for (const apt of appointments) {
    if (predicate(apt)) {
      total += Number(apt.fee || 0);
    }
  }
  return total;
}

// ============================================================
// MAIN PAGE: BILLING & SIMULATED CLINIC WALLET
// ============================================================

export default function BillingPage() {
  const { state, confirmPayment } = useClinicFlowStore();
  const patientId = state.patient?.patientId ?? null;

  // Simulated Wallet state
  const [wallet, setWallet] = useState({
    balance: 0,
    usingDefaultPin: true,
    transactions: [],
  });
  const [walletLoading, setWalletLoading] = useState(true);
  const [customTopUp, setCustomTopUp] = useState("");
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletFeedback, setWalletFeedback] = useState(null); // { type: "success" | "error", text }
  const [showPinForm, setShowPinForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");

  // Per-appointment payment form state
  const [selectedMethods, setSelectedMethods] = useState({});
  const [referenceInputs, setReferenceInputs] = useState({});
  const [pinInputs, setPinInputs] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [rowSuccess, setRowSuccess] = useState({});
  const [submittingId, setSubmittingId] = useState(null);

  // Load wallet balance & transaction history from the backend
  const loadWallet = useCallback(async () => {
    try {
      const data = await getWallet(patientId);
      setWallet({
        balance: Number(data?.balance || 0),
        usingDefaultPin: Boolean(data?.usingDefaultPin),
        transactions: Array.isArray(data?.transactions) ? data.transactions : [],
      });
    } catch (err) {
      setWalletFeedback({ type: "error", text: err.message || "Unable to load wallet." });
    } finally {
      setWalletLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  // Billing summary totals
  const totalPaid = sumAppointmentFees(state.appointments, (a) => a.paymentStatus === "Paid");
  const totalVerifying = sumAppointmentFees(
    state.appointments,
    (a) => a.paymentStatus === "For Verification",
  );
  const totalPending = sumAppointmentFees(
    state.appointments,
    (a) =>
      a.status !== "Cancelled" &&
      a.paymentStatus !== "Paid" &&
      a.paymentStatus !== "For Verification",
  );

  // Add simulated funds to the patient's wallet
  const handleTopUp = async (amountValue) => {
    const amount = Number(amountValue);
    if (!Number.isFinite(amount) || amount <= 0) {
      setWalletFeedback({ type: "error", text: "Please enter a valid top-up amount." });
      return;
    }

    setWalletFeedback(null);
    setWalletBusy(true);
    try {
      const updated = await topUpWallet(patientId, amount);
      setWallet({
        balance: Number(updated?.balance || 0),
        usingDefaultPin: Boolean(updated?.usingDefaultPin),
        transactions: Array.isArray(updated?.transactions) ? updated.transactions : [],
      });
      setCustomTopUp("");
      setWalletFeedback({
        type: "success",
        text: `Added ₱${amount.toLocaleString()} to your simulated wallet. New balance: ₱${Number(updated?.balance || 0).toLocaleString()}.`,
      });
    } catch (err) {
      setWalletFeedback({ type: "error", text: err.message || "Top-up failed." });
    } finally {
      setWalletBusy(false);
    }
  };

  // Update the 4-digit security PIN
  const handleChangePin = async (e) => {
    e.preventDefault();
    setWalletFeedback(null);
    setWalletBusy(true);
    try {
      const updated = await changeWalletPin(patientId, currentPin, newPin);
      setWallet((prev) => ({ ...prev, usingDefaultPin: Boolean(updated?.usingDefaultPin) }));
      setCurrentPin("");
      setNewPin("");
      setShowPinForm(false);
      setWalletFeedback({ type: "success", text: "Wallet 4-digit PIN updated successfully." });
    } catch (err) {
      setWalletFeedback({ type: "error", text: err.message || "Could not update PIN." });
    } finally {
      setWalletBusy(false);
    }
  };

  // Submit payment for a specific appointment
  const handleSubmitPayment = async (apt, chosenMethod) => {
    const isWallet = chosenMethod === "Clinic Wallet";
    const isCash = chosenMethod === "Cash at Clinic";
    const refNumber = (referenceInputs[apt.id] || "").trim();
    const enteredPin = (pinInputs[apt.id] || "").trim();
    const fee = Number(apt.fee || 0);

    setRowErrors((prev) => ({ ...prev, [apt.id]: "" }));
    setRowSuccess((prev) => ({ ...prev, [apt.id]: "" }));

    // Client-side validation before calling the backend
    if (isWallet) {
      if (wallet.balance < fee) {
        const shortfall = fee - wallet.balance;
        setRowErrors((prev) => ({
          ...prev,
          [apt.id]: `Insufficient wallet balance. You need ₱${shortfall.toLocaleString()} more — top up your wallet above first.`,
        }));
        return;
      }
      if (!/^\d{4}$/.test(enteredPin)) {
        setRowErrors((prev) => ({
          ...prev,
          [apt.id]: "Please enter your 4-digit Wallet PIN to authorize this payment.",
        }));
        return;
      }
    } else if (!isCash && refNumber.length < 4) {
      setRowErrors((prev) => ({
        ...prev,
        [apt.id]: "Please enter your payment reference number (at least 4 characters).",
      }));
      return;
    }

    setSubmittingId(apt.id);
    try {
      const saved = await confirmPayment(
        apt.id,
        chosenMethod,
        isCash || isWallet ? "" : refNumber,
        "patient",
        isWallet ? enteredPin : "",
      );

      if (isWallet) {
        setPinInputs((prev) => ({ ...prev, [apt.id]: "" }));
        await loadWallet();
        setRowSuccess((prev) => ({
          ...prev,
          [apt.id]: `₱${fee.toLocaleString()} deducted from Clinic Wallet (Ref: ${saved?.referenceNumber || "generated"}). Waiting for clinic staff verification.`,
        }));
      } else if (isCash) {
        setRowSuccess((prev) => ({
          ...prev,
          [apt.id]: "Cash at Clinic selected — please pay at the front desk so staff can confirm.",
        }));
      } else {
        setReferenceInputs((prev) => ({ ...prev, [apt.id]: "" }));
        setRowSuccess((prev) => ({
          ...prev,
          [apt.id]: `Reference ${refNumber} (${chosenMethod}) submitted — waiting for clinic staff to verify.`,
        }));
      }
    } catch (err) {
      setRowErrors((prev) => ({
        ...prev,
        [apt.id]: err.message || "Unable to submit payment.",
      }));
    } finally {
      setSubmittingId(null);
    }
  };

  // Separate active/unpaid bills from completed paid receipts for a cleaner layout
  const activeBills = state.appointments.filter((apt) => apt.paymentStatus !== "Paid");
  const paidReceipts = state.appointments.filter((apt) => apt.paymentStatus === "Paid");

  return (
    <div className="mx-auto max-w-5xl">
      {/* Billing Header Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#052622] via-[#073630] to-[#0d544b] p-6 text-white shadow-xl shadow-teal-950/15 sm:p-7">
        <div className="pointer-events-none absolute -right-14 -top-14 size-56 rounded-full bg-teal-400/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 size-48 rounded-full bg-emerald-300/10 blur-2xl" />

        <div className="relative">
          <p className="text-[11px] font-bold uppercase tracking-[.18em] text-teal-300">
            Billing &amp; receipts
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Payment &amp; Billing
          </h1>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-teal-100/85 sm:text-sm">
            Pay with your Clinic Wallet, submit a GCash/Maya/Card reference, or pay Cash at Clinic.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-emerald-300/30 bg-emerald-400/15 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                Paid Total
              </p>
              <p className="mt-1 text-2xl font-extrabold text-white">
                ₱{totalPaid.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-sky-300/30 bg-sky-400/15 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-200">
                For Verification
              </p>
              <p className="mt-1 text-2xl font-extrabold text-white">
                ₱{totalVerifying.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-amber-300/35 bg-amber-300/15 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                Pending Balance
              </p>
              <p className="mt-1 text-2xl font-extrabold text-amber-100">
                ₱{totalPending.toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Simulated Clinic Wallet Card */}
      <section className="mt-6 rounded-2xl border border-teal-200/80 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#062b26]">Simulated Clinic Wallet</h2>
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                PIN Protected
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Used to compare your available funds against appointment fees before submitting payment.
              {wallet.usingDefaultPin ? " (Default demo PIN: 1234)" : ""}
            </p>
            <p className="mt-3 text-3xl font-extrabold text-[#062b26]">
              {walletLoading ? "Loading..." : `₱${wallet.balance.toLocaleString()}`}
            </p>
          </div>

          {/* Top-Up & Wallet Controls */}
          <div className="flex flex-col items-start gap-2.5 sm:items-end">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleTopUp(customTopUp);
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="number"
                min="1"
                max="50000"
                step="any"
                value={customTopUp}
                onChange={(e) => setCustomTopUp(e.target.value)}
                placeholder="Enter amount (₱)"
                className="w-40 rounded-xl border border-teal-200/80 bg-teal-50/30 px-3 py-1.5 text-xs font-medium text-[#062b26] outline-none focus:border-teal-600 focus:bg-white"
              />
              <button
                type="submit"
                disabled={walletBusy || !customTopUp}
                className="rounded-xl bg-[#052622] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-teal-900 disabled:opacity-50"
              >
                Top Up
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPinForm((prev) => !prev)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {showPinForm ? "Hide PIN" : "Change PIN"}
              </button>
              <button
                type="button"
                onClick={() => setShowHistory((prev) => !prev)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {showHistory
                  ? "Hide Ledger"
                  : `Ledger (${wallet.transactions.length})`}
              </button>
            </div>
          </div>
        </div>

        {/* Wallet Feedback Message */}
        {walletFeedback && (
          <div
            className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              walletFeedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            {walletFeedback.text}
          </div>
        )}

        {/* Change 4-Digit PIN Mini Form */}
        {showPinForm && (
          <form
            onSubmit={handleChangePin}
            className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-teal-200/70 bg-teal-50/40 p-4"
          >
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#062b26]">Current PIN</span>
              <input
                type="password"
                maxLength={4}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                placeholder="1234"
                required
                className="w-28 rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-sm font-mono"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#062b26]">New 4-Digit PIN</span>
              <input
                type="password"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="e.g. 2580"
                required
                className="w-32 rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-sm font-mono"
              />
            </label>
            <button
              type="submit"
              disabled={walletBusy}
              className="primary-button px-4 py-2 text-xs disabled:opacity-60"
            >
              Save New PIN
            </button>
          </form>
        )}

        {/* Wallet Transaction History Ledger (for balance comparison & audit trail) */}
        {showHistory && (
          <div className="mt-4 overflow-x-auto rounded-xl border border-teal-200/70">
            <table className="w-full text-left text-xs">
              <thead className="bg-teal-50/80 text-[11px] font-bold uppercase text-teal-900">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Reference</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">Before → After</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {wallet.transactions.map((txn) => {
                  const isTopUp = txn.type === "TOP_UP";
                  return (
                    <tr key={txn.transactionId}>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                        {txn.createdAt}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-teal-800">
                        {txn.referenceCode}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isTopUp
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-sky-100 text-sky-900"
                          }`}
                        >
                          {isTopUp ? "Top-Up" : "Payment"}
                        </span>
                      </td>
                      <td
                        className={`whitespace-nowrap px-3 py-2 font-bold ${
                          isTopUp ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {isTopUp ? "+" : "-"}₱{Number(txn.amount || 0).toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-700">
                        ₱{Number(txn.balanceBefore || 0).toLocaleString()} → ₱
                        {Number(txn.balanceAfter || 0).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{txn.description}</td>
                    </tr>
                  );
                })}
                {wallet.transactions.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-5 text-center text-slate-400">
                      No wallet transactions yet. Top up or pay an appointment using Clinic Wallet to see records here.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Active & Pending Appointments */}
      <div className="mt-6 space-y-3.5">
        {activeBills.map((apt) => {
          const isCancelled = apt.status === "Cancelled";
          const isPaid = apt.paymentStatus === "Paid";
          const isVerifying = apt.paymentStatus === "For Verification";
          const isWalletLocked = isVerifying && apt.paymentMethod === "Clinic Wallet";
          const fee = Number(apt.fee || 0);

          const chosen =
            selectedMethods[apt.id] ||
            (apt.paymentMethod && apt.paymentMethod !== "Unselected"
              ? apt.paymentMethod
              : "Clinic Wallet");
          const isWallet = chosen === "Clinic Wallet";
          const isCash = chosen === "Cash at Clinic";
          const hasEnoughBalance = wallet.balance >= fee;
          const isWaitingForStaffCash =
            !isCancelled && !isPaid && !isVerifying && apt.paymentMethod === "Cash at Clinic";

          return (
            <div
              key={apt.id}
              className={`rounded-2xl border border-l-4 p-5 shadow-2xs ${getCardTheme(
                isCancelled,
                isPaid,
                isVerifying,
              )}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-base font-bold text-[#062b26]">
                    {apt.serviceName} ·{" "}
                    <span className="text-teal-700">₱{fee.toLocaleString()}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    {apt.id} · {apt.doctorName} · {apt.date} at {apt.time} · Queue {apt.queueNumber}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${getStatusBadgeClasses(
                      isCancelled,
                      isPaid,
                      isVerifying,
                    )}`}
                  >
                    {isCancelled ? "Cancelled" : apt.paymentStatus}
                  </span>
                  {(isPaid || isVerifying) && (
                    <span className="rounded-full border border-slate-200/80 bg-white px-2.5 py-1 text-xs font-medium text-slate-600">
                      {apt.paymentMethod}
                      {apt.paymentReference ? (
                        <>
                          {" "}
                          ·{" "}
                          <span className="font-mono font-semibold text-[#062b26]">
                            Ref: {apt.paymentReference}
                          </span>
                        </>
                      ) : null}
                    </span>
                  )}
                </div>
              </div>

              {!isPaid && !isCancelled && (
                <div className="mt-4 border-t border-slate-200/70 pt-4">
                  {isWalletLocked ? (
                    <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-medium text-sky-900">
                      <strong>Clinic Wallet payment deducted</strong> (Ref:{" "}
                      <span className="font-mono font-bold">{apt.paymentReference}</span>). Waiting
                      for clinic staff to compare and verify your payment.
                    </div>
                  ) : (
                    <>
                      {isVerifying && (
                        <div className="mb-3 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-medium text-sky-900">
                          Reference{" "}
                          <span className="font-mono font-bold">{apt.paymentReference}</span> (
                          {apt.paymentMethod}) has been sent to clinic staff for verification. If
                          you made a typo, you can update it below.
                        </div>
                      )}

                      {isWaitingForStaffCash && (
                        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                          Marked as <strong>Cash at Clinic</strong> — waiting for front desk staff
                          to confirm receipt. You can still switch payment methods below.
                        </div>
                      )}

                      {/* Live Balance Comparison when Clinic Wallet is selected */}
                      {isWallet && (
                        <div
                          className={`mb-3 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                            hasEnoughBalance
                              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                              : "border-rose-200 bg-rose-50 text-rose-800"
                          }`}
                        >
                          {hasEnoughBalance
                            ? `Balance check passed: Wallet ₱${wallet.balance.toLocaleString()} − Fee ₱${fee.toLocaleString()} = ₱${(wallet.balance - fee).toLocaleString()} remaining.`
                            : `Insufficient balance: Wallet has ₱${wallet.balance.toLocaleString()}, but fee is ₱${fee.toLocaleString()}. Top up ₱${(fee - wallet.balance).toLocaleString()} above first.`}
                        </div>
                      )}

                      <div className="grid gap-3 md:grid-cols-[180px_1fr_auto] md:items-end">
                        <label className="block min-w-0">
                          <span className="mb-1 block text-xs font-semibold text-[#062b26]">
                            Payment method
                          </span>
                          <select
                            value={chosen}
                            onChange={(e) => {
                              setSelectedMethods((prev) => ({
                                ...prev,
                                [apt.id]: e.target.value,
                              }));
                              setRowErrors((prev) => ({ ...prev, [apt.id]: "" }));
                            }}
                            className="w-full rounded-xl border border-teal-200/80 bg-teal-50/35 px-3 py-2 text-sm font-semibold text-[#062b26] outline-none transition focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-600/15"
                          >
                            {METHODS.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </label>

                        {isWallet ? (
                          <label className="block min-w-0">
                            <span className="mb-1 block text-xs font-semibold text-[#062b26]">
                              4-digit Wallet PIN (Security verification)
                            </span>
                            <input
                              type="password"
                              maxLength={4}
                              value={pinInputs[apt.id] || ""}
                              onChange={(e) => {
                                setPinInputs((prev) => ({
                                  ...prev,
                                  [apt.id]: e.target.value,
                                }));
                                setRowErrors((prev) => ({ ...prev, [apt.id]: "" }));
                              }}
                              placeholder="Enter 4-digit PIN (default: 1234)"
                              className="w-full min-w-0 rounded-xl border border-teal-200/80 bg-teal-50/30 px-3.5 py-2 text-sm font-mono font-medium text-[#062b26] outline-none transition placeholder:font-sans placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-600/15"
                            />
                          </label>
                        ) : isCash ? (
                          <div className="rounded-xl border border-teal-200/70 bg-teal-50/60 px-3.5 py-2 text-xs text-teal-900">
                            No reference number needed. Settle cash at the clinic front desk and
                            staff will confirm your payment.
                          </div>
                        ) : (
                          <label className="block min-w-0">
                            <span className="mb-1 block text-xs font-semibold text-[#062b26]">
                              {chosen} reference number
                            </span>
                            <input
                              type="text"
                              value={referenceInputs[apt.id] || ""}
                              onChange={(e) => {
                                setReferenceInputs((prev) => ({
                                  ...prev,
                                  [apt.id]: e.target.value,
                                }));
                                setRowErrors((prev) => ({ ...prev, [apt.id]: "" }));
                              }}
                              placeholder={`Enter ${chosen} ref # (e.g., 9048-2135-7120)`}
                              className="w-full min-w-0 rounded-xl border border-teal-200/80 bg-teal-50/30 px-3.5 py-2 text-sm font-medium text-[#062b26] outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-600/15"
                            />
                          </label>
                        )}

                        <button
                          type="button"
                          disabled={submittingId === apt.id}
                          onClick={() => handleSubmitPayment(apt, chosen)}
                          className="primary-button whitespace-nowrap px-4 py-2 text-xs disabled:opacity-60"
                        >
                          {getSubmitButtonText(
                            submittingId === apt.id,
                            isWallet,
                            isCash,
                            isVerifying,
                          )}
                        </button>
                      </div>
                    </>
                  )}

                  {rowErrors[apt.id] && (
                    <p className="mt-2.5 text-xs font-medium text-rose-600">{rowErrors[apt.id]}</p>
                  )}
                  {rowSuccess[apt.id] && (
                    <p className="mt-2.5 text-xs font-medium text-teal-700">
                      {rowSuccess[apt.id]}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {activeBills.length === 0 && paidReceipts.length === 0 && (
          <div className="rounded-2xl border border-teal-200/70 bg-gradient-to-b from-white to-teal-50/40 py-12 text-center text-sm text-slate-500">
            No billing records yet.
          </div>
        )}
      </div>

      {/* Compact Billing History (Paid Receipts) */}
      {paidReceipts.length > 0 && (
        <section className="mt-6 rounded-2xl border border-teal-200/80 bg-white p-5 shadow-2xs sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-[.16em] text-teal-800/80">
              Billing History
            </p>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
              {paidReceipts.length} paid
            </span>
          </div>

          <div className="mt-3.5 space-y-2.5">
            {paidReceipts.map((apt) => (
              <div
                key={apt.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/70 bg-emerald-50/35 px-4 py-3 text-sm transition hover:border-emerald-300 hover:bg-emerald-50/60"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {/* Green checkmark circle showing this bill is already paid */}
                  <span
                    aria-label="Paid"
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white shadow-2xs"
                  >
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      className="size-4"
                      aria-hidden="true"
                    >
                      <path
                        d="M4.5 10.5 8.2 14.2 15.5 6.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>

                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#062b26]">
                      {apt.serviceName}
                      {apt.doctorName ? ` — ${apt.doctorName}` : ""}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {apt.date}, {apt.time} · {apt.paymentMethod}
                      {apt.paymentReference ? (
                        <>
                          {" "}
                          · <span className="font-mono text-teal-800">{apt.paymentReference}</span>
                        </>
                      ) : null}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-bold text-[#062b26]">
                    -₱{Number(apt.fee || 0).toLocaleString()}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      className="size-3.5"
                      aria-hidden="true"
                    >
                      <path
                        d="M4.5 10.5 8.2 14.2 15.5 6.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    Paid
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
