package com.temptech.clinicflow.controller;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.QueueService;

// ============================================================
// OWNER   : Lepon
// FEATURE : Feature 5 - Patient Live Queue (API Endpoint)
//
// Frontend connection: frontend/clinicflow/src/api/myQueueApi.js
// Business logic     : QueueService.java (getQueueSnapshot)
// ============================================================

@RestController
@RequestMapping("/api/patient/queue")
public class PatientQueueController {

    private final QueueService queueService;

    public PatientQueueController(QueueService queueService) {
        this.queueService = queueService;
    }

    // GET /api/patient/queue?patientId=1
    // Returns the logged-in patient's live queue ticket(s) and wait estimates
    @GetMapping
    public Map<String, Object> patientSnapshot(@RequestParam(required = false) Integer patientId) {
        return queueService.getQueueSnapshot(patientId);
    }
}
