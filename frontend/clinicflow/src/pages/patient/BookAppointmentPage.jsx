// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 2 Book Appointment
//
// Data flow:
//   BookAppointmentPage -> clinicFlowStore.bookAppointment()
//                       -> appointmentApi.bookAppointment()
//                       -> POST /api/appointments (AppointmentController)
//                       -> AppointmentService.bookAppointment()
// ============================================================

import { useEffect, useRef, useState } from "react";
import { getSlotsForDate, useClinicFlowStore } from "@/data/clinicFlowStore";
import {
  formatIsoMonthDay,
  formatIsoWithWeekday,
  getTodayIso,
  getUpcomingScheduledDates,
  getWeekdayForIso,
  isDateInDoctorSchedule,
  isPastIsoDate,
  isTimeInDoctorSchedule,
} from "@/lib/schedule";
import { getDoctorServices } from "@/api/doctorServiceApi";

// ============================================================
// STYLING HELPERS (keeps JSX clean and easy to read)
// ============================================================

function getAlertBoxClasses(type) {
  if (type === "success") {
    return "border-emerald-300 bg-emerald-50 text-emerald-900";
  }
  if (type === "full") {
    return "border-rose-300 bg-rose-50 text-rose-900";
  }
  return "border-amber-300 bg-amber-50 text-amber-900";
}

function getSlotCardClasses(alreadyBooked, isFull, isSelected) {
  if (alreadyBooked) {
    return "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500";
  }
  if (isFull) {
    return "cursor-not-allowed border-rose-200 bg-rose-50/90 text-rose-800";
  }
  if (isSelected) {
    return "border-[#062b26] bg-[#062b26] text-white shadow-md shadow-teal-950/15 ring-2 ring-teal-500/35";
  }
  return "border-teal-200/80 bg-white text-[#062b26] hover:border-teal-600 hover:bg-teal-50/70";
}

function getSlotStatusText(alreadyBooked, isFull, spotsLeft) {
  if (alreadyBooked) return "Already booked by you";
  if (isFull) return "Slot Full";
  return `${spotsLeft} slot${spotsLeft === 1 ? "" : "s"} left`;
}

function getSlotMetaClasses(alreadyBooked, isFull, isSelected) {
  if (alreadyBooked) return "text-slate-500";
  if (isFull) return "text-rose-700";
  if (isSelected) return "text-teal-200";
  return "text-teal-700";
}

function getSlotDotClasses(alreadyBooked, isFull, isSelected) {
  if (alreadyBooked) return "bg-slate-400";
  if (isFull) return "bg-rose-500";
  if (isSelected) return "bg-teal-300";
  return "bg-emerald-500";
}

// ============================================================
// REUSABLE CUSTOM DROPDOWN (for Services and Doctors)
// ============================================================

function SelectDropdown({ label, placeholder, options, selectedValue, onSelect, helperText }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  // Close the dropdown when the user clicks outside or presses Escape
  useEffect(() => {
    if (!open) return undefined;

    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const selectedOption = options.find((opt) => opt.value === selectedValue) || null;

  return (
    <div ref={containerRef} className="relative min-w-0">
      <label className="mb-1.5 block text-[13px] font-semibold text-[#062b26]">{label}</label>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
          open
            ? "border-teal-600 bg-white ring-2 ring-teal-600/20"
            : "border-teal-200/80 bg-teal-50/35 hover:border-teal-500 hover:bg-teal-50/60"
        }`}
      >
        <div className="min-w-0 flex-1">
          {selectedOption ? (
            <>
              <div className="truncate font-semibold text-[#062b26]">{selectedOption.title}</div>
              {selectedOption.subtitle && (
                <div className="truncate text-xs text-teal-800/75">{selectedOption.subtitle}</div>
              )}
            </>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
        </div>
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-teal-100/80 text-teal-800">
          <svg
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            className={`size-4 transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          >
            <path d="M5.5 7.5 10 12l4.5-4.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-teal-200 bg-white p-1.5 shadow-xl shadow-teal-950/10"
        >
          {options.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-400">No options available</div>
          ) : (
            options.map((opt) => {
              const isSelected = opt.value === selectedValue;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onSelect(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full flex-col rounded-lg px-3 py-2 text-left transition ${
                    isSelected ? "bg-[#062b26] text-white" : "text-slate-800 hover:bg-teal-50"
                  }`}
                >
                  <span className="text-sm font-semibold leading-snug">{opt.title}</span>
                  {opt.subtitle && (
                    <span
                      className={`mt-0.5 text-xs leading-snug ${
                        isSelected ? "text-teal-200" : "text-slate-500"
                      }`}
                    >
                      {opt.subtitle}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}

      {helperText && (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-teal-200/70 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">
          <span className="size-1.5 rounded-full bg-teal-500" aria-hidden="true" />
          {helperText}
        </p>
      )}
    </div>
  );
}

// ============================================================
// MAIN PAGE: BOOK APPOINTMENT
// ============================================================

export default function BookAppointmentPage() {
  const { state, bookAppointment, loadSlotsForDate } = useClinicFlowStore();
  const activeServices = state.services.filter((s) => s.active);
  const allAvailableDoctors = state.doctors.filter((d) => d.available);

  const todayIso = getTodayIso();

  // Form state
  const [serviceId, setServiceId] = useState(activeServices[0]?.id || "");
  const [doctorName, setDoctorName] = useState(allAvailableDoctors[0]?.name || "");
  const [doctorServices, setDoctorServices] = useState([]);
  const [date, setDate] = useState(todayIso);
  const [hasPickedDate, setHasPickedDate] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [alertState, setAlertState] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Load which doctors offer which clinic services
  useEffect(() => {
    let isMounted = true;
    getDoctorServices()
      .then((data) => {
        if (isMounted) {
          setDoctorServices(Array.isArray(data) ? data : []);
        }
      })
      .catch(() => {
        if (isMounted) {
          setDoctorServices([]);
        }
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Step 1: Make sure the selected service is still active (otherwise fallback to first active service)
  const effectiveServiceId = activeServices.some((s) => s.id === serviceId)
    ? serviceId
    : activeServices[0]?.id || "";
  const selectedService =
    activeServices.find((s) => s.id === effectiveServiceId) || activeServices[0];

  // Step 2: Filter doctors to those assigned to the chosen service (or show all available doctors)
  const doctorsForService = allAvailableDoctors.filter((doctor) =>
    doctorServices.some(
      (link) => link.doctorId === doctor.doctorId && link.serviceId === selectedService?.serviceId,
    ),
  );
  const availableDoctors = doctorsForService.length > 0 ? doctorsForService : allAvailableDoctors;

  const effectiveDoctorName = availableDoctors.some((d) => d.name === doctorName)
    ? doctorName
    : availableDoctors[0]?.name || "";
  const selectedDoctor =
    availableDoctors.find((d) => d.name === effectiveDoctorName) || availableDoctors[0];

  // Step 3: Enforce the selected doctor's scheduled days & hours
  const upcomingScheduledDates = getUpcomingScheduledDates(selectedDoctor, 6, todayIso);
  const nextScheduledDate = upcomingScheduledDates[0] || "";
  const isSelectedDateScheduled = !selectedDoctor || isDateInDoctorSchedule(selectedDoctor, date);

  // On initial load (before user manually picks a date), default to the doctor's first scheduled day
  const effectiveDate =
    !hasPickedDate && !isSelectedDateScheduled && nextScheduledDate ? nextScheduledDate : date;
  const isDateAllowed = !selectedDoctor || isDateInDoctorSchedule(selectedDoctor, effectiveDate);

  // Only load slots from the backend when the chosen date is within the doctor's schedule
  useEffect(() => {
    if (!isDateAllowed || !effectiveDate) return;
    loadSlotsForDate(effectiveDate);
  }, [effectiveDate, isDateAllowed, loadSlotsForDate]);

  // Step 4: Compute slot counts (filtered to doctor's schedule hours) and prevent double-booking
  const rawSlotsForDate = isDateAllowed ? getSlotsForDate(state.slotsByDate, effectiveDate) : [];
  const slotsForDate = rawSlotsForDate.filter((slot) =>
    isTimeInDoctorSchedule(selectedDoctor, slot.time),
  );
  const selectedSlot = slotsForDate.find((slot) => slot.id === selectedSlotId) || null;
  const openSlotCount = slotsForDate.filter((slot) => slot.booked < slot.capacity).length;
  const fullSlotCount = slotsForDate.length - openSlotCount;

  const myPatientId = state.patient.patientId;
  const myBookedTimes = new Set(
    state.appointments
      .filter(
        (apt) =>
          apt.date === effectiveDate &&
          apt.status !== "Cancelled" &&
          (myPatientId == null || apt.patientId === myPatientId),
      )
      .map((apt) => apt.time),
  );

  // Build dropdown option lists
  const serviceOptions = activeServices.map((s) => ({
    value: s.id,
    title: s.name,
    subtitle: `₱${Number(s.fee || 0).toLocaleString()} · ${s.durationMin} mins`,
  }));

  const doctorOptions = availableDoctors.map((d) => ({
    value: d.name,
    title: d.name,
    subtitle: d.schedule ? `${d.specialty} · ${d.schedule}` : d.specialty,
  }));

  const handleServiceSelect = (nextServiceId) => {
    setServiceId(nextServiceId);
    setSelectedSlotId("");
    setAlertState(null);
  };

  const handleDoctorSelect = (nextDoctorName) => {
    setDoctorName(nextDoctorName);
    setSelectedSlotId("");
    setAlertState(null);

    // If the currently picked date is outside the new doctor's schedule, snap to their next scheduled day
    const nextDoc = availableDoctors.find((d) => d.name === nextDoctorName);
    if (nextDoc && !isDateInDoctorSchedule(nextDoc, effectiveDate)) {
      const nextValid = getUpcomingScheduledDates(nextDoc, 1, todayIso)[0];
      if (nextValid) {
        setDate(nextValid);
      }
    }
  };

  // Handle date picker changes (blocks past dates and flags off-schedule dates)
  const handleDateChange = (e) => {
    const nextDate = e.target.value;
    setHasPickedDate(true);
    if (!nextDate || isPastIsoDate(nextDate)) {
      const fallback = nextScheduledDate || todayIso;
      setDate(fallback);
      setSelectedSlotId("");
      setAlertState(
        nextDate
          ? { type: "error", text: "Past dates cannot be booked. Date reset to the next available day." }
          : null,
      );
      return;
    }
    setDate(nextDate);
    setSelectedSlotId("");
    setAlertState(null);
  };

  const handleSelectQuickDate = (isoDate) => {
    setHasPickedDate(true);
    setDate(isoDate);
    setSelectedSlotId("");
    setAlertState(null);
  };

  // Validate inputs and submit booking to the backend
  const handleBook = async (e) => {
    e.preventDefault();

    if (!effectiveServiceId) {
      setAlertState({ type: "error", text: "No active services are currently available." });
      return;
    }
    if (!effectiveDoctorName) {
      setAlertState({ type: "error", text: "No doctors are currently available." });
      return;
    }
    if (isPastIsoDate(effectiveDate)) {
      setAlertState({
        type: "error",
        text: "Appointments cannot be booked on dates that have already passed. Please pick today or a future date.",
      });
      return;
    }
    if (!isDateAllowed) {
      setAlertState({
        type: "error",
        text: `${selectedDoctor?.name || "This doctor"} is not scheduled on ${formatIsoWithWeekday(effectiveDate)} (${selectedDoctor?.schedule || "check schedule"}). Please pick an available scheduled date.`,
      });
      return;
    }
    if (!selectedSlotId || !selectedSlot) {
      setAlertState({ type: "error", text: "Please select a time slot first." });
      return;
    }
    if (!isTimeInDoctorSchedule(selectedDoctor, selectedSlot.time)) {
      setAlertState({
        type: "error",
        text: `${selectedSlot.time} is outside ${selectedDoctor?.name || "this doctor"}'s clinic hours (${selectedDoctor?.schedule || ""}).`,
      });
      return;
    }
    if (myBookedTimes.has(selectedSlot.time)) {
      setAlertState({
        type: "error",
        text: `You already have an appointment on ${effectiveDate} at ${selectedSlot.time}. You cannot book the same schedule time twice.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await bookAppointment({
        serviceId: effectiveServiceId,
        doctorId: selectedDoctor?.doctorId ?? null,
        doctorName: effectiveDoctorName,
        date: effectiveDate,
        slotId: selectedSlotId,
      });

      if (!res.ok) {
        setAlertState({
          type: res.slotFull ? "full" : "error",
          text: res.error || "Slot full — please select another time slot.",
        });
        return;
      }

      setSelectedSlotId("");
      const booked = res.appointment;
      setAlertState({
        type: "success",
        text: booked
          ? `Booked ${booked.serviceName} on ${booked.date} at ${booked.time} (Queue ${booked.queueNumber}).`
          : "Appointment booked successfully.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const estimatedFee = selectedService ? Number(selectedService.fee || 0).toLocaleString() : 0;

  return (
    <div className="mx-auto max-w-4xl">
      {/* Page Header Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#052622] via-[#073630] to-[#0d544b] p-6 text-white shadow-xl shadow-teal-950/15 sm:p-7">
        <div className="pointer-events-none absolute -right-14 -top-14 size-56 rounded-full bg-teal-400/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 size-48 rounded-full bg-emerald-300/10 blur-2xl" />

        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.18em] text-teal-300">
              Appointment scheduler
            </p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Book Appointment
            </h1>
            <div className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-teal-50 backdrop-blur-xs">
              <span className="size-2 rounded-full bg-emerald-400" aria-hidden="true" />
              <span>
                Booking as <strong className="text-white">{state.patient.fullName || "Patient"}</strong>
                {state.patient.phone ? ` (${state.patient.phone})` : ""}
              </span>
              <span className="text-teal-200/80">· Preloaded from profile</span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            <div className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-left">
              <p className="text-[10px] font-bold uppercase tracking-wider text-teal-200/85">
                Open Slots
              </p>
              <p className="mt-0.5 text-lg font-extrabold text-teal-300">{openSlotCount}</p>
            </div>
            <div className="rounded-xl border border-amber-300/30 bg-amber-300/15 px-3.5 py-2 text-left">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-200">
                Est. Fee
              </p>
              <p className="mt-0.5 text-lg font-extrabold text-amber-100">₱{estimatedFee}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Feedback Banner (Success, Slot Full, or Validation Error) */}
      {alertState && (
        <div
          className={`mt-5 rounded-xl border px-4 py-3 text-sm font-medium shadow-2xs ${getAlertBoxClasses(alertState.type)}`}
        >
          {alertState.type === "full" ? `SLOT FULL: ${alertState.text}` : alertState.text}
        </div>
      )}

      <form onSubmit={handleBook} className="mt-6 space-y-5">
        {/* Step 1: Service & Doctor Selection */}
        <section className="rounded-2xl border border-teal-200/70 bg-white p-5 shadow-2xs sm:p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex size-6 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
              1
            </span>
            <h2 className="text-sm font-bold text-[#062b26]">Choose Service &amp; Doctor</h2>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <SelectDropdown
              label="Clinic Service"
              placeholder="Select a service"
              options={serviceOptions}
              selectedValue={effectiveServiceId}
              onSelect={handleServiceSelect}
            />

            <SelectDropdown
              label="Preferred Doctor"
              placeholder="Select a doctor"
              options={doctorOptions}
              selectedValue={effectiveDoctorName}
              onSelect={handleDoctorSelect}
              helperText={selectedDoctor?.schedule ? `Schedule: ${selectedDoctor.schedule}` : undefined}
            />
          </div>
        </section>

        {/* Step 2: Date & Time Slot Selection */}
        <section className="rounded-2xl border border-teal-200/70 bg-gradient-to-b from-white to-teal-50/35 p-5 shadow-2xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex size-6 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
                2
              </span>
              <h2 className="text-sm font-bold text-[#062b26]">Select Date &amp; Time Slot</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">
                <span className="size-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
                {openSlotCount} available
              </span>
              {fullSlotCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-1 text-rose-800">
                  <span className="size-1.5 rounded-full bg-rose-500" aria-hidden="true" />
                  {fullSlotCount} full
                </span>
              )}
              <span className="rounded-full bg-teal-100 px-2.5 py-1 text-teal-800">
                Double-booking protected
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="w-full max-w-xs">
              <label className="mb-1.5 block text-[13px] font-semibold text-[#062b26]">
                Appointment Date
              </label>
              <input
                type="date"
                min={todayIso}
                value={effectiveDate}
                onChange={handleDateChange}
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-semibold text-[#062b26] outline-none transition focus:bg-white focus:ring-2 ${
                  isDateAllowed
                    ? "border-teal-200 bg-teal-50/40 focus:border-teal-600 focus:ring-teal-600/20"
                    : "border-amber-400 bg-amber-50/60 focus:border-amber-500 focus:ring-amber-500/20"
                }`}
              />
            </div>

            {upcomingScheduledDates.length > 0 && (
              <div className="min-w-0 flex-1">
                <p className="mb-1.5 text-xs font-semibold text-slate-600">
                  Next scheduled days for {selectedDoctor?.name || "selected doctor"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {upcomingScheduledDates.map((iso) => {
                    const isPicked = iso === effectiveDate;
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => handleSelectQuickDate(iso)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                          isPicked
                            ? "border-[#062b26] bg-[#062b26] text-white shadow-2xs"
                            : "border-teal-200/80 bg-white text-[#062b26] hover:border-teal-600 hover:bg-teal-50"
                        }`}
                      >
                        <span className={isPicked ? "text-teal-300" : "text-teal-700"}>
                          {getWeekdayForIso(iso)}
                        </span>{" "}
                        {formatIsoMonthDay(iso)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="mt-5">
            <label className="mb-2.5 block text-[13px] font-semibold text-[#062b26]">
              Available Time Slots
            </label>

            {!isDateAllowed ? (
              <div className="rounded-xl border border-amber-300/80 bg-amber-50/80 p-4 text-sm text-amber-950">
                <p className="font-bold">
                  {selectedDoctor?.name || "Selected doctor"} is not available on{" "}
                  {formatIsoWithWeekday(effectiveDate)}.
                </p>
                <p className="mt-1 text-xs text-amber-900/85">
                  Doctor schedule: <strong>{selectedDoctor?.schedule || "Not set"}</strong>. Please
                  select a date that falls on their scheduled days.
                </p>
                {nextScheduledDate && (
                  <button
                    type="button"
                    onClick={() => handleSelectQuickDate(nextScheduledDate)}
                    className="mt-3 inline-flex items-center rounded-lg bg-[#062b26] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-900"
                  >
                    Jump to next available day ({formatIsoWithWeekday(nextScheduledDate)})
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                {slotsForDate.map((slot) => {
                  const isFull = slot.booked >= slot.capacity;
                  const alreadyBooked = myBookedTimes.has(slot.time);
                  const isSelected = selectedSlotId === slot.id;
                  const spotsLeft = Math.max(0, slot.capacity - slot.booked);

                  return (
                    <button
                      type="button"
                      key={slot.id}
                      disabled={isFull || alreadyBooked}
                      onClick={() => {
                        setSelectedSlotId(slot.id);
                        setAlertState(null);
                      }}
                      className={`rounded-xl border px-3.5 py-3 text-left transition ${getSlotCardClasses(
                        alreadyBooked,
                        isFull,
                        isSelected,
                      )}`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-sm font-bold">{slot.time}</span>
                        {isSelected && (
                          <span className="rounded-full bg-teal-400 px-2 py-0.5 text-[10px] font-extrabold text-[#062b26]">
                            Selected
                          </span>
                        )}
                      </div>
                      <div
                        className={`mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium ${getSlotMetaClasses(
                          alreadyBooked,
                          isFull,
                          isSelected,
                        )}`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${getSlotDotClasses(
                            alreadyBooked,
                            isFull,
                            isSelected,
                          )}`}
                          aria-hidden="true"
                        />
                        {getSlotStatusText(alreadyBooked, isFull, spotsLeft)}
                      </div>
                    </button>
                  );
                })}

                {slotsForDate.length === 0 && (
                  <div className="col-span-full rounded-xl border border-teal-200/70 bg-white px-4 py-6 text-center text-sm text-slate-500">
                    No time slots available within {selectedDoctor?.name || "this doctor"}&apos;s
                    scheduled hours for {formatIsoWithWeekday(effectiveDate)}.
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Bottom Summary & Confirm Button */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#052622] p-5 text-white shadow-lg shadow-teal-950/15 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[.16em] text-teal-300">
              Booking summary
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-2xl font-extrabold text-amber-200">₱{estimatedFee}</span>
              <span className="text-xs text-teal-100/85">
                {selectedService?.name || "Select a service"}
                {selectedSlot
                  ? ` · ${effectiveDate} at ${selectedSlot.time}`
                  : isDateAllowed
                    ? " · Select a time slot above"
                    : " · Pick a scheduled date above"}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !isDateAllowed}
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-teal-400 px-6 py-3 text-sm font-extrabold text-[#052622] shadow-sm transition hover:bg-teal-300 focus:outline-none focus:ring-2 focus:ring-teal-300 focus:ring-offset-2 focus:ring-offset-[#052622] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {submitting ? "Booking..." : "Confirm Appointment"}
          </button>
        </section>
      </form>
    </div>
  );
}
