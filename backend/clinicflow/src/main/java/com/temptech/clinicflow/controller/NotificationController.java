package com.temptech.clinicflow.controller;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.NotificationService;

// ============================================================
// OWNER   : Lepon
// FEATURE : Feature 4 - Notifications (API Endpoints)
//
// Frontend connection: frontend/clinicflow/src/api/notificationApi.js
// Business logic     : NotificationService.java
// ============================================================

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationService notificationService;

    public NotificationController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    // GET /api/notifications?patientId=1
    // Returns notifications for a patient (newest first)
    @GetMapping
    public List<Map<String, Object>> list(@RequestParam(required = false) Integer patientId) {
        return notificationService.getNotifications(patientId);
    }

    // PATCH /api/notifications/{id}/read
    // Marks a single notification as read
    @PatchMapping("/{id}/read")
    public Map<String, Object> markRead(@PathVariable Integer id) {
        return notificationService.markRead(id);
    }

    // PATCH /api/notifications/read-all?patientId=1
    // Marks all notifications for the patient as read
    @PatchMapping("/read-all")
    public Map<String, Object> markAllRead(@RequestParam(required = false) Integer patientId) {
        notificationService.markAllRead(patientId);
        return Map.of("ok", true);
    }
}
