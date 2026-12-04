package com.temptech.clinicflow.controller;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.AppointmentService;

// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 2 - Available Time Slots (API Endpoint)
//
// Frontend connection: frontend/clinicflow/src/api/appointmentApi.js (getSlotsByDate)
// Business logic     : AppointmentService.java (getSlotsForDate)
// ============================================================

@RestController
@RequestMapping("/api/slots")
public class TimeSlotController {

    private final AppointmentService appointmentService;

    public TimeSlotController(AppointmentService appointmentService) {
        this.appointmentService = appointmentService;
    }

    // GET /api/slots?date=2026-12-03
    // Returns all time slots for the selected date (creates default slots if none exist yet)
    @GetMapping
    public List<Map<String, Object>> getSlots(@RequestParam(required = false) String date) {
        LocalDate targetDate;
        if (date == null || date.isBlank()) {
            targetDate = LocalDate.now();
        } else {
            targetDate = LocalDate.parse(date.trim());
        }
        return appointmentService.getSlotsForDate(targetDate);
    }
}
