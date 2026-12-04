package com.temptech.clinicflow.controller;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.AuthService;

// ============================================================
// OWNER   : Padilla
// FEATURE : Staff Patient Directory (API Endpoint)
//
// Frontend connection: frontend/clinicflow/src/api/patientApi.js (getStaffPatients)
// Business logic     : AuthService.java (getAllPatientsForStaff)
// ============================================================

@RestController
@RequestMapping("/api/staff/patients")
public class StaffPatientController {

    private final AuthService authService;

    public StaffPatientController(AuthService authService) {
        this.authService = authService;
    }

    // GET /api/staff/patients
    // Returns all registered patients along with their latest service and queue status
    @GetMapping
    public List<Map<String, Object>> listClinicPatients() {
        return authService.getAllPatientsForStaff();
    }
}
