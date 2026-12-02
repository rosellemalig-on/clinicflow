package com.temptech.clinicflow.service;

import java.util.Map;

public final class RequestSupport {

    private RequestSupport() {}

    public static Integer parseIntOrNull(Object raw) {
        if (raw == null) {
            return null;
        }
        if (raw instanceof Number n) {
            return n.intValue();
        }
        String trimmed = String.valueOf(raw).trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        try {
            return Integer.valueOf(trimmed);
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Invalid numeric value: " + trimmed);
        }
    }

    public static String trimOrEmpty(Map<String, ?> map, String key) {
        if (map == null) {
            return "";
        }
        Object val = map.get(key);
        return val == null ? "" : String.valueOf(val).trim();
    }

    public static String rawOrEmpty(Map<String, ?> map, String key) {
        if (map == null) {
            return "";
        }
        Object val = map.get(key);
        return val == null ? "" : String.valueOf(val);
    }

    public static String formatAppointmentCode(Integer appointmentId) {
        return "APT-" + (200 + appointmentId);
    }
}
