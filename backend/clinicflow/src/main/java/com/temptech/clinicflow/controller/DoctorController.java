package com.temptech.clinicflow.controller;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.entity.Doctor;
import com.temptech.clinicflow.exception.NotFoundException;
import com.temptech.clinicflow.repository.DoctorRepository;

// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 7 - Doctors & Schedules (API Endpoints)
//
// Frontend connection: frontend/clinicflow/src/api/doctorApi.js
// Database table     : doctors (DoctorRepository)
// ============================================================

@RestController
@RequestMapping("/api/doctors")
public class DoctorController {

    private final DoctorRepository repository;

    public DoctorController(DoctorRepository repository) {
        this.repository = repository;
    }

    // GET /api/doctors
    // Returns all clinic doctors and their schedules
    @GetMapping
    public List<Map<String, Object>> listAll() {
        List<Map<String, Object>> result = new ArrayList<>();
        for (Doctor doctor : repository.findAll()) {
            result.add(toDto(doctor));
        }
        return result;
    }

    // POST /api/doctors
    // Adds a new doctor with specialty and schedule
    @PostMapping
    @Transactional
    public ResponseEntity<Map<String, Object>> create(@RequestBody Map<String, Object> body) {
        Doctor entity = new Doctor();
        applyFields(entity, body, true);
        Doctor saved = repository.save(entity);
        return ResponseEntity.status(HttpStatus.CREATED).body(toDto(saved));
    }

    // PUT /api/doctors/{id}
    // Updates doctor details, schedule, or availability
    @PutMapping("/{id}")
    @Transactional
    public Map<String, Object> update(@PathVariable Integer id, @RequestBody Map<String, Object> body) {
        Doctor entity = repository.findById(id).orElse(null);
        if (entity == null) {
            throw new NotFoundException("Doctor not found: " + id);
        }
        applyFields(entity, body, false);
        return toDto(repository.save(entity));
    }

    private void applyFields(Doctor target, Map<String, Object> body, boolean isCreate) {
        // 1. Doctor name
        Object nameVal = body.containsKey("name") ? body.get("name") : body.get("doctorName");
        if (nameVal != null) {
            String trimmed = String.valueOf(nameVal).trim();
            if (trimmed.isEmpty()) {
                throw new IllegalArgumentException("Doctor name is required.");
            }
            target.setDoctorName(trimmed);
        } else if (isCreate) {
            throw new IllegalArgumentException("Doctor name is required.");
        }

        // 2. Specialty & department
        Object specVal = body.containsKey("specialty") ? body.get("specialty") : body.get("specialization");
        if (specVal != null) {
            target.setSpecialization(String.valueOf(specVal).trim());
        }
        if (body.containsKey("department") && body.get("department") != null) {
            target.setDepartment(String.valueOf(body.get("department")).trim());
        }

        // 3. Reject past calendar dates & store normalized scheduleDates if provided
        if (body.containsKey("scheduleDates") && body.get("scheduleDates") instanceof Collection<?> dates) {
            List<String> validDates = validateScheduleDates(dates);
            target.setScheduleDates(validDates.isEmpty() ? null : String.join(",", validDates));
        }

        // 4. Schedule label & availability toggle
        if (body.containsKey("schedule") && body.get("schedule") != null) {
            target.setSchedule(String.valueOf(body.get("schedule")).trim());
            if (!body.containsKey("scheduleDates")) {
                target.setScheduleDates(null);
            }
        }
        if (body.containsKey("available") && body.get("available") != null) {
            target.setAvailable(Boolean.parseBoolean(String.valueOf(body.get("available"))));
        }
    }

    private List<String> validateScheduleDates(Collection<?> dates) {
        LocalDate today = LocalDate.now();
        List<String> normalized = new ArrayList<>();
        for (Object raw : dates) {
            if (raw == null) continue;
            String iso = String.valueOf(raw).trim();
            if (iso.isEmpty()) continue;

            try {
                LocalDate parsed = LocalDate.parse(iso);
                if (parsed.isBefore(today)) {
                    throw new IllegalArgumentException(
                            "Doctor schedule cannot include past dates. Please choose today or future dates only."
                    );
                }
                String canonical = parsed.toString();
                if (!normalized.contains(canonical)) {
                    normalized.add(canonical);
                }
            } catch (DateTimeParseException ex) {
                throw new IllegalArgumentException("Invalid schedule date: " + iso);
            }
        }
        normalized.sort(String::compareTo);
        return normalized;
    }

    private List<String> parseStoredScheduleDates(String raw) {
        List<String> list = new ArrayList<>();
        if (raw == null || raw.isBlank()) return list;
        for (String part : raw.split(",")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) {
                list.add(trimmed);
            }
        }
        return list;
    }

    private Map<String, Object> toDto(Doctor d) {
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", String.valueOf(d.getDoctorId()));
        dto.put("doctorId", d.getDoctorId());
        dto.put("name", d.getDoctorName());
        dto.put("specialty", d.getSpecialization() != null ? d.getSpecialization() : "");
        dto.put("department", d.getDepartment() != null ? d.getDepartment() : "");
        dto.put("schedule", d.getSchedule() != null ? d.getSchedule() : "");
        dto.put("scheduleDates", parseStoredScheduleDates(d.getScheduleDates()));
        dto.put("available", d.isAvailable());
        return dto;
    }
}
