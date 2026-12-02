package com.temptech.clinicflow.controller;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.entity.ClinicService;
import com.temptech.clinicflow.entity.Doctor;
import com.temptech.clinicflow.entity.DoctorClinicService;
import com.temptech.clinicflow.exception.NotFoundException;
import com.temptech.clinicflow.repository.ClinicServiceRepository;
import com.temptech.clinicflow.repository.DoctorClinicServiceRepository;
import com.temptech.clinicflow.repository.DoctorRepository;

// Connects the doctor_services table: which doctor handles which service

@RestController
@RequestMapping("/api/doctor-services")
public class DoctorServiceController {

    private final DoctorClinicServiceRepository linkRepository;
    private final DoctorRepository doctorRepository;
    private final ClinicServiceRepository serviceRepository;

    public DoctorServiceController(
            DoctorClinicServiceRepository linkRepository,
            DoctorRepository doctorRepository,
            ClinicServiceRepository serviceRepository) {
        this.linkRepository = linkRepository;
        this.doctorRepository = doctorRepository;
        this.serviceRepository = serviceRepository;
    }

    // GET /api/doctor-services  -> [{doctorId: 1, serviceId: 2}, ...]
    @GetMapping
    public List<Map<String, Object>> listAll() {
        List<Map<String, Object>> result = new ArrayList<>();
        for (DoctorClinicService link : linkRepository.findAll()) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("doctorId", link.getDoctor().getDoctorId());
            item.put("serviceId", link.getService().getClinicServiceId());
            result.add(item);
        }
        return result;
    }

    // PUT /api/doctor-services/1  body: {"serviceIds": [1, 2]}
    @PutMapping("/{doctorId}")
    @Transactional
    public List<Map<String, Object>> save(
            @PathVariable Integer doctorId,
            @RequestBody Map<String, List<Integer>> body) {

        Doctor doctor = doctorRepository.findById(doctorId)
                .orElseThrow(() -> new NotFoundException("Doctor not found: " + doctorId));

        // 1. Delete existing links for this doctor
        linkRepository.deleteByDoctor_DoctorId(doctorId);
        linkRepository.flush();

        // 2. Save deduplicated links
        List<Integer> rawIds = body != null ? body.get("serviceIds") : null;
        Set<Integer> uniqueIds = new LinkedHashSet<>();
        if (rawIds != null) {
            for (Integer id : rawIds) {
                if (id != null) {
                    uniqueIds.add(id);
                }
            }
        }
        for (Integer serviceId : uniqueIds) {
            ClinicService service = serviceRepository.findById(serviceId)
                    .orElseThrow(() -> new NotFoundException("Service not found: " + serviceId));
            DoctorClinicService link = new DoctorClinicService();
            link.setDoctor(doctor);
            link.setService(service);
            linkRepository.save(link);
        }

        return listAll();
    }
}