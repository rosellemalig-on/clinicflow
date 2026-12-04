package com.temptech.clinicflow.controller;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.ReportService;

// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 9 - Reports & Analytics (API Endpoint)
//
// Frontend connection: frontend/clinicflow/src/api/reportApi.js
// Business logic     : ReportService.java
// ============================================================

@RestController
@RequestMapping("/api/reports")
public class ReportController {

    private final ReportService reportService;

    public ReportController(ReportService reportService) {
        this.reportService = reportService;
    }

    // GET /api/reports/summary?staffId=1
    // Returns daily patient counts, total bookings, and the most requested service
    @GetMapping("/summary")
    public Map<String, Object> summary(@RequestParam(required = false) Integer staffId) {
        return reportService.getSummary(staffId);
    }
}
