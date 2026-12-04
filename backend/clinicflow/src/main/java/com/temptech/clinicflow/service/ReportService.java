package com.temptech.clinicflow.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.temptech.clinicflow.entity.Appointment;
import com.temptech.clinicflow.entity.QueueEntry;
import com.temptech.clinicflow.entity.Report;
import com.temptech.clinicflow.repository.AppointmentRepository;
import com.temptech.clinicflow.repository.QueueEntryRepository;
import com.temptech.clinicflow.repository.ReportRepository;
import com.temptech.clinicflow.repository.StaffRepository;

// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 9 - Reports & Analytics (Business Logic)
//
// Used by : ReportController.java
// ============================================================

@Service
public class ReportService {

    private final AppointmentRepository appointmentRepository;
    private final ReportRepository reportRepository;
    private final QueueEntryRepository queueEntryRepository;
    private final StaffRepository staffRepository;

    public ReportService(
            AppointmentRepository appointmentRepository,
            ReportRepository reportRepository,
            QueueEntryRepository queueEntryRepository,
            StaffRepository staffRepository
    ) {
        this.appointmentRepository = appointmentRepository;
        this.reportRepository = reportRepository;
        this.queueEntryRepository = queueEntryRepository;
        this.staffRepository = staffRepository;
    }

    @Transactional
    public Map<String, Object> getSummary(Integer staffId) {
        // Step 1: Collect all non-cancelled appointments
        List<Appointment> activeAppointments = new ArrayList<>();
        for (Appointment apt : appointmentRepository.findAll()) {
            if (!"Cancelled".equalsIgnoreCase(apt.getStatus())) {
                activeAppointments.add(apt);
            }
        }

        // Step 2: Prepare Mon..Sun counters initialized to 0
        Map<DayOfWeek, String> dayLabels = buildDayLabels();
        Map<String, Integer> dayCounts = new LinkedHashMap<>();
        for (String label : dayLabels.values()) {
            dayCounts.put(label, 0);
        }

        // Step 3: Tally appointments by day of week and by service name
        Map<String, Integer> serviceCounts = new LinkedHashMap<>();
        for (Appointment apt : activeAppointments) {
            if (apt.getSlot() != null && apt.getSlot().getSlotDate() != null) {
                String label = dayLabels.get(apt.getSlot().getSlotDate().getDayOfWeek());
                if (label != null) {
                    dayCounts.put(label, dayCounts.get(label) + 1);
                }
            }
            if (apt.getResolvedService() != null) {
                String svcName = apt.getResolvedService().getServiceName();
                serviceCounts.put(svcName, serviceCounts.getOrDefault(svcName, 0) + 1);
            }
        }

        // Step 4: Format Mon..Sun chart rows
        List<Map<String, Object>> dailyStats = new ArrayList<>();
        for (Map.Entry<String, Integer> entry : dayCounts.entrySet()) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("day", entry.getKey());
            item.put("patients", entry.getValue());
            dailyStats.add(item);
        }

        // Step 5: Find the service with the highest booking count
        String topService = findTopService(serviceCounts);

        // Step 6: Save or update today's summary row in the reports table
        saveTodayReport(activeAppointments.size(), topService, staffId);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("totalAppointments", activeAppointments.size());
        result.put("mostRequestedService", topService);
        result.put("dailyStats", dailyStats);
        return result;
    }

    private Map<DayOfWeek, String> buildDayLabels() {
        Map<DayOfWeek, String> labels = new LinkedHashMap<>();
        labels.put(DayOfWeek.MONDAY, "Mon");
        labels.put(DayOfWeek.TUESDAY, "Tue");
        labels.put(DayOfWeek.WEDNESDAY, "Wed");
        labels.put(DayOfWeek.THURSDAY, "Thu");
        labels.put(DayOfWeek.FRIDAY, "Fri");
        labels.put(DayOfWeek.SATURDAY, "Sat");
        labels.put(DayOfWeek.SUNDAY, "Sun");
        return labels;
    }

    private String findTopService(Map<String, Integer> serviceCounts) {
        String topService = "No bookings yet";
        int highestCount = 0;
        for (Map.Entry<String, Integer> entry : serviceCounts.entrySet()) {
            if (entry.getValue() > highestCount) {
                highestCount = entry.getValue();
                topService = entry.getKey();
            }
        }
        return topService;
    }

    private void saveTodayReport(int totalPatients, String topService, Integer staffId) {
        int skippedCount = 0;
        for (QueueEntry entry : queueEntryRepository.findAll()) {
            if ("Skipped".equalsIgnoreCase(entry.getStatus())) {
                skippedCount++;
            }
        }

        LocalDate today = LocalDate.now();
        Report report = reportRepository.findFirstByReportDateOrderByReportIdDesc(today).orElse(null);
        if (report == null) {
            report = new Report();
        }
        report.setReportDate(today);
        report.setTotalPatients(totalPatients);
        report.setSkippedCount(skippedCount);
        report.setTopService(topService);
        if (staffId != null) {
            report.setStaff(staffRepository.findById(staffId).orElse(null));
        }
        reportRepository.save(report);
    }
}
