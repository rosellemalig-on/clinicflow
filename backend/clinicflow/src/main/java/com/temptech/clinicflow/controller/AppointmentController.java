package com.temptech.clinicflow.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.AppointmentService;
import com.temptech.clinicflow.service.RequestSupport;

// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 2 - Book Appointment (API Endpoints)
//
// Frontend connection: frontend/clinicflow/src/api/appointmentApi.js
// Business logic     : AppointmentService.java
// ============================================================

@RestController
@RequestMapping("/api/appointments")
public class AppointmentController {

    private final AppointmentService appointmentService;

    public AppointmentController(AppointmentService appointmentService) {
        this.appointmentService = appointmentService;
    }

    // GET /api/appointments (all for staff) or /api/appointments?patientId=1 (for one patient)
    @GetMapping
    public List<Map<String, Object>> list(@RequestParam(required = false) Integer patientId) {
        return appointmentService.getAppointments(patientId);
    }

    // POST /api/appointments
    // Creates a new appointment, pending payment, queue ticket, and notification
    @PostMapping
    public ResponseEntity<Map<String, Object>> book(@RequestBody Map<String, Object> body) {
        Map<String, Object> created = appointmentService.bookAppointment(body);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    // PATCH /api/appointments/{id}/status
    // Staff updates status to "Confirmed", "Completed", or "Cancelled"
    @PatchMapping("/{id}/status")
    public Map<String, Object> changeStatus(
            @PathVariable Integer id,
            @RequestBody Map<String, String> body
    ) {
        String status = body.get("status");
        if (status == null || status.isBlank()) {
            throw new IllegalArgumentException("Appointment status is required.");
        }
        return appointmentService.updateStatus(id, status.trim());
    }

    // PATCH /api/appointments/{id}/cancel
    // Patient cancels their own upcoming appointment (at least 20 mins before schedule)
    @PatchMapping("/{id}/cancel")
    public Map<String, Object> cancelByPatient(
            @PathVariable Integer id,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        Integer patientId = null;
        if (body != null) {
            patientId = RequestSupport.parseIntOrNull(body.get("patientId"));
        }
        return appointmentService.cancelByPatient(id, patientId);
    }
}
