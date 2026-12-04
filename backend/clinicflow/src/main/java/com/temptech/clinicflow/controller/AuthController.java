package com.temptech.clinicflow.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.AuthService;

// ============================================================
// OWNER   : Malig-on
// FEATURE : Authentication - Login & Register (API Endpoints)
//
// Frontend connection: frontend/clinicflow/src/api/authApi.js
// Business logic     : AuthService.java
// ============================================================

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    // POST /api/auth/register
    // Creates a new patient account + patient profile
    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> registerAccount(@RequestBody Map<String, String> payload) {
        Map<String, Object> created = authService.register(payload);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    // POST /api/auth/register-staff
    // Creates a new staff account (requires valid clinicflow.staff.access-code)
    @PostMapping("/register-staff")
    public ResponseEntity<Map<String, Object>> registerStaffAccount(@RequestBody Map<String, String> payload) {
        Map<String, Object> created = authService.registerStaff(payload);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    // POST /api/auth/login
    // Verifies email, password, active flag, and role ("patient" or "staff")
    @PostMapping("/login")
    public Map<String, Object> loginAccount(@RequestBody Map<String, String> payload) {
        return authService.login(payload);
    }

    // PATCH /api/auth/change-password
    // Verifies current password and updates to a new hashed password
    @PatchMapping("/change-password")
    public Map<String, Object> changePassword(@RequestBody Map<String, Object> payload) {
        return authService.changePassword(payload);
    }
}
