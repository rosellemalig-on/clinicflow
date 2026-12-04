package com.temptech.clinicflow.controller;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.QueueService;
import com.temptech.clinicflow.service.RequestSupport;

// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 8 - Staff Queue Management (API Endpoints)
//
// Frontend connection: frontend/clinicflow/src/api/queueApi.js
// Business logic     : QueueService.java
// ============================================================

@RestController
@RequestMapping("/api/queue")
public class QueueController {

    private final QueueService queueService;

    public QueueController(QueueService queueService) {
        this.queueService = queueService;
    }

    // GET /api/queue
    // Returns all doctor queues and every queue entry for the Staff Queue page
    @GetMapping
    public Map<String, Object> snapshot(@RequestParam(required = false) Integer patientId) {
        return queueService.getQueueSnapshot(patientId);
    }

    // POST /api/queue/action
    // Runs a staff queue action: "CALL_NEXT", "HOLD", "SKIP", or "RECALL"
    @PostMapping("/action")
    public Map<String, Object> handleAction(@RequestBody Map<String, Object> body) {
        Object actionVal = body.get("action");
        if (actionVal == null || String.valueOf(actionVal).isBlank()) {
            throw new IllegalArgumentException("Queue action is required.");
        }

        String action = String.valueOf(actionVal).trim();
        Object rawEntryId = body.containsKey("entryId") ? body.get("entryId") : body.get("queueEntryId");
        Integer entryId = RequestSupport.parseIntOrNull(rawEntryId);
        Integer patientId = RequestSupport.parseIntOrNull(body.get("patientId"));
        Integer doctorId = RequestSupport.parseIntOrNull(body.get("doctorId"));

        return queueService.performAction(action, entryId, patientId, doctorId);
    }
}
