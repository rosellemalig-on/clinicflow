package com.temptech.clinicflow.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.Month;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.temptech.clinicflow.entity.Doctor;

// ============================================================
// SHARED DOCTOR SCHEDULE PARSER & VALIDATOR
//
// Parses doctor schedule labels (weekly ranges, weekday lists,
// "Daily", or formatted calendar dates) and explicit CSV
// Doctor.scheduleDates values to enforce valid booking days
// and clinic hours.
// ============================================================
public final class DoctorScheduleSupport {

    private static final DateTimeFormatter DISPLAY_DATE =
            DateTimeFormatter.ofPattern("EEEE, MMM d, yyyy", Locale.ENGLISH);
    private static final DateTimeFormatter CLOCK_TIME =
            DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH);

    private static final Pattern TIME_RANGE_PATTERN = Pattern.compile(
            "(\\d{1,2}:\\d{2}\\s*[AP]M)\\s*(?:[–—-]|to)\\s*(\\d{1,2}:\\d{2}\\s*[AP]M)",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern WEEKDAY_RANGE_PATTERN = Pattern.compile(
            "\\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\\s*[–—-]\\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\\b",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern SINGLE_WEEKDAY_PATTERN = Pattern.compile(
            "\\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\\b",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern MONTH_TOKEN_PATTERN = Pattern.compile(
            "\\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\b",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern YEAR_TOKEN_PATTERN = Pattern.compile("\\b(20\\d{2})\\b");
    private static final Pattern MONTH_DAY_PATTERN = Pattern.compile(
            "^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\s+(\\d{1,2})$",
            Pattern.CASE_INSENSITIVE
    );

    private static final Map<String, DayOfWeek> DAY_MAP = Map.of(
            "mon", DayOfWeek.MONDAY,
            "tue", DayOfWeek.TUESDAY,
            "wed", DayOfWeek.WEDNESDAY,
            "thu", DayOfWeek.THURSDAY,
            "fri", DayOfWeek.FRIDAY,
            "sat", DayOfWeek.SATURDAY,
            "sun", DayOfWeek.SUNDAY
    );

    private static final Map<String, Month> MONTH_MAP = Map.ofEntries(
            Map.entry("jan", Month.JANUARY),
            Map.entry("feb", Month.FEBRUARY),
            Map.entry("mar", Month.MARCH),
            Map.entry("apr", Month.APRIL),
            Map.entry("may", Month.MAY),
            Map.entry("jun", Month.JUNE),
            Map.entry("jul", Month.JULY),
            Map.entry("aug", Month.AUGUST),
            Map.entry("sep", Month.SEPTEMBER),
            Map.entry("oct", Month.OCTOBER),
            Map.entry("nov", Month.NOVEMBER),
            Map.entry("dec", Month.DECEMBER)
    );

    private DoctorScheduleSupport() {}

    /**
     * Validates that the requested date and start time fall inside the doctor's schedule.
     * Throws IllegalArgumentException with a clear patient-facing message when outside schedule.
     */
    public static void validateDoctorSchedule(Doctor doctor, LocalDate date, LocalTime startTime) {
        if (doctor == null || date == null) {
            return;
        }

        String rawSchedule = doctor.getSchedule() != null ? doctor.getSchedule().trim() : "";
        String rawDates = doctor.getScheduleDates() != null ? doctor.getScheduleDates().trim() : "";
        if (rawSchedule.isEmpty() && rawDates.isEmpty()) {
            return;
        }

        ParsedSchedule parsed = parse(rawSchedule, rawDates);
        String scheduleLabel = rawSchedule.isEmpty() ? "their assigned schedule" : rawSchedule;

        // 1. Validate date (explicit calendar dates take priority over weekly days)
        if (!parsed.allowedDates.isEmpty()) {
            if (!parsed.allowedDates.contains(date)) {
                throw new IllegalArgumentException(
                        doctor.getDoctorName() + " is not scheduled on " + date.format(DISPLAY_DATE)
                                + " (Schedule: " + scheduleLabel + "). Please choose a scheduled date."
                );
            }
        } else if (!parsed.allowedDays.isEmpty() && !parsed.allowedDays.contains(date.getDayOfWeek())) {
            throw new IllegalArgumentException(
                    doctor.getDoctorName() + " is not scheduled on " + date.format(DISPLAY_DATE)
                            + " (Schedule: " + scheduleLabel + "). Please choose a scheduled day."
            );
        }

        // 2. Validate start time against doctor's clinic hours
        if (startTime != null && parsed.startTime != null && parsed.endTime != null) {
            boolean withinHours = !startTime.isBefore(parsed.startTime) && startTime.isBefore(parsed.endTime);
            if (!withinHours) {
                throw new IllegalArgumentException(
                        startTime.format(CLOCK_TIME) + " is outside " + doctor.getDoctorName()
                                + "'s schedule (" + scheduleLabel + "). Please choose another time slot."
                );
            }
        }
    }

    static ParsedSchedule parse(String rawSchedule, String rawScheduleDates) {
        Set<LocalDate> allowedDates = parseExplicitDates(rawScheduleDates);
        Set<DayOfWeek> allowedDays = EnumSet.noneOf(DayOfWeek.class);
        LocalTime startTime = null;
        LocalTime endTime = null;

        String text = rawSchedule != null ? rawSchedule.trim() : "";
        String datePart = text;

        // Extract clinic hours window (e.g. "8:00 AM – 4:00 PM") and isolate date/day prefix
        Matcher timeMatcher = TIME_RANGE_PATTERN.matcher(text);
        if (timeMatcher.find()) {
            startTime = parseClockTime(timeMatcher.group(1));
            endTime = parseClockTime(timeMatcher.group(2));
            datePart = text.substring(0, timeMatcher.start())
                    .replaceAll("[,·•\\-–—\\s]+$", "")
                    .trim();
        }

        if (allowedDates.isEmpty() && !datePart.isEmpty()) {
            if (datePart.toLowerCase(Locale.ENGLISH).contains("daily")) {
                allowedDays.addAll(EnumSet.allOf(DayOfWeek.class));
            } else if (MONTH_TOKEN_PATTERN.matcher(datePart).find()) {
                allowedDates.addAll(parseFormattedCalendarDates(datePart));
            } else {
                allowedDays.addAll(parseWeekdays(datePart));
            }
        }

        return new ParsedSchedule(allowedDates, allowedDays, startTime, endTime);
    }

    private static Set<LocalDate> parseExplicitDates(String rawScheduleDates) {
        Set<LocalDate> dates = new HashSet<>();
        if (rawScheduleDates == null || rawScheduleDates.isBlank()) {
            return dates;
        }
        for (String part : rawScheduleDates.split(",")) {
            String trimmed = part.trim();
            if (trimmed.isEmpty()) continue;
            try {
                dates.add(LocalDate.parse(trimmed));
            } catch (DateTimeParseException ignored) {
                // Ignore malformed date tokens
            }
        }
        return dates;
    }

    private static Set<DayOfWeek> parseWeekdays(String datePart) {
        Set<DayOfWeek> days = EnumSet.noneOf(DayOfWeek.class);

        // Match weekday ranges such as "Mon–Fri" or "Tue–Sat" (including wrap-around like "Fri–Mon")
        Matcher rangeMatcher = WEEKDAY_RANGE_PATTERN.matcher(datePart);
        while (rangeMatcher.find()) {
            DayOfWeek start = DAY_MAP.get(rangeMatcher.group(1).toLowerCase(Locale.ENGLISH));
            DayOfWeek end = DAY_MAP.get(rangeMatcher.group(2).toLowerCase(Locale.ENGLISH));
            if (start != null && end != null) {
                int curr = start.getValue();
                int endVal = end.getValue();
                while (true) {
                    days.add(DayOfWeek.of(curr));
                    if (curr == endVal) break;
                    curr = (curr % 7) + 1;
                }
            }
        }

        // Match individual weekday names such as "Mon, Wed, Fri"
        Matcher singleMatcher = SINGLE_WEEKDAY_PATTERN.matcher(datePart);
        while (singleMatcher.find()) {
            DayOfWeek day = DAY_MAP.get(singleMatcher.group(1).toLowerCase(Locale.ENGLISH));
            if (day != null) {
                days.add(day);
            }
        }

        return days;
    }

    // Parses formatted calendar strings (e.g. "Dec 4, 5, 2026" or "Dec 30, 2026, Jan 2, 2027")
    private static Set<LocalDate> parseFormattedCalendarDates(String datePart) {
        Set<LocalDate> dates = new HashSet<>();
        String cleaned = datePart.replaceAll("\\(\\+\\d+\\s+more\\)", "").trim();
        if (cleaned.isEmpty()) {
            return dates;
        }

        Integer fallbackYear = null;
        Matcher yearMatcher = YEAR_TOKEN_PATTERN.matcher(cleaned);
        while (yearMatcher.find()) {
            fallbackYear = Integer.parseInt(yearMatcher.group(1));
        }
        if (fallbackYear == null) {
            return dates;
        }

        Month currentMonth = null;
        List<int[]> pendingMonthDays = new ArrayList<>();

        for (String rawToken : cleaned.split(",")) {
            String token = rawToken.trim();
            if (token.isEmpty()) continue;

            if (token.matches("^20\\d{2}$")) {
                int year = Integer.parseInt(token);
                for (int[] md : pendingMonthDays) {
                    addSafeDate(dates, year, md[0], md[1]);
                }
                pendingMonthDays.clear();
                continue;
            }

            Matcher monthDay = MONTH_DAY_PATTERN.matcher(token);
            if (monthDay.matches()) {
                currentMonth = MONTH_MAP.get(monthDay.group(1).toLowerCase(Locale.ENGLISH));
                if (currentMonth != null) {
                    pendingMonthDays.add(new int[]{currentMonth.getValue(), Integer.parseInt(monthDay.group(2))});
                }
                continue;
            }

            if (token.matches("^\\d{1,2}$") && currentMonth != null) {
                pendingMonthDays.add(new int[]{currentMonth.getValue(), Integer.parseInt(token)});
            }
        }

        for (int[] md : pendingMonthDays) {
            addSafeDate(dates, fallbackYear, md[0], md[1]);
        }
        return dates;
    }

    private static void addSafeDate(Set<LocalDate> target, int year, int month, int day) {
        try {
            target.add(LocalDate.of(year, month, day));
        } catch (Exception ignored) {
            // Skip invalid calendar day
        }
    }

    private static LocalTime parseClockTime(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String normalized = raw.trim().replaceAll("\\s+", " ").toUpperCase(Locale.ENGLISH);
        try {
            return LocalTime.parse(normalized, CLOCK_TIME);
        } catch (DateTimeParseException ex) {
            return null;
        }
    }

    static final class ParsedSchedule {
        final Set<LocalDate> allowedDates;
        final Set<DayOfWeek> allowedDays;
        final LocalTime startTime;
        final LocalTime endTime;

        ParsedSchedule(
                Set<LocalDate> allowedDates,
                Set<DayOfWeek> allowedDays,
                LocalTime startTime,
                LocalTime endTime
        ) {
            this.allowedDates = allowedDates;
            this.allowedDays = allowedDays;
            this.startTime = startTime;
            this.endTime = endTime;
        }
    }
}
