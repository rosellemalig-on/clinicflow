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
// FEATURE : Reports & Analytics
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
            StaffRepository staffRepository) {
        this.appointmentRepository = appointmentRepository;
        this.reportRepository = reportRepository;
        this.queueEntryRepository = queueEntryRepository;
        this.staffRepository = staffRepository;
    }

    @Transactional
    public Map<String, Object> getSummary(Integer staffId) {
        List<Appointment> activeAppointments = appointmentRepository.findAll().stream()
                .filter(apt -> !"Cancelled".equalsIgnoreCase(apt.getStatus()))
                .toList();

        Map<DayOfWeek, String> labels = new LinkedHashMap<>();
        labels.put(DayOfWeek.MONDAY, "Mon");
        labels.put(DayOfWeek.TUESDAY, "Tue");
        labels.put(DayOfWeek.WEDNESDAY, "Wed");
        labels.put(DayOfWeek.THURSDAY, "Thu");
        labels.put(DayOfWeek.FRIDAY, "Fri");
        labels.put(DayOfWeek.SATURDAY, "Sat");
        labels.put(DayOfWeek.SUNDAY, "Sun");

        Map<String, Integer> dayCounts = new LinkedHashMap<>();
        labels.values().forEach(day -> dayCounts.put(day, 0));

        Map<String, Integer> serviceCounts = new LinkedHashMap<>();
        for (Appointment apt : activeAppointments) {
            if (apt.getSlot() != null && apt.getSlot().getSlotDate() != null) {
                String label = labels.get(apt.getSlot().getSlotDate().getDayOfWeek());
                if (label != null) {
                    dayCounts.put(label, dayCounts.get(label) + 1);
                }
            }
            if (apt.getResolvedService() != null) {
                String svcName = apt.getResolvedService().getServiceName();
                serviceCounts.put(svcName, serviceCounts.getOrDefault(svcName, 0) + 1);
            }
        }

        List<Map<String, Object>> dailyStats = new ArrayList<>();
        dayCounts.forEach((day, count) -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("day", day);
            item.put("patients", count);
            dailyStats.add(item);
        });

        String topService = serviceCounts.entrySet().stream()
                .max(Map.Entry.comparingByValue())
                .map(Map.Entry::getKey)
                .orElse("No bookings yet");

        // Save today's summary into the reports table (one row per day)
        saveTodayReport(activeAppointments.size(), topService, staffId);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("totalAppointments", activeAppointments.size());
        result.put("mostRequestedService", topService);
        result.put("dailyStats", dailyStats);
        return result;
    }

    private void saveTodayReport(int totalPatients, String topService, Integer staffId) {
        int skipped = 0;
        for (QueueEntry entry : queueEntryRepository.findAll()) {
            if ("Skipped".equalsIgnoreCase(entry.getStatus())) {
                skipped++;
            }
        }

        LocalDate today = LocalDate.now();
        Report report = reportRepository.findFirstByReportDateOrderByReportIdDesc(today).orElseGet(Report::new);
        report.setReportDate(today);
        report.setTotalPatients(totalPatients);
        report.setSkippedCount(skipped);
        report.setTopService(topService);
        if (staffId != null) {
            report.setStaff(staffRepository.findById(staffId).orElse(null));
        }
        reportRepository.save(report);
    }
}