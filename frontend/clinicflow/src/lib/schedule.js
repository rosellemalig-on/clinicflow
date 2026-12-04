export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const CALENDAR_HEADERS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export const TIME_OPTIONS = [];
for (let hour = 7; hour <= 20; hour += 1) {
  for (const minute of [0, 30]) {
    if (hour === 20 && minute === 30) continue;
    const value = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    const period = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 === 0 ? 12 : hour % 12;
    const label = `${displayHour}:${String(minute).padStart(2, "0")} ${period}`;
    TIME_OPTIONS.push({ value, label });
  }
}

export const TIME_PRESETS = [
  { label: "8:00 AM – 4:00 PM", start: "08:00", end: "16:00" },
  { label: "9:00 AM – 4:00 PM", start: "09:00", end: "16:00" },
  { label: "9:00 AM – 5:00 PM", start: "09:00", end: "17:00" },
  { label: "1:00 PM – 7:00 PM", start: "13:00", end: "19:00" },
];

export function toIsoDate(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getTodayIso() {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function isPastIsoDate(iso) {
  if (!iso) return false;
  return String(iso) < getTodayIso();
}

export function createDefaultSchedule() {
  return {
    mode: "calendar",
    dates: [getTodayIso()],
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
    startTime: "09:00",
    endTime: "16:00",
  };
}

export function formatIsoShort(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${SHORT_MONTHS[(m || 1) - 1]} ${d}, ${y}`;
}

function formatTimeLabel(time24) {
  const match = TIME_OPTIONS.find((t) => t.value === time24);
  if (match) return match.label;
  const [hStr = "9", mStr = "00"] = String(time24 || "09:00").split(":");
  const h = Number(hStr);
  const period = h >= 12 ? "PM" : "AM";
  const displayHour = h % 12 === 0 ? 12 : h % 12;
  return `${displayHour}:${mStr} ${period}`;
}

function formatCalendarDates(dates) {
  const sorted = [...dates].sort();
  if (sorted.length === 0) return "No date selected";
  if (sorted.length === 1) return formatIsoShort(sorted[0]);

  const parsed = sorted.map((iso) => {
    const [year, month, day] = iso.split("-").map(Number);
    return { year, month, day, iso };
  });

  const sameMonthAndYear = parsed.every(
    (p) => p.year === parsed[0].year && p.month === parsed[0].month,
  );
  if (sameMonthAndYear) {
    const monthName = SHORT_MONTHS[parsed[0].month - 1];
    const shownDays = parsed.slice(0, 5).map((p) => p.day).join(", ");
    const extra = parsed.length > 5 ? ` (+${parsed.length - 5} more)` : "";
    return `${monthName} ${shownDays}, ${parsed[0].year}${extra}`;
  }

  const sameYear = parsed.every((p) => p.year === parsed[0].year);
  if (sameYear) {
    const shown = parsed
      .slice(0, 4)
      .map((p) => `${SHORT_MONTHS[p.month - 1]} ${p.day}`)
      .join(", ");
    const extra = parsed.length > 4 ? ` (+${parsed.length - 4} more)` : "";
    return `${shown}, ${parsed[0].year}${extra}`;
  }

  const shown = parsed
    .slice(0, 4)
    .map((p) => `${SHORT_MONTHS[p.month - 1]} ${p.day}, ${p.year}`)
    .join(", ");
  const extra = parsed.length > 4 ? ` (+${parsed.length - 4} more)` : "";
  return `${shown}${extra}`;
}

function formatWeekdays(days) {
  const ordered = WEEKDAYS.filter((d) => days.includes(d));
  if (ordered.length === 0) return "No days selected";
  if (ordered.length === 7) return "Daily";

  const indices = ordered.map((d) => WEEKDAYS.indexOf(d));
  const isContiguous =
    ordered.length >= 3 &&
    indices.every((idx, i) => i === 0 || idx === indices[i - 1] + 1);
  if (isContiguous) {
    return `${ordered[0]}–${ordered[ordered.length - 1]}`;
  }
  return ordered.join(", ");
}

export function formatDoctorSchedule(selection) {
  const timeRange = `${formatTimeLabel(selection.startTime)} – ${formatTimeLabel(selection.endTime)}`;
  if (selection.mode === "weekly") {
    return `${formatWeekdays(selection.weekdays)}, ${timeRange}`;
  }
  return `${formatCalendarDates(selection.dates)} · ${timeRange}`;
}

export function isScheduleValid(selection) {
  if (selection.mode === "weekly") {
    return selection.weekdays.length > 0;
  }
  return selection.dates.length > 0 && selection.dates.every((iso) => !isPastIsoDate(iso));
}

// ============================================================
// DOCTOR SCHEDULE PARSING & BOOKING AVAILABILITY HELPERS
// ============================================================

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_TIME_REGEX = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i;
const TIME_RANGE_REGEX = /(\d{1,2}:\d{2}\s*[AP]M)\s*(?:[–—-]|to)\s*(\d{1,2}:\d{2}\s*[AP]M)/i;
const MONTH_TOKEN_REGEX = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/i;
const MONTH_DAY_REGEX = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})$/i;
const YEAR_TOKEN_REGEX = /\b(20\d{2})\b/g;
const WEEKDAY_RANGE_REGEX =
  /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s*[–—-]\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/gi;
const SINGLE_WEEKDAY_REGEX = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/gi;

const JS_DAY_TO_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAME_TO_INDEX = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function parseIsoToLocalDate(iso) {
  if (!iso || !ISO_DATE_REGEX.test(String(iso))) return null;
  const [y, m, d] = String(iso).split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

export function getWeekdayForIso(iso) {
  const dt = parseIsoToLocalDate(iso);
  return dt ? JS_DAY_TO_SHORT[dt.getDay()] : "";
}

export function formatIsoMonthDay(iso) {
  const dt = parseIsoToLocalDate(iso);
  if (!dt) return iso || "";
  return `${SHORT_MONTHS[dt.getMonth()]} ${dt.getDate()}`;
}

export function formatIsoWithWeekday(iso) {
  const dt = parseIsoToLocalDate(iso);
  if (!dt) return iso || "";
  return `${JS_DAY_TO_SHORT[dt.getDay()]}, ${SHORT_MONTHS[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
}

export function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const match = String(timeStr).trim().match(CLOCK_TIME_REGEX);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function parseFormattedCalendarDates(datePart) {
  const dates = new Set();
  const cleaned = datePart.replace(/\(\+\d+\s+more\)/gi, "").trim();
  if (!cleaned) return dates;

  const years = [...cleaned.matchAll(YEAR_TOKEN_REGEX)].map((m) => Number(m[1]));
  const fallbackYear = years.length > 0 ? years[years.length - 1] : null;
  if (!fallbackYear) return dates;

  const tokens = cleaned
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  let currentMonth = null;
  const pending = [];

  for (const token of tokens) {
    if (/^20\d{2}$/.test(token)) {
      const year = Number(token);
      for (const { month, day } of pending) {
        const iso = toIsoDate(year, month, day);
        if (parseIsoToLocalDate(iso)) dates.add(iso);
      }
      pending.length = 0;
      continue;
    }

    const mdMatch = token.match(MONTH_DAY_REGEX);
    if (mdMatch) {
      currentMonth = MONTH_NAME_TO_INDEX[mdMatch[1].toLowerCase()];
      pending.push({ month: currentMonth, day: Number(mdMatch[2]) });
      continue;
    }

    if (/^\d{1,2}$/.test(token) && currentMonth !== null) {
      pending.push({ month: currentMonth, day: Number(token) });
    }
  }

  for (const { month, day } of pending) {
    const iso = toIsoDate(fallbackYear, month, day);
    if (parseIsoToLocalDate(iso)) dates.add(iso);
  }

  return dates;
}

function parseWeekdaysFromText(datePart) {
  const days = new Set();

  // Ranges like "Mon–Fri", "Tue-Sat", "Fri–Mon"
  for (const match of datePart.matchAll(WEEKDAY_RANGE_REGEX)) {
    const startIdx = WEEKDAYS.findIndex((d) => d.toLowerCase() === match[1].toLowerCase());
    const endIdx = WEEKDAYS.findIndex((d) => d.toLowerCase() === match[2].toLowerCase());
    if (startIdx >= 0 && endIdx >= 0) {
      let idx = startIdx;
      while (true) {
        days.add(WEEKDAYS[idx]);
        if (idx === endIdx) break;
        idx = (idx + 1) % WEEKDAYS.length;
      }
    }
  }

  // Individual weekday names like "Mon, Wed, Fri"
  for (const match of datePart.matchAll(SINGLE_WEEKDAY_REGEX)) {
    const found = WEEKDAYS.find((d) => d.toLowerCase() === match[1].toLowerCase());
    if (found) days.add(found);
  }

  return days;
}

export function parseDoctorSchedule(doctor) {
  const rawSchedule = String(doctor?.schedule || "").trim();
  const explicitDates = Array.isArray(doctor?.scheduleDates)
    ? doctor.scheduleDates.filter((d) => ISO_DATE_REGEX.test(String(d)))
    : [];

  const allowedDates = new Set(explicitDates);
  const allowedDays = new Set();
  let startMinutes = null;
  let endMinutes = null;

  const timeMatch = rawSchedule.match(TIME_RANGE_REGEX);
  if (timeMatch) {
    startMinutes = parseTimeToMinutes(timeMatch[1]);
    endMinutes = parseTimeToMinutes(timeMatch[2]);
  }

  const datePart = timeMatch
    ? rawSchedule
        .slice(0, timeMatch.index)
        .replace(/[,·•\-–—\s]+$/, "")
        .trim()
    : rawSchedule;

  if (allowedDates.size === 0 && datePart) {
    if (/daily/i.test(datePart)) {
      WEEKDAYS.forEach((d) => allowedDays.add(d));
    } else if (MONTH_TOKEN_REGEX.test(datePart)) {
      parseFormattedCalendarDates(datePart).forEach((iso) => allowedDates.add(iso));
    } else {
      parseWeekdaysFromText(datePart).forEach((day) => allowedDays.add(day));
    }
  }

  return {
    allowedDates: allowedDates.size > 0 ? allowedDates : null,
    allowedDays: allowedDays.size > 0 ? allowedDays : null,
    startMinutes,
    endMinutes,
  };
}

export function isDateInDoctorSchedule(doctor, isoDate) {
  if (!doctor || !isoDate) return true;
  const parsed = parseDoctorSchedule(doctor);
  if (parsed.allowedDates) {
    return parsed.allowedDates.has(isoDate);
  }
  if (parsed.allowedDays) {
    const weekday = getWeekdayForIso(isoDate);
    return weekday ? parsed.allowedDays.has(weekday) : true;
  }
  return true;
}

export function isTimeInDoctorSchedule(doctor, timeLabel) {
  if (!doctor || !timeLabel) return true;
  const parsed = parseDoctorSchedule(doctor);
  if (parsed.startMinutes == null || parsed.endMinutes == null) return true;
  const mins = parseTimeToMinutes(timeLabel);
  if (mins == null) return true;
  return mins >= parsed.startMinutes && mins < parsed.endMinutes;
}

export function getUpcomingScheduledDates(doctor, count = 6, fromIso = getTodayIso()) {
  const start = parseIsoToLocalDate(fromIso) || new Date();
  const parsed = parseDoctorSchedule(doctor);

  if (parsed.allowedDates) {
    return [...parsed.allowedDates]
      .filter((iso) => iso >= fromIso)
      .sort()
      .slice(0, count);
  }

  const results = [];
  for (let offset = 0; offset < 90 && results.length < count; offset += 1) {
    const candidate = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    const iso = toIsoDate(candidate.getFullYear(), candidate.getMonth(), candidate.getDate());
    if (!parsed.allowedDays || parsed.allowedDays.has(JS_DAY_TO_SHORT[candidate.getDay()])) {
      results.push(iso);
    }
  }
  return results;
}
