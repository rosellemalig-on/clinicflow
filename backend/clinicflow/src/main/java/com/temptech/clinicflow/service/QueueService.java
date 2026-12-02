package com.temptech.clinicflow.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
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
import com.temptech.clinicflow.entity.VisitHistory;
import com.temptech.clinicflow.exception.NotFoundException;
import com.temptech.clinicflow.repository.AppointmentRepository;
import com.temptech.clinicflow.repository.DoctorRepository;
import com.temptech.clinicflow.repository.QueueEntryRepository;
import com.temptech.clinicflow.repository.QueueRepository;
import com.temptech.clinicflow.repository.VisitHistoryRepository;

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

    public Map<String, Object> getQueueSnapshot(Integer patientId) {
        Queue queue = queueRepository.findTopByOrderByQueueIdDesc().orElse(null);
        List<QueueEntry> entries = queueEntryRepository.findAllByOrderByQueueEntryIdAsc();

        List<Map<String, Object>> tickets = patientId != null
                ? buildPatientTickets(entries, patientId)
                : List.of();
        Map<String, Object> primary = tickets.isEmpty() ? null : tickets.get(0);

        int nowServingNumber;
        int totalInQueue;
        if (primary != null) {
            nowServingNumber = (Integer) primary.get("nowServingNumber");
            totalInQueue = (Integer) primary.get("totalInQueue");
        } else {
            QueueEntry serving = entries.stream()
                    .filter(e -> "Serving".equalsIgnoreCase(e.getStatus()))
                    .findFirst()
                    .orElse(null);
            nowServingNumber = serving != null
                    ? QueueSupport.parseQueueNum(serving.getQueueNumber())
                    : (queue != null ? queue.getNowServing() : 0);
            totalInQueue = (int) entries.stream()
                    .filter(e -> QueueSupport.isActive(e.getStatus()))
                    .count();
        }

        List<Map<String, Object>> entryDtos = entries.stream().map(e -> {
            Appointment apt = e.getAppointment();
            Doctor doc = apt.getResolvedDoctor();
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", String.valueOf(e.getQueueEntryId()));
            row.put("queueEntryId", e.getQueueEntryId());
            row.put("number", QueueSupport.parseQueueNum(e.getQueueNumber()));
            row.put("code", e.getQueueNumber());
            row.put("patientName", apt.getPatient().getUser().getName());
            row.put("serviceName", apt.getResolvedService() != null ? apt.getResolvedService().getServiceName() : "");
            row.put("doctorId", doc != null ? doc.getDoctorId() : null);
            row.put("doctorName", doc != null ? doc.getDoctorName() : "");
            row.put("appointmentId", apt.getAppointmentId());
            row.put("status", e.getStatus());
            return row;
        }).toList();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("nowServingNumber", nowServingNumber);
        result.put("patientQueueNumber", primary != null ? primary.get("number") : 0);
        result.put("patientQueueCode", primary != null ? primary.get("code") : null);
        result.put("patientQueueStatus", primary != null ? primary.get("status") : null);
        result.put("hasActiveTicket", primary != null && Boolean.TRUE.equals(primary.get("active")));
        result.put("patientServiceName", primary != null ? primary.get("serviceName") : null);
        result.put("patientDoctorName", primary != null ? primary.get("doctorName") : null);
        result.put("patientAppointmentId", primary != null ? primary.get("appointmentId") : null);
        result.put("patientScheduledAt", primary != null ? primary.get("scheduledAt") : null);
        result.put("totalInQueue", totalInQueue);
        result.put("avgMinutesPerPatient", AVG_MINUTES_PER_PATIENT);
        result.put("entries", entryDtos);
        result.put("tickets", tickets);
        result.put("doctorQueues", buildDoctorQueues(entries));
        return result;
    }

    private List<Map<String, Object>> buildPatientTickets(List<QueueEntry> allEntries, Integer patientId) {
        List<QueueEntry> mine = allEntries.stream()
                .filter(e -> e.getAppointment() != null
                        && e.getAppointment().getPatient() != null
                        && patientId.equals(e.getAppointment().getPatient().getPatientId()))
                .toList();
        if (mine.isEmpty()) return List.of();

        List<QueueEntry> active = mine.stream()
                .filter(e -> QueueSupport.isActive(e.getStatus()))
                .sorted(Comparator
                        .comparing((QueueEntry e) -> !"Serving".equalsIgnoreCase(e.getStatus()))
                        .thenComparing(e -> scheduledAt(e), Comparator.nullsLast(Comparator.<LocalDateTime>naturalOrder()))
                        .thenComparing(QueueEntry::getQueueEntryId))
                .toList();

        List<QueueEntry> shown = active.isEmpty() ? List.of(mine.get(mine.size() - 1)) : active;

        return shown.stream()
                .map(e -> ticketDto(e, entriesForDoctor(allEntries, QueueSupport.doctorIdOf(e))))
                .toList();
    }

    private Map<String, Object> ticketDto(QueueEntry entry, List<QueueEntry> doctorEntries) {
        Appointment apt = entry.getAppointment();
        Doctor doc = apt.getResolvedDoctor();
        int number = QueueSupport.parseQueueNum(entry.getQueueNumber());
        boolean active = QueueSupport.isActive(entry.getStatus());

        QueueEntry serving = findServing(doctorEntries);
        int peopleAhead = 0;
        if (active && !"Serving".equalsIgnoreCase(entry.getStatus())) {
            peopleAhead = (serving != null ? 1 : 0)
                    + (int) doctorEntries.stream()
                            .filter(e -> "Waiting".equalsIgnoreCase(e.getStatus())
                                    && e.getQueueEntryId() < entry.getQueueEntryId())
                            .count();
        }

        int processedBefore = (int) doctorEntries.stream()
                .filter(e -> ("Completed".equalsIgnoreCase(e.getStatus()) || "Skipped".equalsIgnoreCase(e.getStatus()))
                        && e.getQueueEntryId() < entry.getQueueEntryId())
                .count();
        int progress;
        if ("Serving".equalsIgnoreCase(entry.getStatus()) || "Completed".equalsIgnoreCase(entry.getStatus())) {
            progress = 100;
        } else if (!active) {
            progress = 0;
        } else if (peopleAhead == 0) {
            progress = 100;
        } else {
            progress = Math.round(100f * processedBefore / (processedBefore + peopleAhead));
        }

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
        t.put("progressPercent", progress);
        t.put("totalInQueue", (int) doctorEntries.stream().filter(e -> QueueSupport.isActive(e.getStatus())).count());
        LocalDateTime when = scheduledAt(entry);
        t.put("scheduledAt", when != null ? when.toString() : null);
        return t;
    }

    private List<Map<String, Object>> buildDoctorQueues(List<QueueEntry> allEntries) {
        return doctorRepository.findAll().stream().map(doc -> {
            List<QueueEntry> de = entriesForDoctor(allEntries, doc.getDoctorId());
            QueueEntry serving = findServing(de);
            Map<String, Object> q = new LinkedHashMap<>();
            q.put("doctorId", doc.getDoctorId());
            q.put("doctorName", doc.getDoctorName());
            q.put("specialty", doc.getSpecialization());
            q.put("nowServingNumber", nowServingNumber(de));
            q.put("nowServingCode", nowServingCode(de));
            q.put("servingEntryId", serving != null ? serving.getQueueEntryId() : null);
            q.put("servingPatientName", serving != null ? serving.getAppointment().getPatient().getUser().getName() : null);
            q.put("servingServiceName", serving != null && serving.getAppointment().getResolvedService() != null
                    ? serving.getAppointment().getResolvedService().getServiceName() : null);
            q.put("waiting", countStatus(de, "Waiting"));
            q.put("onHold", countStatus(de, "On Hold"));
            q.put("completed", countStatus(de, "Completed"));
            q.put("total", de.size());
            return q;
        }).toList();
    }

    @Transactional
    public Map<String, Object> performAction(String action, Integer targetEntryId, Integer patientId, Integer doctorId) {
        Queue queue = queueRepository.findTopByOrderByQueueIdDesc().orElse(null);
        List<QueueEntry> allEntries = queueEntryRepository.findAllByOrderByQueueEntryIdAsc();

        Integer scopeDoctorId = doctorId;
        if (targetEntryId != null) {
            QueueEntry targetEntry = allEntries.stream()
                    .filter(e -> e.getQueueEntryId().equals(targetEntryId))
                    .findFirst()
                    .orElseThrow(() -> new NotFoundException("Queue entry not found: " + targetEntryId));
            scopeDoctorId = QueueSupport.doctorIdOf(targetEntry);
        } else if (doctorId == null) {
            throw new IllegalArgumentException("Please select a doctor's queue first.");
        }

        List<QueueEntry> entries = entriesForDoctor(allEntries, scopeDoctorId);
        QueueEntry currentServing = findServing(entries);

        if ("CALL_NEXT".equalsIgnoreCase(action)) {
            if (currentServing != null) {
                currentServing.setStatus("Completed");
                queueEntryRepository.save(currentServing);

                Appointment completedApt = currentServing.getAppointment();
                completedApt.setStatus("Completed");
                appointmentRepository.save(completedApt);

                if (!visitHistoryRepository.existsByQueueEntry_QueueEntryId(currentServing.getQueueEntryId())) {
                    VisitHistory vh = new VisitHistory();
                    vh.setPatient(completedApt.getPatient());
                    vh.setQueueEntry(currentServing);
                    vh.setVisitDate(LocalDate.now());
                    String completedSvc = completedApt.getResolvedService() != null
                            ? completedApt.getResolvedService().getServiceName()
                            : "Clinic Visit";
                    vh.setOutcome("Completed - " + completedSvc);
                    visitHistoryRepository.save(vh);
                }
            }

            QueueEntry nextWaiting = entries.stream()
                    .filter(e -> "Waiting".equalsIgnoreCase(e.getStatus()))
                    .findFirst()
                    .orElse(null);

            if (nextWaiting != null) {
                promoteToServing(nextWaiting, entries, queue);
            }
        } else if ("HOLD".equalsIgnoreCase(action)) {
            QueueEntry target = resolveTarget(entries, targetEntryId, currentServing);
            if (target == null) {
                throw new IllegalArgumentException("No patient is currently being served to put on hold.");
            }
            ensureMutableEntry(target, "hold");
            target.setStatus("On Hold");
            queueEntryRepository.save(target);
        } else if ("SKIP".equalsIgnoreCase(action)) {
            QueueEntry target = resolveTarget(entries, targetEntryId, currentServing);
            if (target == null) {
                throw new IllegalArgumentException("No patient is currently being served to skip.");
            }
            ensureMutableEntry(target, "skip");
            boolean wasServing = currentServing != null
                    && currentServing.getQueueEntryId().equals(target.getQueueEntryId());
            target.setStatus("Skipped");
            queueEntryRepository.save(target);

            if (wasServing) {
                QueueEntry nextWaiting = entries.stream()
                        .filter(e -> "Waiting".equalsIgnoreCase(e.getStatus())
                                && !e.getQueueEntryId().equals(target.getQueueEntryId()))
                        .findFirst()
                        .orElse(null);
                if (nextWaiting != null) {
                    promoteToServing(nextWaiting, entries, queue);
                }
            }
        } else if ("RECALL".equalsIgnoreCase(action)) {
            if (targetEntryId == null) {
                throw new IllegalArgumentException("A queue entry ID is required to recall a patient.");
            }
            QueueEntry target = entries.stream()
                    .filter(e -> e.getQueueEntryId().equals(targetEntryId))
                    .findFirst()
                    .orElseThrow(() -> new NotFoundException("Queue entry not found: " + targetEntryId));
            ensureMutableEntry(target, "recall");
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
        } else {
            throw new IllegalArgumentException("Unsupported queue action: " + action);
        }

        return getQueueSnapshot(patientId);
    }

    private void ensureMutableEntry(QueueEntry entry, String verb) {
        if ("Completed".equalsIgnoreCase(entry.getStatus()) || "Cancelled".equalsIgnoreCase(entry.getStatus())) {
            throw new IllegalArgumentException(
                    "Cannot " + verb + " a queue entry that is already " + entry.getStatus().toLowerCase() + "."
            );
        }
    }

    private void promoteToServing(QueueEntry nextWaiting, List<QueueEntry> entries, Queue queue) {
        nextWaiting.setStatus("Serving");
        queueEntryRepository.save(nextWaiting);

        if (queue != null) {
            queue.setNowServing(QueueSupport.parseQueueNum(nextWaiting.getQueueNumber()));
            queueRepository.save(queue);
        }

        Doctor doc = nextWaiting.getAppointment().getResolvedDoctor();
        String withDoctor = doc != null ? " with " + doc.getDoctorName() : "";
        List<QueueEntry> stillWaiting = entries.stream()
                .filter(e -> "Waiting".equalsIgnoreCase(e.getStatus())
                        && !e.getQueueEntryId().equals(nextWaiting.getQueueEntryId()))
                .toList();

        for (int i = 0; i < stillWaiting.size() && i < 3; i++) {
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

    private QueueEntry resolveTarget(List<QueueEntry> entries, Integer targetEntryId, QueueEntry currentServing) {
        if (targetEntryId != null) {
            return entries.stream()
                    .filter(e -> e.getQueueEntryId().equals(targetEntryId))
                    .findFirst()
                    .orElse(null);
        }
        return currentServing;
    }

    private List<QueueEntry> entriesForDoctor(List<QueueEntry> all, Integer doctorId) {
        return all.stream()
                .filter(e -> Objects.equals(QueueSupport.doctorIdOf(e), doctorId))
                .toList();
    }

    private QueueEntry findServing(List<QueueEntry> doctorEntries) {
        return doctorEntries.stream()
                .filter(e -> "Serving".equalsIgnoreCase(e.getStatus()))
                .findFirst()
                .orElse(null);
    }

    private QueueEntry lastCalled(List<QueueEntry> doctorEntries) {
        QueueEntry serving = findServing(doctorEntries);
        if (serving != null) return serving;
        return doctorEntries.stream()
                .filter(e -> "Completed".equalsIgnoreCase(e.getStatus()) || "Skipped".equalsIgnoreCase(e.getStatus()))
                .max(Comparator.comparingInt(e -> QueueSupport.parseQueueNum(e.getQueueNumber())))
                .orElse(null);
    }

    private int nowServingNumber(List<QueueEntry> doctorEntries) {
        QueueEntry last = lastCalled(doctorEntries);
        return last != null ? QueueSupport.parseQueueNum(last.getQueueNumber()) : 0;
    }

    private String nowServingCode(List<QueueEntry> doctorEntries) {
        QueueEntry last = lastCalled(doctorEntries);
        return last != null ? last.getQueueNumber() : null;
    }

    private int countStatus(List<QueueEntry> doctorEntries, String status) {
        return (int) doctorEntries.stream().filter(e -> status.equalsIgnoreCase(e.getStatus())).count();
    }

    private LocalDateTime scheduledAt(QueueEntry entry) {
        if (entry.getAppointment() == null || entry.getAppointment().getSlot() == null) return null;
        var slot = entry.getAppointment().getSlot();
        if (slot.getSlotDate() == null || slot.getStartTime() == null) return null;
        return LocalDateTime.of(slot.getSlotDate(), slot.getStartTime());
    }
}