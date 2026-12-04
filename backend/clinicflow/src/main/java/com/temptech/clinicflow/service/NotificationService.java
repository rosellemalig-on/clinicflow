package com.temptech.clinicflow.service;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.temptech.clinicflow.entity.Appointment;
import com.temptech.clinicflow.entity.Notification;
import com.temptech.clinicflow.entity.Patient;
import com.temptech.clinicflow.entity.TimeSlot;
import com.temptech.clinicflow.exception.NotFoundException;
import com.temptech.clinicflow.repository.NotificationRepository;

// ============================================================
// OWNER   : Lepon
// FEATURE : Feature 4 - Notifications (Business Logic)
//
// Used by : NotificationController, AppointmentService,
//           PaymentService, QueueService
// ============================================================

@Service
public class NotificationService {

    private final NotificationRepository notificationRepository;

    public NotificationService(NotificationRepository notificationRepository) {
        this.notificationRepository = notificationRepository;
    }

    public List<Map<String, Object>> getNotifications(Integer patientId) {
        List<Notification> notifications;
        if (patientId != null) {
            notifications = notificationRepository.findByPatient_PatientIdOrderByNotificationIdDesc(patientId);
        } else {
            notifications = notificationRepository.findAllByOrderByNotificationIdDesc();
        }

        List<Map<String, Object>> result = new ArrayList<>();
        for (Notification notification : notifications) {
            result.add(toDto(notification));
        }
        return result;
    }

    @Transactional
    public Notification createNotification(
            Patient patient,
            Appointment appointment,
            String type,
            String title,
            String message
    ) {
        Notification notification = new Notification();
        notification.setPatient(patient);
        notification.setAppointment(appointment);
        notification.setType(type);
        notification.setTitle(title);
        notification.setMessage(message);
        notification.setSentAt(LocalDateTime.now());
        notification.setRead(false);
        return notificationRepository.save(notification);
    }

    @Transactional
    public Map<String, Object> markRead(Integer notificationId) {
        Notification notification = notificationRepository.findById(notificationId).orElse(null);
        if (notification == null) {
            throw new NotFoundException("Notification not found: " + notificationId);
        }
        notification.setRead(true);
        notification = notificationRepository.save(notification);
        return toDto(notification);
    }

    @Transactional
    public void markAllRead(Integer patientId) {
        List<Notification> notifications;
        if (patientId != null) {
            notifications = notificationRepository.findByPatient_PatientIdOrderByNotificationIdDesc(patientId);
        } else {
            notifications = notificationRepository.findAll();
        }

        for (Notification notification : notifications) {
            if (!notification.isRead()) {
                notification.setRead(true);
            }
        }
        notificationRepository.saveAll(notifications);
    }

    // ========================================================
    // JSON BUILDER (DTO) & EXPIRATION / TIME HELPERS
    // ========================================================

    public Map<String, Object> toDto(Notification n) {
        String type = n.getType() != null ? n.getType() : "update";
        String title = n.getTitle() != null ? n.getTitle() : "Clinic update";
        String message = n.getMessage() != null ? n.getMessage() : "";
        boolean expired = isExpiredQueueAlert(n, type);

        // If a live queue alert ("approaching" / "next") is from a past day or a finished visit,
        // display it as a past alert instead of saying "Your turn is approaching"
        if (expired) {
            title = buildExpiredTitle(n.getAppointment());
            if (!message.isEmpty()) {
                message = "This queue alert has passed. (" + message + ")";
            }
        }

        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", String.valueOf(n.getNotificationId()));
        map.put("notificationId", n.getNotificationId());
        map.put("type", type);
        map.put("title", title);
        map.put("message", message);
        map.put("time", formatRelativeTime(n.getSentAt()));
        map.put("read", n.isRead());
        map.put("expired", expired);
        return map;
    }

    // Checks if a live queue alert ("approaching" or "next") is no longer current
    private boolean isExpiredQueueAlert(Notification n, String type) {
        boolean isQueueAlert = "approaching".equalsIgnoreCase(type) || "next".equalsIgnoreCase(type);
        if (!isQueueAlert) {
            return false;
        }

        // Case 1: Sent on an earlier day (e.g. "1 day ago")
        if (n.getSentAt() != null && n.getSentAt().toLocalDate().isBefore(LocalDate.now())) {
            return true;
        }

        // Case 2: Linked appointment is already Completed, Cancelled, or on a past date
        Appointment apt = n.getAppointment();
        if (apt != null) {
            String status = apt.getStatus();
            if ("Completed".equalsIgnoreCase(status) || "Cancelled".equalsIgnoreCase(status)) {
                return true;
            }
            TimeSlot slot = apt.getSlot();
            if (slot != null && slot.getSlotDate() != null && slot.getSlotDate().isBefore(LocalDate.now())) {
                return true;
            }
        }

        return false;
    }

    private String buildExpiredTitle(Appointment apt) {
        if (apt != null && "Completed".equalsIgnoreCase(apt.getStatus())) {
            return "Past queue alert — Visit completed";
        }
        if (apt != null && "Cancelled".equalsIgnoreCase(apt.getStatus())) {
            return "Past queue alert — Appointment cancelled";
        }
        return "Past queue alert (Expired)";
    }

    private String formatRelativeTime(LocalDateTime sentAt) {
        if (sentAt == null) return "Just now";

        long mins = Duration.between(sentAt, LocalDateTime.now()).toMinutes();
        if (mins < 1) return "Just now";
        if (mins == 1) return "1 min ago";
        if (mins < 60) return mins + " mins ago";

        long hours = mins / 60;
        if (hours < 24) {
            return hours == 1 ? "1 hour ago" : hours + " hours ago";
        }

        long days = hours / 24;
        return days == 1 ? "1 day ago" : days + " days ago";
    }
}
