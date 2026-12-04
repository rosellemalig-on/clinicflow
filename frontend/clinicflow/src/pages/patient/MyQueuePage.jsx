// ============================================================
// OWNER   : Lepon
// FEATURE : Feature 5 & 6 — My Queue & Appointment History
//
// Data flow:
//   - Live queue tickets : myQueueApi.getMyQueue() -> GET /api/patient/queue -> QueueService
//   - Cancel appointment : clinicFlowStore.cancelAppointment()
//                          -> PATCH /api/appointments/{id}/cancel -> AppointmentService
// ============================================================

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LockIcon } from "@/components/common/ChangePasswordModal";
import { useClinicFlowStore } from "@/data/clinicFlowStore";

const CANCEL_CUTOFF_MS = 20 * 60 * 1000; // 20 minutes in milliseconds

const HISTORY_FILTERS = [
  { key: "all", label: "All" },
  { key: "Confirmed", label: "Upcoming" },
  { key: "Completed", label: "Completed" },
  { key: "Cancelled", label: "Cancelled" },
];

// ============================================================
// HELPER FUNCTIONS (DATE PARSING, CANCELLATION RULES, STYLING)
// ============================================================

// Converts an appointment's scheduledAt or date+time into a timestamp (ms)
function parseScheduledTimestamp(apt) {
  if (!apt) return null;

  if (apt.scheduledAt) {
    const match = String(apt.scheduledAt).match(
      /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/,
    );
    if (match) {
      const [, y, m, d, hh, mm, ss = "0"] = match;
      return new Date(
        Number(y),
        Number(m) - 1,
        Number(d),
        Number(hh),
        Number(mm),
        Number(ss),
      ).getTime();
    }
  }

  if (apt.date && apt.time) {
    const dateParts = String(apt.date).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const timeParts = String(apt.time)
      .trim()
      .match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (dateParts && timeParts) {
      let hours = Number(timeParts[1]);
      const minutes = Number(timeParts[2]);
      const meridiem = timeParts[3].toUpperCase();
      if (meridiem === "PM" && hours !== 12) hours += 12;
      if (meridiem === "AM" && hours === 12) hours = 0;
      return new Date(
        Number(dateParts[1]),
        Number(dateParts[2]) - 1,
        Number(dateParts[3]),
        hours,
        minutes,
        0,
      ).getTime();
    }
  }

  return null;
}

// Checks whether the patient is allowed to cancel this appointment right now
function getCancellationState(apt, nowMs, queueStatus = null) {
  if (!apt || apt.status !== "Confirmed") {
    return { canCancel: false, locked: false, passed: false, reason: "" };
  }

  if (queueStatus === "Serving") {
    return {
      canCancel: false,
      locked: true,
      passed: false,
      reason: "Currently being served — cannot cancel",
    };
  }

  const scheduledMs = parseScheduledTimestamp(apt);
  if (scheduledMs == null) {
    return { canCancel: true, locked: false, passed: false, reason: "" };
  }

  const msRemaining = scheduledMs - nowMs;
  if (msRemaining <= 0) {
    return {
      canCancel: false,
      locked: true,
      passed: true,
      reason: "Scheduled time has passed",
    };
  }

  if (msRemaining <= CANCEL_CUTOFF_MS) {
    const minsLeft = Math.max(1, Math.ceil(msRemaining / 60000));
    return {
      canCancel: false,
      locked: true,
      passed: false,
      reason: `Cannot cancel within 20 mins (${minsLeft}m left)`,
    };
  }

  return { canCancel: true, locked: false, passed: false, reason: "" };
}

function getTicketHeadline(ticket) {
  const { status, peopleAhead } = ticket;
  if (status === "Completed") return "Visit completed";
  if (status === "On Hold") return "Your queue ticket is on hold";
  if (status === "Skipped") return "Ticket skipped — please check with front desk";
  if (status === "Serving") return "It's your turn now!";
  if (peopleAhead <= 1) return "You are next in line";
  if (peopleAhead <= 3) return "Approaching — stay near the clinic";
  return "In queue";
}

function getTicketProgressPercent(ticket) {
  const rawProgress = Number(ticket.progressPercent ?? 0);
  if (!ticket.active) {
    return ticket.status === "Completed" ? 100 : 0;
  }
  if (rawProgress >= 100) {
    return 100;
  }
  return Math.max(8, rawProgress);
}

function getHistoryCardClasses(status) {
  if (status === "Completed") {
    return "border-emerald-200/80 border-l-emerald-500 bg-gradient-to-r from-emerald-50/40 to-white";
  }
  if (status === "Cancelled") {
    return "border-rose-200/80 border-l-rose-400 bg-gradient-to-r from-rose-50/40 to-white";
  }
  return "border-teal-200/80 border-l-teal-600 bg-gradient-to-r from-teal-50/45 to-white";
}

function getHistoryBadgeClasses(status) {
  if (status === "Completed") return "bg-emerald-100 text-emerald-800";
  if (status === "Cancelled") return "bg-rose-100 text-rose-700";
  return "bg-teal-100 text-teal-800";
}

// ============================================================
// 3-STEP VISUAL QUEUE TRACKER (Checked In -> Up Next -> In Consultation)
// ============================================================

function getQueueSteps(ticket) {
  const status = ticket.status;
  const peopleAhead = Number(ticket.peopleAhead ?? 0);

  const isCompleted = status === "Completed";
  const isServing = status === "Serving";
  const isUpNext = status === "Waiting" && peopleAhead <= 1;

  return [
    {
      label: "Checked In",
      state: status === "Skipped" ? "pending" : "done",
    },
    {
      label: "Up Next",
      state: isCompleted || isServing ? "done" : isUpNext ? "current" : "pending",
    },
    {
      label: "In Consultation",
      state: isCompleted ? "done" : isServing ? "current" : "pending",
    },
  ];
}

function QueueStepTracker({ ticket }) {
  const steps = getQueueSteps(ticket);

  return (
    <div className="mt-5 rounded-xl border border-white/10 bg-white/5 px-4 py-4">
      <div className="flex items-start justify-between">
        {steps.map((step, index) => {
          const isDone = step.state === "done";
          const isCurrent = step.state === "current";
          const nextStepActive =
            index < steps.length - 1 &&
            (steps[index + 1].state === "done" || steps[index + 1].state === "current");

          return (
            <div key={step.label} className="flex flex-1 items-start">
              <div className="flex flex-col items-center text-center">
                <div
                  className={`flex size-8 items-center justify-center rounded-full transition ${
                    isDone
                      ? "bg-teal-400 text-[#052622]"
                      : isCurrent
                        ? "bg-white text-[#052622] ring-4 ring-teal-300/35"
                        : "border-2 border-white/25 bg-white/5 text-white/40"
                  }`}
                >
                  {isDone ? (
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      className="size-4"
                      aria-hidden="true"
                    >
                      <path d="M4.5 10.5 8.2 14.2 15.5 6.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : isCurrent ? (
                    <span className="size-2.5 rounded-full bg-[#052622]" />
                  ) : (
                    <span className="size-2 rounded-full bg-white/30" />
                  )}
                </div>
                <span
                  className={`mt-2 text-[11px] sm:text-xs ${
                    isCurrent
                      ? "font-extrabold text-white"
                      : isDone
                        ? "font-semibold text-teal-200"
                        : "font-medium text-teal-100/55"
                  }`}
                >
                  {step.label}
                </span>
              </div>

              {index < steps.length - 1 && (
                <div className="mt-4 flex-1 px-2">
                  <div
                    className={`h-0.5 w-full rounded-full ${
                      isDone && nextStepActive ? "bg-teal-300" : "bg-white/20"
                    }`}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================
// LIVE QUEUE TICKET CARD (ONE CARD PER DOCTOR QUEUE)
// ============================================================

function QueueTicketCard({
  ticket,
  appointment,
  nowMs,
  avgMinutes,
  confirmingId,
  setConfirmingId,
  cancellingId,
  onConfirmCancel,
}) {
  const finished = ticket.status === "Completed" || ticket.status === "Skipped";
  const peopleAhead = Number(ticket.peopleAhead ?? 0);
  const progressPct = getTicketProgressPercent(ticket);
  const cancelState = getCancellationState(appointment, nowMs, ticket.status);
  const confirmKey = `hero-${appointment?.id}`;

  return (
    <section className="rounded-2xl bg-gradient-to-br from-[#052622] via-[#073630] to-[#0d544b] p-5 text-white shadow-xl shadow-teal-950/15 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[.12em] text-teal-200/80">
            {(ticket.serviceName || "CLINIC QUEUE").toUpperCase()}
            {ticket.doctorName ? ` · ${ticket.doctorName.toUpperCase()}` : ""}
          </p>
          <p className="mt-1 text-lg font-bold sm:text-xl">{getTicketHeadline(ticket)}</p>
          {ticket.doctorName && (
            <p className="mt-1 text-xs text-teal-200/85">{ticket.doctorName}&apos;s queue</p>
          )}
          {appointment && ticket.active && (
            <p className="mt-0.5 text-xs text-teal-200/85">
              Scheduled: {appointment.date} at {appointment.time}
            </p>
          )}
        </div>
        <span className="shrink-0 rounded-full bg-teal-400 px-3 py-1 text-xs font-bold text-[#062b26]">
          {ticket.status || "Live Status"}
        </span>
      </div>

      {/* 3-Step Visual Queue Progress (Checked In -> Up Next -> In Consultation) */}
      <QueueStepTracker ticket={ticket} />

      {/* 4 Live Queue Numbers */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl bg-white p-4 text-[#062b26]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Your Number
          </p>
          <p className="mt-1.5 text-2xl font-extrabold sm:text-3xl">{ticket.code}</p>
        </div>
        <div className="rounded-xl bg-[#0f766e] p-4 text-white">
          <p className="text-[11px] font-bold uppercase tracking-wider text-teal-100/85">
            Now Serving
          </p>
          <p className="mt-1.5 text-2xl font-extrabold sm:text-3xl">
            {ticket.nowServingCode || "—"}
          </p>
        </div>
        <div className="rounded-xl bg-[#113e38] p-4 text-white">
          <p className="text-[11px] font-bold uppercase tracking-wider text-teal-100/80">
            People Ahead
          </p>
          <p className="mt-1.5 text-2xl font-extrabold sm:text-3xl">
            {finished ? 0 : peopleAhead}
          </p>
        </div>
        <div className="rounded-xl bg-[#fde68a] p-4 text-[#062b26]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#5b4b12]">Est. Wait</p>
          <p className="mt-1.5 text-2xl font-extrabold sm:text-3xl">
            {finished ? "0 min" : `${peopleAhead * (avgMinutes || 5)} min`}
          </p>
        </div>
      </div>

      {/* Queue Progress Bar */}
      <div className="mt-6">
        <div className="mb-2 flex items-center justify-between text-xs font-medium text-teal-100 sm:text-sm">
          <span>Queue Progress Toward Your Turn</span>
          <strong className="text-white">{progressPct}%</strong>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full rounded-full bg-teal-300 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Self-Cancellation Control (up to 20 minutes before schedule) */}
      {ticket.active && appointment && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4">
          {cancelState.canCancel ? (
            confirmingId === confirmKey ? (
              <>
                <p className="text-xs font-medium text-amber-200">
                  Cancel {appointment.serviceName} ({appointment.date} at {appointment.time})?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingId(null)}
                    className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                  >
                    Keep appointment
                  </button>
                  <button
                    type="button"
                    disabled={cancellingId === appointment.id}
                    onClick={() => onConfirmCancel(appointment)}
                    className="rounded-lg bg-rose-500 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-rose-600 disabled:opacity-60"
                  >
                    {cancellingId === appointment.id ? "Cancelling..." : "Yes, cancel"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs text-teal-100/80">
                  Need to reschedule? You can cancel up to 20 minutes before your appointment.
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmingId(confirmKey)}
                  className="rounded-xl border border-rose-300/45 bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-100 transition hover:bg-rose-500/35"
                >
                  Cancel appointment
                </button>
              </>
            )
          ) : (
            <p
              className={
                cancelState.passed
                  ? "inline-flex items-center gap-1.5 rounded-lg border border-rose-400/50 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200"
                  : "text-xs font-medium text-amber-200/95"
              }
            >
              {cancelState.passed && <LockIcon />}
              <span>Cancellation locked: {cancelState.reason}</span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

// ============================================================
// MAIN PAGE: MY QUEUE & APPOINTMENT HISTORY
// ============================================================

export default function MyQueuePage() {
  const { state, cancelAppointment } = useClinicFlowStore();
  const [activeTab, setActiveTab] = useState("queue");
  const [historyFilter, setHistoryFilter] = useState("all");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmingId, setConfirmingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [cancelFeedback, setCancelFeedback] = useState(null);

  // Refresh the local clock every 30 seconds so the 20-minute cancel cutoff stays accurate
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const { avgMinutesPerPatient } = state.queue;

  // Hide cancelled tickets from the live queue tracker cards
  const tickets = (state.queue.tickets || []).filter((t) => t.status !== "Cancelled");

  const findAppointmentForTicket = (ticket) =>
    state.appointments.find((a) => a.appointmentId === ticket.appointmentId) || null;

  // Show an alert banner if the patient is next or within 3 people of their turn
  const approachingAlert = state.notifications.find(
    (n) => !n.read && !n.expired && (n.type === "approaching" || n.type === "next"),
  );
  const soonTicket = tickets.find(
    (tk) => tk.active && tk.status === "Waiting" && tk.peopleAhead <= 3,
  );
  const showQueueAlert = Boolean(approachingAlert) || Boolean(soonTicket);

  const filteredAppointments = state.appointments.filter((apt) =>
    historyFilter === "all" ? true : apt.status === historyFilter,
  );

  // Calls the backend to cancel the appointment and release its time slot
  const handleConfirmCancel = async (apt) => {
    setCancelFeedback(null);
    setCancellingId(apt.id);
    try {
      await cancelAppointment(apt.id);
      setConfirmingId(null);
      setCancelFeedback({
        type: "success",
        text: `Cancelled ${apt.serviceName} (${apt.date} at ${apt.time}). Your slot has been released.`,
      });
    } catch (err) {
      setCancelFeedback({
        type: "error",
        text: err.message || "Unable to cancel this appointment.",
      });
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <p className="eyebrow">Live queue &amp; visit log</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#062b26] sm:text-3xl">
        Queue &amp; Appointment History
      </h1>
      <p className="mt-1.5 text-sm text-slate-500">
        Each doctor has their own queue, so you get a separate tracker for every doctor you are
        booked with. Cancel upcoming appointments up to 20 minutes before schedule.
      </p>

      {/* Section Switcher Tabs (matches Notifications tab style) */}
      <div className="mt-5 flex flex-wrap gap-2">
        {[
          { key: "queue", label: "Live Queue", count: tickets.length },
          { key: "history", label: "Appointment History", count: state.appointments.length },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                isActive
                  ? "bg-[#052622] text-white shadow-xs"
                  : "border border-teal-200/80 bg-white text-slate-700 hover:border-teal-500 hover:bg-teal-50/60"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  isActive ? "bg-teal-400 text-[#052622]" : "bg-teal-50 text-teal-800"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {cancelFeedback && (
        <div
          className={`mt-5 rounded-xl border px-4 py-3 text-sm font-medium shadow-2xs ${
            cancelFeedback.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-800"
          }`}
        >
          {cancelFeedback.text}
        </div>
      )}

      {/* TAB 1: LIVE QUEUE */}
      {activeTab === "queue" && (
        <>
          {/* Approaching / Next-in-Line Banner (pinned at the top so it's seen right away) */}
          {showQueueAlert && (
            <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-2xs">
              <p className="text-sm font-bold">
                {approachingAlert?.title ||
                  (soonTicket?.peopleAhead === 0
                    ? "You are next in line"
                    : "Your turn is approaching")}
              </p>
              <p className="mt-1 text-sm text-amber-900">
                {approachingAlert
                  ? approachingAlert.message
                  : `${soonTicket.doctorName}: now serving ${soonTicket.nowServingCode || "—"}. ${soonTicket.peopleAhead} patient(s) ahead of ${soonTicket.code}.`}
              </p>
            </div>
          )}

          {/* Live Queue Ticket Cards */}
          {tickets.length > 0 ? (
            <div className="mt-6 space-y-5">
              {tickets.map((ticket) => (
                <QueueTicketCard
                  key={ticket.queueEntryId}
                  ticket={ticket}
                  appointment={findAppointmentForTicket(ticket)}
                  nowMs={nowMs}
                  avgMinutes={avgMinutesPerPatient}
                  confirmingId={confirmingId}
                  setConfirmingId={setConfirmingId}
                  cancellingId={cancellingId}
                  onConfirmCancel={handleConfirmCancel}
                />
              ))}
            </div>
          ) : (
            <section className="mt-6 rounded-2xl bg-gradient-to-br from-[#052622] via-[#073630] to-[#0d544b] p-5 text-white shadow-xl shadow-teal-950/15 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold tracking-[.12em] text-teal-200/80">
                    CLINIC QUEUE
                  </p>
                  <p className="mt-1 text-lg font-bold sm:text-xl">No active queue ticket yet</p>
                </div>
                <span className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white">
                  Not in Queue
                </span>
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
                <p className="text-sm text-teal-100/90">
                  Each doctor has their own queue. Book an appointment to receive your live queue
                  number for that doctor.
                </p>
                <Link
                  to="/patient/book"
                  className="inline-flex shrink-0 items-center rounded-xl bg-teal-400 px-4 py-2.5 text-xs font-bold text-[#062b26] transition hover:bg-teal-300"
                >
                  Book an appointment →
                </Link>
              </div>
            </section>
          )}
        </>
      )}

      {/* TAB 2: APPOINTMENT HISTORY */}
      {activeTab === "history" && (
        <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#062b26]">Appointment History</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {state.appointments.length}{" "}
              {state.appointments.length === 1 ? "recorded visit" : "recorded visits"} · Cancel
              upcoming visits anytime until 20 mins before schedule
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {HISTORY_FILTERS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setHistoryFilter(tab.key)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  historyFilter === tab.key
                    ? "bg-[#052622] text-white"
                    : "border border-slate-300 bg-white text-slate-600 hover:border-teal-600"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {filteredAppointments.map((apt) => {
            const isCurrentlyServing = tickets.some(
              (tk) => tk.status === "Serving" && tk.appointmentId === apt.appointmentId,
            );
            const cancelState = getCancellationState(
              apt,
              nowMs,
              isCurrentlyServing ? "Serving" : null,
            );
            const isConfirmingRow = confirmingId === `row-${apt.id}`;

            return (
              <div
                key={apt.id}
                className={`rounded-2xl border border-l-4 p-4 shadow-2xs sm:p-5 ${getHistoryCardClasses(
                  apt.status,
                )}`}
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <p className="font-bold text-[#062b26]">{apt.serviceName}</p>
                    <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                      {apt.doctorName} · {apt.date} at {apt.time} · Queue {apt.queueNumber}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${getHistoryBadgeClasses(
                        apt.status,
                      )}`}
                    >
                      {apt.status}
                    </span>
                    <span className="font-bold text-[#062b26]">
                      ₱{Number(apt.fee || 0).toLocaleString()}
                    </span>

                    {apt.paymentStatus === "Paid" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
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
                    )}

                    {cancelState.canCancel && !isConfirmingRow && (
                      <button
                        type="button"
                        onClick={() => setConfirmingId(`row-${apt.id}`)}
                        className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:border-rose-400 hover:bg-rose-100"
                      >
                        Cancel
                      </button>
                    )}

                    {cancelState.locked && (
                      <span
                        title={cancelState.reason}
                        className={
                          cancelState.passed
                            ? "inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-800"
                            : "rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                        }
                      >
                        {cancelState.passed && <LockIcon className="size-3 shrink-0" />}
                        {cancelState.reason}
                      </span>
                    )}
                  </div>
                </div>

                {isConfirmingRow && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rose-200/70 pt-3">
                    <p className="text-xs font-semibold text-rose-800">
                      Are you sure you want to cancel this appointment?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmingId(null)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        disabled={cancellingId === apt.id}
                        onClick={() => handleConfirmCancel(apt)}
                        className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
                      >
                        {cancellingId === apt.id ? "Cancelling..." : "Confirm cancel"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {filteredAppointments.length === 0 && (
            <div className="rounded-2xl border border-teal-200/70 bg-gradient-to-b from-white to-teal-50/40 py-10 text-center text-sm text-slate-500">
              {state.appointments.length === 0
                ? "No recorded appointments yet."
                : "No appointments match this filter."}
            </div>
          )}
        </div>
        </section>
      )}
    </div>
  );
}
