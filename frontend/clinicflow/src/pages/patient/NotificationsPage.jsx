// ============================================================
// OWNER   : Lepon
// FEATURE : Feature 4 Notifications
//
// Data flow:
//   NotificationsPage -> clinicFlowStore (markNotificationRead / markAllNotificationsRead)
//                     -> notificationApi.js
//                     -> /api/notifications (NotificationController)
//                     -> NotificationService.java
// ============================================================

import { useEffect, useState } from "react";
import { useClinicFlowStore } from "@/data/clinicFlowStore";
import {
  isNotificationSoundEnabled,
  playNotificationSound,
  setNotificationSoundEnabled,
} from "@/utils/notificationSound";

const FILTER_TABS = [
  { key: "all", label: "All" },
  { key: "approaching", label: "Turn Approaching" },
  { key: "next", label: "Next in Line" },
  { key: "update", label: "Appointment Updates" },
];

// Visual badge & card styling for each notification category
const TYPE_STYLES = {
  approaching: {
    label: "Turn Approaching",
    badge: "bg-amber-100 text-amber-900",
    stripe: "border-l-amber-500",
    unreadCard: "border-amber-300/90 bg-gradient-to-r from-amber-50/90 to-white",
    readCard: "border-slate-200/80 bg-white",
    dot: "bg-amber-500",
  },
  next: {
    label: "Next in Line",
    badge: "bg-teal-100 text-teal-900",
    stripe: "border-l-teal-600",
    unreadCard: "border-teal-300 bg-gradient-to-r from-teal-50/90 to-white",
    readCard: "border-slate-200/80 bg-white",
    dot: "bg-teal-500",
  },
  update: {
    label: "Appointment Update",
    badge: "bg-indigo-100 text-indigo-900",
    stripe: "border-l-indigo-500",
    unreadCard: "border-indigo-200 bg-gradient-to-r from-indigo-50/75 to-white",
    readCard: "border-slate-200/80 bg-white",
    dot: "bg-indigo-500",
  },
};

const EXPIRED_STYLE = {
  label: "Past Queue Alert",
  badge: "bg-slate-100 text-slate-600",
  stripe: "border-l-slate-400",
  unreadCard: "border-slate-200/80 bg-slate-50/70",
  readCard: "border-slate-200/80 bg-white",
  dot: "bg-slate-400",
};

export default function NotificationsPage() {
  const { state, markNotificationRead, markAllNotificationsRead } = useClinicFlowStore();
  const [filter, setFilter] = useState("all");
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState(null);

  // Keep the sound toggle synced if changed from another part of the app
  useEffect(() => {
    const syncSoundPreference = (event) => {
      if (typeof event.detail === "boolean") {
        setSoundEnabled(event.detail);
      } else {
        setSoundEnabled(isNotificationSoundEnabled());
      }
    };
    window.addEventListener("clinicflow:sound-pref", syncSoundPreference);
    return () => window.removeEventListener("clinicflow:sound-pref", syncSoundPreference);
  }, []);

  // Toggle live chime alerts on/off
  const handleToggleSound = () => {
    const nextValue = !soundEnabled;
    setSoundEnabled(nextValue);
    setNotificationSoundEnabled(nextValue);
    if (nextValue) {
      playNotificationSound("update", { force: true });
    }
  };

  // Play a sample notification sound
  const handleTestSound = () => {
    playNotificationSound("next", { force: true });
  };

  // Mark one notification as read via the backend
  const handleMarkRead = async (id) => {
    setActionError("");
    setBusyId(id);
    try {
      await markNotificationRead(id);
    } catch (err) {
      setActionError(err.message || "Unable to mark notification as read.");
    } finally {
      setBusyId(null);
    }
  };

  // Mark every unread notification as read via the backend
  const handleMarkAllRead = async () => {
    setActionError("");
    setBusyId("all");
    try {
      await markAllNotificationsRead();
    } catch (err) {
      setActionError(err.message || "Unable to mark all notifications as read.");
    } finally {
      setBusyId(null);
    }
  };

  // Compute counts and visible list for the active filter tab
  const unreadCount = state.notifications.filter((n) => !n.read).length;
  const visibleNotifications = state.notifications.filter((n) =>
    filter === "all" ? true : n.type === filter,
  );

  const filterCounts = {
    all: state.notifications.length,
    approaching: state.notifications.filter((n) => n.type === "approaching").length,
    next: state.notifications.filter((n) => n.type === "next").length,
    update: state.notifications.filter((n) => n.type === "update").length,
  };

  return (
    <div className="mx-auto max-w-4xl">
      {/* Notifications Header Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#052622] via-[#073630] to-[#0d544b] p-6 text-white shadow-xl shadow-teal-950/15 sm:p-7">
        <div className="pointer-events-none absolute -right-14 -top-14 size-56 rounded-full bg-teal-400/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 size-48 rounded-full bg-emerald-300/10 blur-2xl" />

        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.18em] text-teal-300">
              Queue &amp; appointment alerts
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Notifications
              </h1>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  unreadCount > 0
                    ? "bg-amber-300 text-[#052622]"
                    : "border border-white/15 bg-white/10 text-teal-100"
                }`}
              >
                {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
              </span>
            </div>
            <p className="mt-2 text-xs text-teal-100/80">
              Live chime alerts play automatically whenever a new clinic update or queue call arrives.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-pressed={soundEnabled}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                soundEnabled
                  ? "bg-teal-400 text-[#052622] hover:bg-teal-300"
                  : "border border-white/20 bg-white/10 text-teal-100 hover:bg-white/15"
              }`}
            >
              <span aria-hidden="true">{soundEnabled ? "🔔" : "🔕"}</span>
              {soundEnabled ? "Sound: On" : "Sound: Muted"}
            </button>
            <button
              type="button"
              onClick={handleTestSound}
              className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              Test sound
            </button>
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={unreadCount === 0 || busyId === "all"}
              className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busyId === "all" ? "Marking..." : "Mark all read"}
            </button>
          </div>
        </div>
      </section>

      {actionError && (
        <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {actionError}
        </div>
      )}

      {/* Category Filter Tabs */}
      <div className="mt-5 flex flex-wrap gap-2">
        {FILTER_TABS.map((tab) => {
          const isActive = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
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
                {filterCounts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Notification Cards */}
      <div className="mt-5 space-y-3">
        {visibleNotifications.map((item) => {
          const style = item.expired
            ? EXPIRED_STYLE
            : TYPE_STYLES[item.type] || TYPE_STYLES.update;
          return (
            <div
              key={item.id}
              className={`flex flex-col justify-between gap-3 rounded-2xl border border-l-4 p-4 shadow-2xs transition sm:flex-row sm:items-start sm:p-5 ${
                style.stripe
              } ${item.read ? style.readCard : style.unreadCard}`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {!item.read && (
                    <span
                      className={`size-2 rounded-full ${style.dot}`}
                      aria-label="Unread notification"
                    />
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${style.badge}`}
                  >
                    {style.label}
                  </span>
                  <span className="text-xs font-medium text-slate-500">{item.time}</span>
                </div>
                <p className="mt-2 font-bold text-[#062b26]">{item.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{item.message}</p>
              </div>

              {!item.read && (
                <button
                  type="button"
                  disabled={busyId === item.id || busyId === "all"}
                  onClick={() => handleMarkRead(item.id)}
                  className="self-start whitespace-nowrap rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-teal-800 disabled:opacity-60"
                >
                  {busyId === item.id ? "Saving..." : "Mark read"}
                </button>
              )}
            </div>
          );
        })}

        {visibleNotifications.length === 0 && (
          <div className="rounded-2xl border border-teal-200/70 bg-gradient-to-b from-white to-teal-50/40 py-12 text-center text-sm text-slate-500">
            No notifications in this category.
          </div>
        )}
      </div>
    </div>
  );
}
