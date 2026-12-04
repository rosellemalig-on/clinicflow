package com.temptech.clinicflow.controller;

import java.math.BigDecimal;
import java.util.ArrayList;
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

import com.temptech.clinicflow.entity.ClinicService;
import com.temptech.clinicflow.exception.NotFoundException;
import com.temptech.clinicflow.repository.ClinicServiceRepository;

// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 7 - Clinic Services (API Endpoints)
//
// Frontend connection: frontend/clinicflow/src/api/serviceApi.js
// Database table     : clinic_services (ClinicServiceRepository)
// ============================================================

@RestController
@RequestMapping("/api/services")
public class ClinicServiceController {

    private final ClinicServiceRepository repository;

    public ClinicServiceController(ClinicServiceRepository repository) {
        this.repository = repository;
    }

    // GET /api/services
    // Returns all clinic services (active and inactive)
    @GetMapping
    public List<Map<String, Object>> listAll() {
        List<Map<String, Object>> result = new ArrayList<>();
        for (ClinicService service : repository.findAll()) {
            result.add(toDto(service));
        }
        return result;
    }

    // POST /api/services
    // Creates a new clinic service
    @PostMapping
    @Transactional
    public ResponseEntity<Map<String, Object>> create(@RequestBody Map<String, Object> body) {
        ClinicService entity = new ClinicService();
        applyFields(entity, body, true);
        ClinicService saved = repository.save(entity);
        return ResponseEntity.status(HttpStatus.CREATED).body(toDto(saved));
    }

    // PUT /api/services/{id}
    // Updates an existing service's name, fee, duration, or active status
    @PutMapping("/{id}")
    @Transactional
    public Map<String, Object> update(@PathVariable Integer id, @RequestBody Map<String, Object> body) {
        ClinicService entity = repository.findById(id).orElse(null);
        if (entity == null) {
            throw new NotFoundException("Service not found: " + id);
        }
        applyFields(entity, body, false);
        return toDto(repository.save(entity));
    }

    // Validates and copies fields from the JSON request onto the ClinicService entity
    private void applyFields(ClinicService target, Map<String, Object> body, boolean isCreate) {
        // 1. Service name
        Object nameVal = body.containsKey("name") ? body.get("name") : body.get("serviceName");
        if (nameVal != null) {
            String trimmed = String.valueOf(nameVal).trim();
            if (trimmed.isEmpty()) {
                throw new IllegalArgumentException("Service name is required.");
            }
            target.setServiceName(trimmed);
        } else if (isCreate) {
            throw new IllegalArgumentException("Service name is required.");
        }

        // 2. Consultation fee
        if (body.containsKey("fee") && body.get("fee") != null) {
            target.setFee(parseValidFee(body.get("fee")));
        }

        // 3. Duration in minutes
        Object durVal = body.containsKey("durationMin") ? body.get("durationMin") : body.get("duration");
        if (durVal != null) {
            target.setDuration(parseValidDuration(durVal));
        } else if (isCreate && target.getDuration() <= 0) {
            target.setDuration(30);
        }

        // 4. Active / hidden status
        if (body.containsKey("active") && body.get("active") != null) {
            target.setActive(Boolean.parseBoolean(String.valueOf(body.get("active"))));
        }
    }

    private BigDecimal parseValidFee(Object rawFee) {
        try {
            BigDecimal fee = new BigDecimal(String.valueOf(rawFee).trim());
            if (fee.compareTo(BigDecimal.ZERO) < 0) {
                throw new IllegalArgumentException("Service fee cannot be negative.");
            }
            return fee;
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Service fee must be a valid number.");
        }
    }

    private int parseValidDuration(Object rawDuration) {
        try {
            int duration = rawDuration instanceof Number n
                    ? n.intValue()
                    : Integer.parseInt(String.valueOf(rawDuration).trim());
            if (duration <= 0) {
                throw new IllegalArgumentException("Service duration must be greater than 0 minutes.");
            }
            return duration;
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Service duration must be a valid whole number.");
        }
    }

    private Map<String, Object> toDto(ClinicService s) {
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", String.valueOf(s.getClinicServiceId()));
        dto.put("serviceId", s.getClinicServiceId());
        dto.put("name", s.getServiceName());
        dto.put("fee", s.getFee() != null ? s.getFee().doubleValue() : 0);
        dto.put("durationMin", s.getDuration());
        dto.put("active", s.isActive());
        return dto;
    }
}
