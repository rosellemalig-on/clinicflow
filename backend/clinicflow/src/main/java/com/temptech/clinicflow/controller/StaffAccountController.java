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
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.AuthService;
import com.temptech.clinicflow.service.RequestSupport;

// ============================================================
// OWNER   : Padilla
// FEATURE : Staff Accounts Management (API Endpoints)
//
// Frontend connection: frontend/clinicflow/src/api/staffApi.js
// Business logic     : AuthService.java
// ============================================================

@RestController
@RequestMapping("/api/staff/accounts")
public class StaffAccountController {

    private final AuthService authService;

    public StaffAccountController(AuthService authService) {
        this.authService = authService;
    }

    // GET /api/staff/accounts
    // Returns all staff login accounts
    @GetMapping
    public List<Map<String, Object>> listStaffAccounts() {
        return authService.getAllStaffAccounts();
    }

    // POST /api/staff/accounts
    // Creates a new staff portal account
    @PostMapping
    public ResponseEntity<Map<String, Object>> createStaffAccount(@RequestBody Map<String, String> payload) {
        Map<String, Object> created = authService.createStaffAccount(payload);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    // PATCH /api/staff/accounts/{staffId}/status
    // Activates or deactivates a staff account
    @PatchMapping("/{staffId}/status")
    public Map<String, Object> updateStaffStatus(
            @PathVariable Integer staffId,
            @RequestBody Map<String, Object> body
    ) {
        if (!body.containsKey("active") || body.get("active") == null) {
            throw new IllegalArgumentException("Account active status is required.");
        }
        boolean active = Boolean.parseBoolean(String.valueOf(body.get("active")));
        Integer actingUserId = RequestSupport.parseIntOrNull(body.get("actingUserId"));
        return authService.updateStaffStatus(staffId, active, actingUserId);
    }
}
