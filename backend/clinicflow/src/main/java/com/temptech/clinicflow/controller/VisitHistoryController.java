package com.temptech.clinicflow.controller;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.entity.Appointment;
import com.temptech.clinicflow.entity.QueueEntry;
import com.temptech.clinicflow.entity.VisitHistory;
import com.temptech.clinicflow.repository.VisitHistoryRepository;

// ============================================================
// OWNER   : Lepon
// FEATURE : Feature 6 - Visit History (API Endpoint)
// ============================================================

@RestController
@RequestMapping("/api/history")
public class VisitHistoryController {

    private final VisitHistoryRepository visitHistoryRepository;

    public VisitHistoryController(VisitHistoryRepository visitHistoryRepository) {
        this.visitHistoryRepository = visitHistoryRepository;
    }

    // GET /api/history or /api/history?patientId=1
    // Returns completed clinic visit records (newest first)
    @GetMapping
    public List<Map<String, Object>> list(@RequestParam(required = false) Integer patientId) {
        List<VisitHistory> records;
        if (patientId != null) {
            records = visitHistoryRepository.findByPatient_PatientIdOrderByVisitHistoryIdDesc(patientId);
        } else {
            records = visitHistoryRepository.findAllByOrderByVisitHistoryIdDesc();
        }

        List<Map<String, Object>> result = new ArrayList<>();
        for (VisitHistory record : records) {
            result.add(toDto(record));
        }
        return result;
    }

    private Map<String, Object> toDto(VisitHistory vh) {
        QueueEntry entry = vh.getQueueEntry();
        Appointment apt = entry != null ? entry.getAppointment() : null;

        String serviceName = "";
        if (apt != null && apt.getResolvedService() != null) {
            serviceName = apt.getResolvedService().getServiceName();
        }
        String doctorName = "";
        if (apt != null && apt.getResolvedDoctor() != null) {
            doctorName = apt.getResolvedDoctor().getDoctorName();
        }

        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", "VH-" + (100 + vh.getVisitHistoryId()));
        dto.put("visitHistoryId", vh.getVisitHistoryId());
        dto.put("patientId", vh.getPatient().getPatientId());
        dto.put("patientName", vh.getPatient().getUser().getName());
        dto.put("visitDate", vh.getVisitDate() != null ? vh.getVisitDate().toString() : "");
        dto.put("outcome", vh.getOutcome() != null ? vh.getOutcome() : "Completed");
        dto.put("queueNumber", entry != null ? entry.getQueueNumber() : "—");
        dto.put("serviceName", serviceName);
        dto.put("doctorName", doctorName);
        return dto;
    }
}
