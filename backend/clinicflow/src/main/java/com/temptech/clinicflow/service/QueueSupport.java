package com.temptech.clinicflow.service;

import com.temptech.clinicflow.entity.Doctor;
import com.temptech.clinicflow.entity.QueueEntry;

// ============================================================
// Small helper functions shared by AppointmentService & QueueService
// ============================================================

final class QueueSupport {

    private QueueSupport() {}

    // Converts a queue code like "Q-005" into the integer 5
    static int parseQueueNum(String code) {
        if (code == null) return 0;
        String digits = code.replaceAll("[^0-9]", "");
        return digits.isEmpty() ? 0 : Integer.parseInt(digits);
    }

    // Safely returns the doctorId linked to a queue entry (or null if none)
    static Integer doctorIdOf(QueueEntry entry) {
        if (entry == null || entry.getAppointment() == null) return null;
        Doctor doctor = entry.getAppointment().getResolvedDoctor();
        return doctor != null ? doctor.getDoctorId() : null;
    }

    // Active statuses are tickets still in line (not Completed, Skipped, or Cancelled)
    static boolean isActive(String status) {
        return "Serving".equalsIgnoreCase(status)
                || "Waiting".equalsIgnoreCase(status)
                || "On Hold".equalsIgnoreCase(status);
    }
}
