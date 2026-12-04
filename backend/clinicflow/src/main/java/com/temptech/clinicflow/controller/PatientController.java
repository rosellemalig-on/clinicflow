package com.temptech.clinicflow.controller;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.AuthService;

// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 1 - Patient Information (API Endpoints)
//
// Frontend connection: frontend/clinicflow/src/api/patientApi.js
// Business logic     : AuthService.java (getPatientProfile, updatePatientProfile)
// ============================================================

@RestController
@RequestMapping("/api/patients")
public class PatientController {

    private final AuthService authService;

    public PatientController(AuthService authService) {
        this.authService = authService;
    }

    // GET /api/patients/profile?patientId=1
    // Loads the logged-in patient's profile and medical details
    @GetMapping("/profile")
    public Map<String, Object> fetchProfile(@RequestParam(required = false) Integer patientId) {
        return authService.getPatientProfile(patientId);
    }

    // PUT /api/patients/{patientId}
    // Saves edits made on the Patient Profile page
    @PutMapping("/{patientId}")
    public Map<String, Object> saveProfile(
            @PathVariable Integer patientId,
            @RequestBody Map<String, String> updates
    ) {
        return authService.updatePatientProfile(patientId, updates);
    }
}
