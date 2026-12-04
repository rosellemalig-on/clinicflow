// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 9 Reports & Analytics (with Notepad .txt Export)
//
// Data flow:
//   ReportsPage -> state.appointments, state.doctors, state.queue, state.dailyStats
//               (loaded via reportApi.getReportSummary()
//                -> GET /api/reports/summary -> ReportController -> ReportService)
// ============================================================

import { useState } from "react";
import { useClinicFlowStore } from "@/data/clinicFlowStore";
import { getTodayIso } from "@/lib/schedule";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ============================================================
// DATA CALCULATION HELPERS (PLAIN LOOPS FOR EASY DEBUGGING)
// ============================================================

// Groups appointments by service name and returns the Top 5 by visit count
function buildTopServices(appointments) {
  const byService = {};
  for (const apt of appointments) {
    const name = apt.serviceName || "Clinic Visit";
    if (!byService[name]) {
      byService[name] = { name, visits: 0, revenue: 0 };
    }
    byService[name].visits += 1;
    if (apt.paymentStatus === "Paid") {
      byService[name].revenue += Number(apt.fee || 0);
    }
  }
  return Object.values(byService)
    .sort((a, b) => b.visits - a.visits || b.revenue - a.revenue)
    .slice(0, 5);
}

// Groups appointments by doctor name and returns the Top 5 by visit count
function buildTopDoctors(appointments) {
  const byDoctor = {};
  for (const apt of appointments) {
    const name = apt.doctorName || "Unassigned";
    if (!byDoctor[name]) {
      byDoctor[name] = { name, visits: 0, completed: 0, revenue: 0 };
    }
    byDoctor[name].visits += 1;
    if (apt.status === "Completed") {
      byDoctor[name].completed += 1;
    }
    if (apt.paymentStatus === "Paid") {
      byDoctor[name].revenue += Number(apt.fee || 0);
    }
  }
  return Object.values(byDoctor)
    .sort((a, b) => b.visits - a.visits || b.completed - a.completed)
    .slice(0, 5);
}

// Counts filtered appointments across Mon..Sun for the bar chart
function buildDailyVolume(appointments) {
  const counts = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
  for (const apt of appointments) {
    if (!apt.date) continue;
    const parts = String(apt.date).split("-");
    if (parts.length !== 3) continue;
    const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const jsDay = dt.getDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
    const label = jsDay === 0 ? "Sun" : DAY_LABELS[jsDay - 1];
    if (label) {
      counts[label] += 1;
    }
  }
  return DAY_LABELS.map((day) => ({ day, patients: counts[day] }));
}

// Formats a plain-text report and downloads it as a .txt file (opens in Notepad)
function exportReportToNotepad({
  dateRangeLabel,
  doctorLabel,
  totalVisits,
  completedVisits,
  avgWaitMinutes,
  totalCollected,
  walletCollected,
  topServices,
  topDoctors,
  dailyStats,
}) {
  const today = getTodayIso();
  const lines = [
    "============================================================",
    "           CLINICFLOW — REPORTS & PERFORMANCE SUMMARY       ",
    "============================================================",
    `Generated on : ${new Date().toLocaleString()}`,
    `Period       : ${dateRangeLabel}`,
    `Doctor Filter: ${doctorLabel}`,
    "",
    "--- SUMMARY METRICS ----------------------------------------",
    `Total Visits          : ${totalVisits} (${completedVisits} completed)`,
    `Estimated Avg Wait    : ${avgWaitMinutes} min`,
    `Verified Collections  : PHP ${totalCollected.toLocaleString()}`,
    `  - Via Clinic Wallet : PHP ${walletCollected.toLocaleString()}`,
    "",
    "--- TOP 5 SERVICES -----------------------------------------",
  ];

  if (topServices.length === 0) {
    lines.push("  No service bookings recorded for this filter.");
  } else {
    topServices.forEach((svc, idx) => {
      lines.push(
        `  ${idx + 1}. ${svc.name} | Visits: ${svc.visits} | Paid Revenue: PHP ${svc.revenue.toLocaleString()}`,
      );
    });
  }

  lines.push("", "--- TOP 5 DOCTORS ------------------------------------------");
  if (topDoctors.length === 0) {
    lines.push("  No doctor visits recorded for this filter.");
  } else {
    topDoctors.forEach((doc, idx) => {
      const rate = doc.visits > 0 ? Math.round((doc.completed / doc.visits) * 100) : 0;
      lines.push(
        `  ${idx + 1}. ${doc.name} | Visits: ${doc.visits} | Completed: ${doc.completed} (${rate}%)`,
      );
    });
  }

  lines.push("", "--- PATIENTS PER DAY (MON - SUN) ---------------------------");
  for (const item of dailyStats) {
    lines.push(`  ${item.day}: ${item.patients} patient(s)`);
  }
  lines.push("============================================================");

  // Create a plain-text file and trigger browser download (.txt opens in Notepad)
  const content = lines.join("\r\n");
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ClinicFlow-Report-${today}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ============================================================
// MAIN PAGE: STAFF REPORTS & PERFORMANCE SUMMARY
// ============================================================

export default function ReportsPage() {
  const { state } = useClinicFlowStore();
  const [dateRange, setDateRange] = useState("all"); // "all" | "today"
  const [selectedDoctor, setSelectedDoctor] = useState("all");
  const [exportNotice, setExportNotice] = useState("");

  const todayIso = getTodayIso();

  // Step 1: Filter non-cancelled appointments by Period (Today vs All Time) and Doctor
  const filteredAppointments = state.appointments.filter((apt) => {
    if (apt.status === "Cancelled") return false;
    if (dateRange === "today" && apt.date !== todayIso) return false;
    if (selectedDoctor !== "all" && apt.doctorName !== selectedDoctor) return false;
    return true;
  });

  // Step 2: Compute Summary Metrics
  const totalVisits = filteredAppointments.length;
  let completedVisits = 0;
  let totalCollected = 0;
  let walletCollected = 0;

  for (const apt of filteredAppointments) {
    if (apt.status === "Completed") {
      completedVisits += 1;
    }
    if (apt.paymentStatus === "Paid") {
      const fee = Number(apt.fee || 0);
      totalCollected += fee;
      if (apt.paymentMethod === "Clinic Wallet") {
        walletCollected += fee;
      }
    }
  }

  // Estimate average queue wait time from live waiting entries
  const matchingWaitingEntries = (state.queue.entries || []).filter((e) => {
    if (e.status !== "Waiting") return false;
    if (selectedDoctor !== "all" && e.doctorName !== selectedDoctor) return false;
    return true;
  });
  const minsPerPatient = Number(state.queue.avgMinutesPerPatient || 5);
  const avgWaitMinutes =
    matchingWaitingEntries.length > 0
      ? Math.round(((matchingWaitingEntries.length + 1) / 2) * minsPerPatient)
      : minsPerPatient;

  // Step 3: Build Top 5 Services, Top 5 Doctors, and Daily Volume chart
  const topServices = buildTopServices(filteredAppointments);
  const topDoctors = buildTopDoctors(filteredAppointments);
  const dailyStats =
    dateRange === "all" && selectedDoctor === "all" && state.dailyStats.length > 0
      ? state.dailyStats
      : buildDailyVolume(filteredAppointments);

  let peakPatients = 0;
  for (const item of dailyStats) {
    const count = Number(item.patients || 0);
    if (count > peakPatients) {
      peakPatients = count;
    }
  }
  const maxBarPatients = Math.max(1, peakPatients);

  // Build list of doctors for the dropdown filter
  const doctorNames = Array.from(
    new Set([
      ...state.doctors.map((d) => d.name).filter(Boolean),
      ...state.appointments.map((a) => a.doctorName).filter(Boolean),
    ]),
  );

  // Trigger Notepad (.txt) export
  const handleExportTxt = () => {
    exportReportToNotepad({
      dateRangeLabel: dateRange === "today" ? `Today (${todayIso})` : "All Recorded Dates",
      doctorLabel: selectedDoctor === "all" ? "All Doctors" : selectedDoctor,
      totalVisits,
      completedVisits,
      avgWaitMinutes,
      totalCollected,
      walletCollected,
      topServices,
      topDoctors,
      dailyStats,
    });
    setExportNotice(`Exported ClinicFlow-Report-${todayIso}.txt (ready to open in Notepad).`);
  };

  return (
    <div className="mx-auto max-w-6xl">
      {/* Header Banner with Period Toggle, Doctor Filter & Export (.txt) Button */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#052622] via-[#073630] to-[#0d544b] p-6 text-white shadow-xl shadow-teal-950/15 sm:p-7">
        <div className="pointer-events-none absolute -right-14 -top-14 size-56 rounded-full bg-teal-400/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 size-48 rounded-full bg-emerald-300/10 blur-2xl" />

        <div className="relative">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.18em] text-teal-300">
                Clinic insights
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Reports &amp; Performance Summary
              </h1>
              <p className="mt-1.5 text-xs text-teal-100/85 sm:text-sm">
                Filter visits by date or doctor, review top services and collections, and export to
                Notepad (.txt).
              </p>
            </div>

            {/* Filter & Export Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-white/15 bg-white/10 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setDateRange("all")}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    dateRange === "all"
                      ? "bg-white text-[#052622] shadow-xs"
                      : "text-teal-100 hover:text-white"
                  }`}
                >
                  All Time
                </button>
                <button
                  type="button"
                  onClick={() => setDateRange("today")}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    dateRange === "today"
                      ? "bg-white text-[#052622] shadow-xs"
                      : "text-teal-100 hover:text-white"
                  }`}
                >
                  Today
                </button>
              </div>

              <select
                aria-label="Filter report by doctor"
                value={selectedDoctor}
                onChange={(e) => setSelectedDoctor(e.target.value)}
                className="rounded-xl border border-white/20 bg-[#073630] px-3 py-2 text-xs font-semibold text-white outline-none transition focus:border-teal-300"
              >
                <option value="all">Filter by Doctor (All)</option>
                {doctorNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleExportTxt}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-400 px-4 py-2 text-xs font-extrabold text-[#052622] shadow-sm transition hover:bg-teal-300"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="size-3.5"
                  aria-hidden="true"
                >
                  <path d="M12 3v12m0 0-4-4m4 4 4-4M4 19h16" />
                </svg>
                Export Report (.txt)
              </button>
            </div>
          </div>

          {/* 3 Summary Stat Tiles */}
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-teal-300/30 bg-white/10 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-teal-200">
                Total Visits ({dateRange === "today" ? "Today" : "All"})
              </p>
              <p className="mt-1 text-3xl font-extrabold text-white">{totalVisits}</p>
              <p className="mt-1 text-xs text-teal-100/80">{completedVisits} completed</p>
            </div>

            <div className="rounded-xl border border-sky-300/30 bg-sky-400/15 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-200">
                Queue Avg Wait
              </p>
              <p className="mt-1 text-3xl font-extrabold text-white">{avgWaitMinutes} min</p>
              <p className="mt-1 text-xs text-sky-100/80">
                {matchingWaitingEntries.length} currently waiting
              </p>
            </div>

            <div className="rounded-xl border border-emerald-300/30 bg-emerald-400/15 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                Verified Collections
              </p>
              <p className="mt-1 text-3xl font-extrabold text-white">
                ₱{totalCollected.toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-emerald-100/85">
                Clinic Wallet: ₱{walletCollected.toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </section>

      {exportNotice && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          <span>{exportNotice}</span>
          <button
            type="button"
            onClick={() => setExportNotice("")}
            className="text-emerald-700 hover:text-emerald-950"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Side-by-Side Breakdown Tables: Top 5 Services & Top 5 Doctors */}
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        {/* Top 5 Services */}
        <section className="rounded-2xl border border-teal-200/80 bg-white p-5 shadow-2xs sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#062b26]">Top 5 Services</h2>
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
              By visits
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="pb-2.5">Service</th>
                  <th className="pb-2.5 text-center">Visits</th>
                  <th className="pb-2.5 text-right">Paid Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topServices.map((svc) => (
                  <tr key={svc.name}>
                    <td className="py-3 font-semibold text-[#062b26]">{svc.name}</td>
                    <td className="py-3 text-center font-medium text-slate-700">{svc.visits}</td>
                    <td className="py-3 text-right font-bold text-teal-800">
                      ₱{svc.revenue.toLocaleString()}
                    </td>
                  </tr>
                ))}
                {topServices.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-xs text-slate-400">
                      No service data for this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Top 5 Doctors */}
        <section className="rounded-2xl border border-teal-200/80 bg-white p-5 shadow-2xs sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#062b26]">Top 5 Doctors</h2>
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
              Workload &amp; completion
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="pb-2.5">Doctor</th>
                  <th className="pb-2.5 text-center">Visits</th>
                  <th className="pb-2.5 text-right">Completion Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topDoctors.map((doc) => {
                  const rate = doc.visits > 0 ? Math.round((doc.completed / doc.visits) * 100) : 0;
                  return (
                    <tr key={doc.name}>
                      <td className="py-3 font-semibold text-[#062b26]">{doc.name}</td>
                      <td className="py-3 text-center font-medium text-slate-700">{doc.visits}</td>
                      <td className="py-3 text-right">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                          {rate}% ({doc.completed}/{doc.visits})
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {topDoctors.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-xs text-slate-400">
                      No doctor visit data for this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Bar Chart: Patients Per Day */}
      <section className="mt-6 rounded-2xl border border-teal-200/80 border-l-4 border-l-teal-600 bg-gradient-to-b from-white to-teal-50/35 p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#062b26]">Patients Per Day</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Daily clinic volume with peak day highlighted
            </p>
          </div>
          <span className="rounded-full bg-teal-100 px-3 py-1 text-xs font-bold text-teal-800">
            Peak: {peakPatients} patient{peakPatients === 1 ? "" : "s"}
          </span>
        </div>

        <div
          className="mt-5 grid h-52 items-end gap-2 border-b border-teal-200/80 pt-4 sm:gap-3"
          style={{ gridTemplateColumns: `repeat(${dailyStats.length}, minmax(0, 1fr))` }}
        >
          {dailyStats.map((item) => {
            const count = Number(item.patients || 0);
            const heightPct = Math.round((count / maxBarPatients) * 100);
            const isPeak = count > 0 && count === peakPatients;
            return (
              <div key={item.day} className="flex h-full flex-col items-center justify-end">
                <span
                  className={`mb-1.5 text-xs font-bold ${
                    isPeak ? "text-amber-700" : "text-[#062b26]"
                  }`}
                >
                  {item.patients}
                </span>
                <div
                  className={`w-full max-w-[46px] rounded-t-xl shadow-2xs transition-all ${
                    isPeak
                      ? "bg-gradient-to-t from-amber-500 to-amber-300"
                      : "bg-gradient-to-t from-[#052622] via-teal-700 to-teal-500"
                  }`}
                  style={{ height: `${heightPct}%`, minHeight: 10 }}
                />
              </div>
            );
          })}
        </div>

        <div
          className="mt-2.5 grid gap-2 sm:gap-3"
          style={{ gridTemplateColumns: `repeat(${dailyStats.length}, minmax(0, 1fr))` }}
        >
          {dailyStats.map((item) => (
            <div
              key={item.day}
              className="text-center text-xs font-semibold text-teal-900/75 sm:text-sm"
            >
              {item.day}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
