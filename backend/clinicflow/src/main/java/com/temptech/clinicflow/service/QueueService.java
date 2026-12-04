package com.temptech.clinicflow.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.temptech.clinicflow.entity.Appointment;
import com.temptech.clinicflow.entity.Doctor;
import com.temptech.clinicflow.entity.Queue;
import com.temptech.clinicflow.entity.QueueEntry;
import com.temptech.clinicflow.entity.TimeSlot;
import com.temptech.clinicflow.entity.VisitHistory;
import com.temptech.clinicflow.exception.NotFoundException;
import com.temptech.clinicflow.repository.AppointmentRepository;
import com.temptech.clinicflow.repository.DoctorRepository;
import com.temptech.clinicflow.repository.QueueEntryRepository;
import com.temptech.clinicflow.repository.QueueRepository;
import com.temptech.clinicflow.repository.VisitHistoryRepository;

// ============================================================
// OWNER   : Lepon (Patient Queue) & Padilla (Staff Queue Control)
// FEATURE : Feature 5 (My Queue) & Feature 8 (Queue Management)
//
// Used by : PatientQueueController.java, QueueController.java
// ============================================================

@Service
public class QueueService {

    private static final int AVG_MINUTES_PER_PATIENT = 5;

    private final QueueRepository queueRepository;
    private final QueueEntryRepository queueEntryRepository;
    private final AppointmentRepository appointmentRepository;
    private final VisitHistoryRepository visitHistoryRepository;
    private final DoctorRepository doctorRepository;
    private final NotificationService notificationService;

    public QueueService(
            QueueRepository queueRepository,
            QueueEntryRepository queueEntryRepository,
            AppointmentRepository appointmentRepository,
            VisitHistoryRepository visitHistoryRepository,
            DoctorRepository doctorRepository,
            NotificationService notificationService
    ) {
        this.queueRepository = queueRepository;
        this.queueEntryRepository = queueEntryRepository;
        this.appointmentRepository = appointmentRepository;
        this.visitHistoryRepository = visitHistoryRepository;
        this.doctorRepository = doctorRepository;
        this.notificationService = notificationService;
    }

    // ========================================================
    // 1. LIVE QUEUE SNAPSHOT (USED BY PATIENT & STAFF PAGES)
    // ========================================================

    public Map<String, Object> getQueueSnapshot(Integer patientId) {
        Queue queue = queueRepository.findTopByOrderByQueueIdDesc().orElse(null);
        List<QueueEntry> allEntries = queueEntryRepository.findAllByOrderByQueueEntryIdAsc();

        // Build tickets for the logged-in patient (if patientId was provided)
        List<Map<String, Object>> tickets = patientId != null
                ? buildPatientTickets(allEntries, patientId)
                : List.of();
        Map<String, Object> primaryTicket = tickets.isEmpty() ? null : tickets.get(0);

        // Determine headline "nowServingNumber" and "totalInQueue"
        int nowServingNumber;
        int totalInQueue;
        if (primaryTicket != null) {
            nowServingNumber = (Integer) primaryTicket.get("nowServingNumber");
            totalInQueue = (Integer) primaryTicket.get("totalInQueue");
        } else {
            QueueEntry serving = findFirstByStatus(allEntries, "Serving");
            if (serving != null) {
                nowServingNumber = QueueSupport.parseQueueNum(serving.getQueueNumber());
            } else {
                nowServingNumber = queue != null ? queue.getNowServing() : 0;
            }
            totalInQueue = countActive(allEntries);
        }

        // Convert every QueueEntry into a clean JSON row
        List<Map<String, Object>> entryDtos = new ArrayList<>();
        for (QueueEntry entry : allEntries) {
            entryDtos.add(toEntryDto(entry));
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("nowServingNumber", nowServingNumber);
        result.put("patientQueueNumber", primaryTicket != null ? primaryTicket.get("number") : 0);
        result.put("patientQueueCode", primaryTicket != null ? primaryTicket.get("code") : null);
        result.put("patientQueueStatus", primaryTicket != null ? primaryTicket.get("status") : null);
        result.put("hasActiveTicket", primaryTicket != null && Boolean.TRUE.equals(primaryTicket.get("active")));
        result.put("patientServiceName", primaryTicket != null ? primaryTicket.get("serviceName") : null);
        result.put("patientDoctorName", primaryTicket != null ? primaryTicket.get("doctorName") : null);
        result.put("patientAppointmentId", primaryTicket != null ? primaryTicket.get("appointmentId") : null);
        result.put("patientScheduledAt", primaryTicket != null ? primaryTicket.get("scheduledAt") : null);
        result.put("totalInQueue", totalInQueue);
        result.put("avgMinutesPerPatient", AVG_MINUTES_PER_PATIENT);
        result.put("entries", entryDtos);
        result.put("tickets", tickets);
        result.put("doctorQueues", buildDoctorQueues(allEntries));
        return result;
    }

    // ========================================================
    // 2. STAFF QUEUE ACTIONS (CALL_NEXT, HOLD, SKIP, RECALL)
    // ========================================================

    @Transactional
    public Map<String, Object> performAction(
            String action,
            Integer targetEntryId,
            Integer patientId,
            Integer doctorId
    ) {
        Queue queue = queueRepository.findTopByOrderByQueueIdDesc().orElse(null);
        List<QueueEntry> allEntries = queueEntryRepository.findAllByOrderByQueueEntryIdAsc();

        // Step 1: Identify which doctor's queue we are operating on
        Integer scopeDoctorId = doctorId;
        if (targetEntryId != null) {
            QueueEntry targetEntry = findById(allEntries, targetEntryId);
            if (targetEntry == null) {
                throw new NotFoundException("Queue entry not found: " + targetEntryId);
            }
            scopeDoctorId = QueueSupport.doctorIdOf(targetEntry);
        } else if (doctorId == null) {
            throw new IllegalArgumentException("Please select a doctor's queue first.");
        }

        List<QueueEntry> doctorEntries = entriesForDoctor(allEntries, scopeDoctorId);
        QueueEntry currentServing = findFirstByStatus(doctorEntries, "Serving");

        // Step 2: Run the requested action
        if ("CALL_NEXT".equalsIgnoreCase(action)) {
            handleCallNext(doctorEntries, currentServing, queue);
        } else if ("HOLD".equalsIgnoreCase(action)) {
            handleHold(doctorEntries, targetEntryId, currentServing);
        } else if ("SKIP".equalsIgnoreCase(action)) {
            handleSkip(doctorEntries, targetEntryId, currentServing, queue);
        } else if ("RECALL".equalsIgnoreCase(action)) {
            handleRecall(doctorEntries, targetEntryId, currentServing, queue);
        } else {
            throw new IllegalArgumentException("Unsupported queue action: " + action);
        }

        // Step 3: Return the refreshed live queue snapshot
        return getQueueSnapshot(patientId);
    }

    private void handleCallNext(List<QueueEntry> doctorEntries, QueueEntry currentServing, Queue queue) {
        // Complete the patient currently being served and save their visit history
        if (currentServing != null) {
            currentServing.setStatus("Completed");
            queueEntryRepository.save(currentServing);

            Appointment completedApt = currentServing.getAppointment();
            completedApt.setStatus("Completed");
            appointmentRepository.save(completedApt);

            recordVisitIfMissing(completedApt, currentServing);
        }

        // Promote the first Waiting patient in this doctor's queue to Serving
        QueueEntry nextWaiting = findFirstByStatus(doctorEntries, "Waiting");
        if (nextWaiting != null) {
            promoteToServing(nextWaiting, doctorEntries, queue);
        }
    }

    private void handleHold(List<QueueEntry> doctorEntries, Integer targetEntryId, QueueEntry currentServing) {
        QueueEntry target = resolveTarget(doctorEntries, targetEntryId, currentServing);
        if (target == null) {
            throw new IllegalArgumentException("No patient is currently being served to put on hold.");
        }
        ensureMutableEntry(target, "hold");
        target.setStatus("On Hold");
        queueEntryRepository.save(target);
    }

    private void handleSkip(
            List<QueueEntry> doctorEntries,
            Integer targetEntryId,
            QueueEntry currentServing,
            Queue queue
    ) {
        QueueEntry target = resolveTarget(doctorEntries, targetEntryId, currentServing);
        if (target == null) {
            throw new IllegalArgumentException("No patient is currently being served to skip.");
        }
        ensureMutableEntry(target, "skip");

        boolean wasServing = currentServing != null
                && currentServing.getQueueEntryId().equals(target.getQueueEntryId());
        target.setStatus("Skipped");
        queueEntryRepository.save(target);

        // If we skipped the person currently being served, automatically call the next Waiting patient
        if (wasServing) {
            QueueEntry nextWaiting = findFirstWaitingExcluding(doctorEntries, target.getQueueEntryId());
            if (nextWaiting != null) {
                promoteToServing(nextWaiting, doctorEntries, queue);
            }
        }
    }

    private void handleRecall(
            List<QueueEntry> doctorEntries,
            Integer targetEntryId,
            QueueEntry currentServing,
            Queue queue
    ) {
        if (targetEntryId == null) {
            throw new IllegalArgumentException("A queue entry ID is required to recall a patient.");
        }
        QueueEntry target = findById(doctorEntries, targetEntryId);
        if (target == null) {
            throw new NotFoundException("Queue entry not found: " + targetEntryId);
        }
        ensureMutableEntry(target, "recall");

        // Move whoever is currently Serving back to Waiting
        if (currentServing != null && !currentServing.getQueueEntryId().equals(target.getQueueEntryId())) {
            currentServing.setStatus("Waiting");
            queueEntryRepository.save(currentServing);
        }

        target.setStatus("Serving");
        queueEntryRepository.save(target);

        if (queue != null) {
            queue.setNowServing(QueueSupport.parseQueueNum(target.getQueueNumber()));
            queueRepository.save(queue);
        }
    }

    private void recordVisitIfMissing(Appointment completedApt, QueueEntry completedEntry) {
        if (visitHistoryRepository.existsByQueueEntry_QueueEntryId(completedEntry.getQueueEntryId())) {
            return;
        }
        VisitHistory vh = new VisitHistory();
        vh.setPatient(completedApt.getPatient());
        vh.setQueueEntry(completedEntry);
        vh.setVisitDate(LocalDate.now());
        String serviceName = completedApt.getResolvedService() != null
                ? completedApt.getResolvedService().getServiceName()
                : "Clinic Visit";
        vh.setOutcome("Completed - " + serviceName);
        visitHistoryRepository.save(vh);
    }

    private void promoteToServing(QueueEntry nextWaiting, List<QueueEntry> doctorEntries, Queue queue) {
        nextWaiting.setStatus("Serving");
        queueEntryRepository.save(nextWaiting);

        if (queue != null) {
            queue.setNowServing(QueueSupport.parseQueueNum(nextWaiting.getQueueNumber()));
            queueRepository.save(queue);
        }

        // Notify up to the next 3 Waiting patients in this doctor's queue
        Doctor doc = nextWaiting.getAppointment().getResolvedDoctor();
        String withDoctor = doc != null ? " with " + doc.getDoctorName() : "";

        List<QueueEntry> stillWaiting = new ArrayList<>();
        for (QueueEntry entry : doctorEntries) {
            boolean isDifferentEntry = !entry.getQueueEntryId().equals(nextWaiting.getQueueEntryId());
            if ("Waiting".equalsIgnoreCase(entry.getStatus()) && isDifferentEntry) {
                stillWaiting.add(entry);
            }
        }

        int notifyLimit = Math.min(stillWaiting.size(), 3);
        for (int i = 0; i < notifyLimit; i++) {
            QueueEntry upcoming = stillWaiting.get(i);
            int ahead = i + 1;
            if (ahead == 1) {
                notificationService.createNotification(
                        upcoming.getAppointment().getPatient(),
                        upcoming.getAppointment(),
                        "next",
                        "You are next in line!",
                        "Now serving " + nextWaiting.getQueueNumber() + withDoctor
                                + ". Please proceed near the consultation room."
                );
            } else {
                notificationService.createNotification(
                        upcoming.getAppointment().getPatient(),
                        upcoming.getAppointment(),
                        "approaching",
                        "Your turn is approaching",
                        "Now serving " + nextWaiting.getQueueNumber() + withDoctor + ". "
                                + ahead + " patients ahead of you."
                );
            }
        }
    }

    // ========================================================
    // 3. TICKET & DOCTOR QUEUE BUILDERS (DTOs)
    // ========================================================

    private List<Map<String, Object>> buildPatientTickets(List<QueueEntry> allEntries, Integer patientId) {
        List<QueueEntry> myEntries = new ArrayList<>();
        for (QueueEntry entry : allEntries) {
            if (entry.getAppointment() != null
                    && entry.getAppointment().getPatient() != null
                    && patientId.equals(entry.getAppointment().getPatient().getPatientId())) {
                myEntries.add(entry);
            }
        }
        if (myEntries.isEmpty()) {
            return List.of();
        }

        // Keep active tickets first (Serving at the top, then earliest schedule)
        List<QueueEntry> activeEntries = new ArrayList<>();
        for (QueueEntry entry : myEntries) {
            if (QueueSupport.isActive(entry.getStatus())) {
                activeEntries.add(entry);
            }
        }
        activeEntries.sort(
                Comparator.comparing((QueueEntry e) -> !"Serving".equalsIgnoreCase(e.getStatus()))
                        .thenComparing(this::scheduledAt, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(QueueEntry::getQueueEntryId)
        );

        // If no active tickets remain, show the patient's most recent ticket
        List<QueueEntry> entriesToShow = activeEntries.isEmpty()
                ? List.of(myEntries.get(myEntries.size() - 1))
                : activeEntries;

        List<Map<String, Object>> result = new ArrayList<>();
        for (QueueEntry entry : entriesToShow) {
            List<QueueEntry> doctorEntries = entriesForDoctor(allEntries, QueueSupport.doctorIdOf(entry));
            result.add(toTicketDto(entry, doctorEntries));
        }
        return result;
    }

    private Map<String, Object> toTicketDto(QueueEntry entry, List<QueueEntry> doctorEntries) {
        Appointment apt = entry.getAppointment();
        Doctor doc = apt.getResolvedDoctor();
        int number = QueueSupport.parseQueueNum(entry.getQueueNumber());
        boolean active = QueueSupport.isActive(entry.getStatus());

        // Count how many patients are currently ahead of this ticket
        QueueEntry serving = findFirstByStatus(doctorEntries, "Serving");
        int peopleAhead = 0;
        if (active && !"Serving".equalsIgnoreCase(entry.getStatus())) {
            if (serving != null) {
                peopleAhead++;
            }
            for (QueueEntry other : doctorEntries) {
                if ("Waiting".equalsIgnoreCase(other.getStatus())
                        && other.getQueueEntryId() < entry.getQueueEntryId()) {
                    peopleAhead++;
                }
            }
        }

        // Count how many patients before this ticket were already processed (for progress bar %)
        int processedBefore = 0;
        for (QueueEntry other : doctorEntries) {
            boolean done = "Completed".equalsIgnoreCase(other.getStatus())
                    || "Skipped".equalsIgnoreCase(other.getStatus());
            if (done && other.getQueueEntryId() < entry.getQueueEntryId()) {
                processedBefore++;
            }
        }

        int progressPercent;
        if ("Serving".equalsIgnoreCase(entry.getStatus()) || "Completed".equalsIgnoreCase(entry.getStatus())) {
            progressPercent = 100;
        } else if (!active) {
            progressPercent = 0;
        } else if (peopleAhead == 0) {
            progressPercent = 100;
        } else {
            progressPercent = Math.round(100f * processedBefore / (processedBefore + peopleAhead));
        }

        LocalDateTime when = scheduledAt(entry);
        Map<String, Object> t = new LinkedHashMap<>();
        t.put("queueEntryId", entry.getQueueEntryId());
        t.put("appointmentId", apt.getAppointmentId());
        t.put("doctorId", doc != null ? doc.getDoctorId() : null);
        t.put("doctorName", doc != null ? doc.getDoctorName() : "");
        t.put("serviceName", apt.getResolvedService() != null ? apt.getResolvedService().getServiceName() : "");
        t.put("code", entry.getQueueNumber());
        t.put("number", number);
        t.put("status", entry.getStatus());
        t.put("active", active);
        t.put("nowServingNumber", nowServingNumber(doctorEntries));
        t.put("nowServingCode", nowServingCode(doctorEntries));
        t.put("peopleAhead", peopleAhead);
        t.put("estimatedWaitMinutes", peopleAhead * AVG_MINUTES_PER_PATIENT);
        t.put("progressPercent", progressPercent);
        t.put("totalInQueue", countActive(doctorEntries));
        t.put("scheduledAt", when != null ? when.toString() : null);
        return t;
    }

    private List<Map<String, Object>> buildDoctorQueues(List<QueueEntry> allEntries) {
        List<Map<String, Object>> result = new ArrayList<>();

        for (Doctor doc : doctorRepository.findAll()) {
            List<QueueEntry> doctorEntries = entriesForDoctor(allEntries, doc.getDoctorId());
            QueueEntry serving = findFirstByStatus(doctorEntries, "Serving");

            Map<String, Object> q = new LinkedHashMap<>();
            q.put("doctorId", doc.getDoctorId());
            q.put("doctorName", doc.getDoctorName());
            q.put("specialty", doc.getSpecialization());
            q.put("nowServingNumber", nowServingNumber(doctorEntries));
            q.put("nowServingCode", nowServingCode(doctorEntries));
            q.put("servingEntryId", serving != null ? serving.getQueueEntryId() : null);
            q.put("servingPatientName", serving != null ? serving.getAppointment().getPatient().getUser().getName() : null);
            q.put(
                    "servingServiceName",
                    serving != null && serving.getAppointment().getResolvedService() != null
                            ? serving.getAppointment().getResolvedService().getServiceName()
                            : null
            );
            q.put("waiting", countStatus(doctorEntries, "Waiting"));
            q.put("onHold", countStatus(doctorEntries, "On Hold"));
            q.put("completed", countStatus(doctorEntries, "Completed"));
            q.put("total", doctorEntries.size());
            result.add(q);
        }

        return result;
    }

    private Map<String, Object> toEntryDto(QueueEntry entry) {
        Appointment apt = entry.getAppointment();
        Doctor doc = apt.getResolvedDoctor();
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", String.valueOf(entry.getQueueEntryId()));
        row.put("queueEntryId", entry.getQueueEntryId());
        row.put("number", QueueSupport.parseQueueNum(entry.getQueueNumber()));
        row.put("code", entry.getQueueNumber());
        row.put("patientName", apt.getPatient().getUser().getName());
        row.put("serviceName", apt.getResolvedService() != null ? apt.getResolvedService().getServiceName() : "");
        row.put("doctorId", doc != null ? doc.getDoctorId() : null);
        row.put("doctorName", doc != null ? doc.getDoctorName() : "");
        row.put("appointmentId", apt.getAppointmentId());
        row.put("status", entry.getStatus());
        return row;
    }

    // ========================================================
    // SMALL LOOKUP & COUNTING HELPERS
    // ========================================================

    private void ensureMutableEntry(QueueEntry entry, String verb) {
        if ("Completed".equalsIgnoreCase(entry.getStatus()) || "Cancelled".equalsIgnoreCase(entry.getStatus())) {
            throw new IllegalArgumentException(
                    "Cannot " + verb + " a queue entry that is already " + entry.getStatus().toLowerCase() + "."
            );
        }
    }

    private QueueEntry resolveTarget(List<QueueEntry> entries, Integer targetEntryId, QueueEntry currentServing) {
        if (targetEntryId != null) {
            return findById(entries, targetEntryId);
        }
        return currentServing;
    }

    private QueueEntry findById(List<QueueEntry> entries, Integer entryId) {
        for (QueueEntry entry : entries) {
            if (entry.getQueueEntryId().equals(entryId)) {
                return entry;
            }
        }
        return null;
    }

    private List<QueueEntry> entriesForDoctor(List<QueueEntry> allEntries, Integer doctorId) {
        List<QueueEntry> filtered = new ArrayList<>();
        for (QueueEntry entry : allEntries) {
            if (Objects.equals(QueueSupport.doctorIdOf(entry), doctorId)) {
                filtered.add(entry);
            }
        }
        return filtered;
    }

    private QueueEntry findFirstByStatus(List<QueueEntry> entries, String status) {
        for (QueueEntry entry : entries) {
            if (status.equalsIgnoreCase(entry.getStatus())) {
                return entry;
            }
        }
        return null;
    }

    private QueueEntry findFirstWaitingExcluding(List<QueueEntry> entries, Integer excludedId) {
        for (QueueEntry entry : entries) {
            if ("Waiting".equalsIgnoreCase(entry.getStatus()) && !entry.getQueueEntryId().equals(excludedId)) {
                return entry;
            }
        }
        return null;
    }

    private QueueEntry lastCalled(List<QueueEntry> doctorEntries) {
        QueueEntry serving = findFirstByStatus(doctorEntries, "Serving");
        if (serving != null) {
            return serving;
        }
        QueueEntry highestDone = null;
        int highestNum = -1;
        for (QueueEntry entry : doctorEntries) {
            if ("Completed".equalsIgnoreCase(entry.getStatus()) || "Skipped".equalsIgnoreCase(entry.getStatus())) {
                int num = QueueSupport.parseQueueNum(entry.getQueueNumber());
                if (num > highestNum) {
                    highestNum = num;
                    highestDone = entry;
                }
            }
        }
        return highestDone;
    }

    private int nowServingNumber(List<QueueEntry> doctorEntries) {
        QueueEntry last = lastCalled(doctorEntries);
        return last != null ? QueueSupport.parseQueueNum(last.getQueueNumber()) : 0;
    }

    private String nowServingCode(List<QueueEntry> doctorEntries) {
        QueueEntry last = lastCalled(doctorEntries);
        return last != null ? last.getQueueNumber() : null;
    }

    private int countStatus(List<QueueEntry> entries, String status) {
        int count = 0;
        for (QueueEntry entry : entries) {
            if (status.equalsIgnoreCase(entry.getStatus())) {
                count++;
            }
        }
        return count;
    }

    private int countActive(List<QueueEntry> entries) {
        int count = 0;
        for (QueueEntry entry : entries) {
            if (QueueSupport.isActive(entry.getStatus())) {
                count++;
            }
        }
        return count;
    }

    private LocalDateTime scheduledAt(QueueEntry entry) {
        if (entry.getAppointment() == null || entry.getAppointment().getSlot() == null) {
            return null;
        }
        TimeSlot slot = entry.getAppointment().getSlot();
        if (slot.getSlotDate() == null || slot.getStartTime() == null) {
            return null;
        }
        return LocalDateTime.of(slot.getSlotDate(), slot.getStartTime());
    }
}
