package com.temptech.clinicflow.service;

import com.temptech.clinicflow.entity.Doctor;
import com.temptech.clinicflow.entity.QueueEntry;

final class QueueSupport {

    private QueueSupport() {}

    static int parseQueueNum(String code) {
        if (code == null) return 0;
        String digits = code.replaceAll("[^0-9]", "");
        return digits.isEmpty() ? 0 : Integer.parseInt(digits);
    }

    static Integer doctorIdOf(QueueEntry entry) {
        if (entry == null || entry.getAppointment() == null) return null;
        Doctor doctor = entry.getAppointment().getResolvedDoctor();
        return doctor != null ? doctor.getDoctorId() : null;
    }

    static boolean isActive(String status) {
        return "Serving".equalsIgnoreCase(status)
                || "Waiting".equalsIgnoreCase(status)
                || "On Hold".equalsIgnoreCase(status);
    }
}