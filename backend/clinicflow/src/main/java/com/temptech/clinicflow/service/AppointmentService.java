package com.temptech.clinicflow.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.temptech.clinicflow.entity.Appointment;
import com.temptech.clinicflow.entity.ClinicService;
import com.temptech.clinicflow.entity.Doctor;
import com.temptech.clinicflow.entity.Patient;
import com.temptech.clinicflow.entity.Payment;
import com.temptech.clinicflow.entity.Queue;
import com.temptech.clinicflow.entity.QueueEntry;
import com.temptech.clinicflow.entity.Staff;
import com.temptech.clinicflow.entity.TimeSlot;
import com.temptech.clinicflow.entity.VisitHistory;
import com.temptech.clinicflow.exception.NotFoundException;
import com.temptech.clinicflow.exception.SlotFullException;
import com.temptech.clinicflow.repository.AppointmentRepository;
import com.temptech.clinicflow.repository.ClinicServiceRepository;
import com.temptech.clinicflow.repository.DoctorRepository;
import com.temptech.clinicflow.repository.PaymentRepository;
import com.temptech.clinicflow.repository.QueueEntryRepository;
import com.temptech.clinicflow.repository.QueueRepository;
import com.temptech.clinicflow.repository.StaffRepository;
import com.temptech.clinicflow.repository.TimeSlotRepository;
import com.temptech.clinicflow.repository.VisitHistoryRepository;

// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 2 - Book Appointment & Time Slots
//
// Used by : AppointmentController.java, TimeSlotController.java
// ============================================================

@Service
public class AppointmentService {

    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("hh:mm a", Locale.ENGLISH);
    private static final int DEFAULT_SLOT_CAPACITY = 2;
    private static final int MINUTES_PER_PATIENT = 5;
    private static final int CANCEL_CUTOFF_MINUTES = 20;

    private final TimeSlotRepository timeSlotRepository;
    private final AppointmentRepository appointmentRepository;
    private final ClinicServiceRepository serviceRepository;
    private final DoctorRepository doctorRepository;
    private final PaymentRepository paymentRepository;
    private final QueueRepository queueRepository;
    private final QueueEntryRepository queueEntryRepository;
    private final StaffRepository staffRepository;
    private final VisitHistoryRepository visitHistoryRepository;
    private final AuthService authService;
    private final NotificationService notificationService;

    public AppointmentService(
            TimeSlotRepository timeSlotRepository,
            AppointmentRepository appointmentRepository,
            ClinicServiceRepository serviceRepository,
            DoctorRepository doctorRepository,
            PaymentRepository paymentRepository,
            QueueRepository queueRepository,
            QueueEntryRepository queueEntryRepository,
            StaffRepository staffRepository,
            VisitHistoryRepository visitHistoryRepository,
            AuthService authService,
            NotificationService notificationService
    ) {
        this.timeSlotRepository = timeSlotRepository;
        this.appointmentRepository = appointmentRepository;
        this.serviceRepository = serviceRepository;
        this.doctorRepository = doctorRepository;
        this.paymentRepository = paymentRepository;
        this.queueRepository = queueRepository;
        this.queueEntryRepository = queueEntryRepository;
        this.staffRepository = staffRepository;
        this.visitHistoryRepository = visitHistoryRepository;
        this.authService = authService;
        this.notificationService = notificationService;
    }

    // ========================================================
    // 1. TIME SLOTS FOR A SELECTED DATE
    // ========================================================

    @Transactional
    public List<Map<String, Object>> getSlotsForDate(LocalDate date) {
        List<TimeSlot> slots = timeSlotRepository.findBySlotDateOrderByStartTimeAsc(date);

        // If no time slots exist for that date yet, automatically create 4 default slots
        if (slots.isEmpty()) {
            Doctor defaultDoctor = findDefaultDoctor();
            ClinicService defaultService = findDefaultService();

            List<LocalTime> defaultTimes = List.of(
                    LocalTime.of(9, 0),
                    LocalTime.of(11, 0),
                    LocalTime.of(14, 0),
                    LocalTime.of(15, 30)
            );

            for (LocalTime startTime : defaultTimes) {
                TimeSlot slot = new TimeSlot();
                slot.setDoctor(defaultDoctor);
                slot.setService(defaultService);
                slot.setSlotDate(date);
                slot.setStartTime(startTime);
                slot.setCapacity(DEFAULT_SLOT_CAPACITY);
                slot.setBookedCount(0);
                slot.setStatus("Available");
                timeSlotRepository.save(slot);
            }

            slots = timeSlotRepository.findBySlotDateOrderByStartTimeAsc(date);
        }

        List<Map<String, Object>> result = new ArrayList<>();
        for (TimeSlot slot : slots) {
            result.add(toSlotDto(slot));
        }
        return result;
    }

    // ========================================================
    // 2. BOOK A NEW APPOINTMENT
    // ========================================================

    @Transactional
    public Map<String, Object> bookAppointment(Map<String, Object> req) {
        // Step 1: Read required IDs from the request body
        Integer patientId = RequestSupport.parseIntOrNull(req.get("patientId"));
        Integer serviceId = RequestSupport.parseIntOrNull(req.get("serviceId"));
        Integer doctorId = RequestSupport.parseIntOrNull(req.get("doctorId"));
        Integer slotId = RequestSupport.parseIntOrNull(req.get("slotId"));

        if (serviceId == null) {
            throw new IllegalArgumentException("Please select an active service.");
        }
        if (slotId == null) {
            throw new IllegalArgumentException("Please select a time slot.");
        }

        // Step 2: Look up Patient, active Service, and TimeSlot in the database
        Patient patient = authService.resolvePatient(patientId);

        ClinicService service = serviceRepository.findById(serviceId).orElse(null);
        if (service == null || !service.isActive()) {
            throw new IllegalArgumentException("Please select an active service.");
        }

        TimeSlot slot = timeSlotRepository.findById(slotId).orElse(null);
        if (slot == null) {
            throw new NotFoundException("Time slot not found: " + slotId);
        }

        // Step 3: Validate date, duplicate booking, and slot capacity
        if (slot.getSlotDate() != null && slot.getSlotDate().isBefore(LocalDate.now())) {
            throw new IllegalArgumentException(
                    "Appointments cannot be booked on dates that have already passed."
            );
        }

        boolean alreadyBookedAtSameTime = slot.getSlotDate() != null
                && slot.getStartTime() != null
                && appointmentRepository.existsActiveForPatientAtTime(
                        patient.getPatientId(), slot.getSlotDate(), slot.getStartTime());
        if (alreadyBookedAtSameTime) {
            throw new IllegalArgumentException(
                    "You already have an appointment on " + slot.getSlotDate() + " at "
                            + slot.getStartTime().format(TIME_FMT)
                            + ". You cannot book the same schedule time twice. Please choose a different time slot."
            );
        }

        if (slot.getBookedCount() >= slot.getCapacity()) {
            throw new SlotFullException("This time slot is already full. Please choose another available slot.");
        }

        // Step 4: Find the selected doctor and confirm they are available & on schedule
        Doctor selectedDoctor = resolveDoctorForBooking(slot, doctorId, req.get("doctorName"));
        if (selectedDoctor != null && !selectedDoctor.isAvailable()) {
            throw new IllegalArgumentException(
                    selectedDoctor.getDoctorName() + " is currently unavailable for bookings."
            );
        }
        DoctorScheduleSupport.validateDoctorSchedule(selectedDoctor, slot.getSlotDate(), slot.getStartTime());

        // Step 5: Reserve 1 spot in the time slot
        slot.setBookedCount(slot.getBookedCount() + 1);
        slot.setStatus(slot.getBookedCount() >= slot.getCapacity() ? "Full" : "Available");
        slot = timeSlotRepository.save(slot);

        // Step 6: Save the Appointment record
        Staff defaultStaff = findFirstStaff();

        Appointment appointment = new Appointment();
        appointment.setPatient(patient);
        appointment.setSlot(slot);
        appointment.setService(service);
        appointment.setDoctor(selectedDoctor);
        appointment.setApprovedBy(defaultStaff);
        appointment.setStatus("Confirmed");
        appointment = appointmentRepository.save(appointment);

        // Step 7: Create a Pending Payment record for this appointment
        createPendingPayment(appointment, service);

        // Step 8: Add the appointment into the doctor's Queue
        String queueCode = createQueueEntryForAppointment(appointment, slot, selectedDoctor, defaultStaff);

        // Step 9: Send a booking confirmation notification to the patient
        String formattedTime = slot.getStartTime() != null ? slot.getStartTime().format(TIME_FMT) : "09:00 AM";
        String doctorLabel = selectedDoctor != null ? " with " + selectedDoctor.getDoctorName() : "";
        notificationService.createNotification(
                patient,
                appointment,
                "update",
                "New appointment booked",
                service.getServiceName() + " on " + slot.getSlotDate() + " at " + formattedTime
                        + " (Queue " + queueCode + doctorLabel + "). Payment is pending."
        );

        return toAppointmentDto(appointment);
    }

    // ========================================================
    // 3. LIST, UPDATE STATUS, AND CANCEL APPOINTMENTS
    // ========================================================

    public List<Map<String, Object>> getAppointments(Integer patientId) {
        List<Appointment> appointments;
        if (patientId != null) {
            appointments = appointmentRepository.findByPatient_PatientIdOrderByAppointmentIdDesc(patientId);
        } else {
            appointments = appointmentRepository.findAllByOrderByAppointmentIdDesc();
        }

        List<Map<String, Object>> result = new ArrayList<>();
        for (Appointment apt : appointments) {
            result.add(toAppointmentDto(apt));
        }
        return result;
    }

    @Transactional
    public Map<String, Object> updateStatus(Integer appointmentId, String status) {
        String normalizedStatus = normalizeStatus(status);

        Appointment apt = appointmentRepository.findById(appointmentId).orElse(null);
        if (apt == null) {
            throw new NotFoundException("Appointment not found: " + appointmentId);
        }

        boolean wasCancelled = "Cancelled".equalsIgnoreCase(apt.getStatus());
        if (wasCancelled && !"Cancelled".equalsIgnoreCase(normalizedStatus)) {
            throw new IllegalArgumentException(
                    "Cancelled appointments cannot be changed to " + normalizedStatus + "."
            );
        }

        apt.setStatus(normalizedStatus);
        apt = appointmentRepository.save(apt);

        if ("Cancelled".equalsIgnoreCase(normalizedStatus) && !wasCancelled) {
            releaseSlotAndCancelQueue(apt);
        } else if ("Completed".equalsIgnoreCase(normalizedStatus)) {
            completeQueueAndRecordVisit(apt);
        }

        return toAppointmentDto(apt);
    }

    @Transactional
    public Map<String, Object> cancelByPatient(Integer appointmentId, Integer patientId) {
        Appointment apt = appointmentRepository.findById(appointmentId).orElse(null);
        if (apt == null) {
            throw new NotFoundException("Appointment not found: " + appointmentId);
        }

        // Rule 1: Patients can only cancel their own appointments
        if (patientId != null && apt.getPatient() != null
                && !patientId.equals(apt.getPatient().getPatientId())) {
            throw new IllegalArgumentException("You can only cancel your own appointments.");
        }

        // Rule 2: Cannot cancel if already cancelled or completed
        if ("Cancelled".equalsIgnoreCase(apt.getStatus())) {
            throw new IllegalArgumentException("This appointment is already cancelled.");
        }
        if ("Completed".equalsIgnoreCase(apt.getStatus())) {
            throw new IllegalArgumentException("Completed appointments cannot be cancelled.");
        }

        // Rule 3: Cannot cancel if already being served or completed in queue
        QueueEntry entry = queueEntryRepository.findByAppointment_AppointmentId(apt.getAppointmentId()).orElse(null);
        if (entry != null && ("Serving".equalsIgnoreCase(entry.getStatus())
                || "Completed".equalsIgnoreCase(entry.getStatus()))) {
            throw new IllegalArgumentException(
                    "Appointments already being served or completed cannot be cancelled."
            );
        }

        // Rule 4: Must cancel at least 20 minutes before the scheduled start time
        TimeSlot slot = apt.getSlot();
        if (slot != null && slot.getSlotDate() != null && slot.getStartTime() != null) {
            LocalDateTime scheduledAt = LocalDateTime.of(slot.getSlotDate(), slot.getStartTime());
            LocalDateTime cutoff = scheduledAt.minusMinutes(CANCEL_CUTOFF_MINUTES);
            if (!LocalDateTime.now().isBefore(cutoff)) {
                throw new IllegalArgumentException(
                        "Appointments cannot be cancelled within 20 minutes of the scheduled time."
                );
            }
        }

        // Cancel the appointment, free the time slot, and cancel the queue ticket
        apt.setStatus("Cancelled");
        apt = appointmentRepository.save(apt);
        releaseSlotAndCancelQueue(apt);

        // Notify the patient of cancellation
        ClinicService svc = apt.getResolvedService();
        String serviceName = svc != null ? svc.getServiceName() : "Appointment";
        String datePart = (slot != null && slot.getSlotDate() != null) ? " on " + slot.getSlotDate() : "";
        String timePart = (slot != null && slot.getStartTime() != null)
                ? " at " + slot.getStartTime().format(TIME_FMT)
                : "";
        notificationService.createNotification(
                apt.getPatient(),
                apt,
                "update",
                "Appointment cancelled",
                serviceName + datePart + timePart + " has been cancelled."
        );

        return toAppointmentDto(apt);
    }

    // ========================================================
    // PRIVATE HELPER METHODS
    // ========================================================

    private Doctor findDefaultDoctor() {
        List<Doctor> doctors = doctorRepository.findAll();
        if (doctors.isEmpty()) {
            throw new NotFoundException("No doctors configured.");
        }
        for (Doctor doc : doctors) {
            if (doc.isAvailable()) {
                return doc;
            }
        }
        return doctors.get(0);
    }

    private ClinicService findDefaultService() {
        List<ClinicService> services = serviceRepository.findAll();
        if (services.isEmpty()) {
            throw new NotFoundException("No services configured.");
        }
        for (ClinicService svc : services) {
            if (svc.isActive()) {
                return svc;
            }
        }
        return services.get(0);
    }

    private Staff findFirstStaff() {
        List<Staff> staffList = staffRepository.findAll();
        return staffList.isEmpty() ? null : staffList.get(0);
    }

    private Doctor resolveDoctorForBooking(TimeSlot slot, Integer doctorId, Object rawDoctorName) {
        if (doctorId != null) {
            Doctor doc = doctorRepository.findById(doctorId).orElse(null);
            if (doc == null) {
                throw new NotFoundException("Doctor not found: " + doctorId);
            }
            return doc;
        }

        if (rawDoctorName != null) {
            String docName = String.valueOf(rawDoctorName).trim();
            if (!docName.isEmpty()) {
                for (Doctor doc : doctorRepository.findAll()) {
                    if (doc.getDoctorName().equalsIgnoreCase(docName)) {
                        return doc;
                    }
                }
            }
        }

        return slot.getDoctor();
    }

    private void createPendingPayment(Appointment apt, ClinicService service) {
        Payment payment = new Payment();
        payment.setAppointment(apt);
        payment.setAmount(service.getFee());
        payment.setMethod("Unselected");
        payment.setStatus("Pending");
        paymentRepository.save(payment);
    }

    private String createQueueEntryForAppointment(
            Appointment apt,
            TimeSlot slot,
            Doctor selectedDoctor,
            Staff defaultStaff
    ) {
        // Use the latest Queue record, or create one if the table is empty
        LocalDate queueDate = slot.getSlotDate() != null ? slot.getSlotDate() : LocalDate.now();
        Queue queue = queueRepository.findTopByOrderByQueueIdDesc().orElse(null);
        if (queue == null) {
            queue = new Queue();
            queue.setStaff(defaultStaff);
            queue.setQueueDate(queueDate);
            queue.setNowServing(1);
            queue = queueRepository.save(queue);
        }

        // Compute the next queue number and how many people are ahead for this doctor
        Integer queueDoctorId = selectedDoctor != null ? selectedDoctor.getDoctorId() : null;
        int highestNumber = 0;
        int peopleAhead = 0;

        for (QueueEntry existing : queueEntryRepository.findAllByOrderByQueueEntryIdAsc()) {
            if (!Objects.equals(QueueSupport.doctorIdOf(existing), queueDoctorId)) {
                continue;
            }
            int num = QueueSupport.parseQueueNum(existing.getQueueNumber());
            if (num > highestNumber) {
                highestNumber = num;
            }
            if ("Serving".equalsIgnoreCase(existing.getStatus())
                    || "Waiting".equalsIgnoreCase(existing.getStatus())) {
                peopleAhead++;
            }
        }

        String queueCode = String.format("Q-%03d", highestNumber + 1);

        QueueEntry entry = new QueueEntry();
        entry.setQueue(queue);
        entry.setAppointment(apt);
        entry.setQueueNumber(queueCode);
        entry.setStatus("Waiting");
        entry.setEstimatedWait(peopleAhead * MINUTES_PER_PATIENT);
        entry.setCheckedInAt(LocalDateTime.now());
        queueEntryRepository.save(entry);

        return queueCode;
    }

    private String normalizeStatus(String status) {
        if ("Confirmed".equalsIgnoreCase(status)) return "Confirmed";
        if ("Completed".equalsIgnoreCase(status)) return "Completed";
        if ("Cancelled".equalsIgnoreCase(status)) return "Cancelled";
        throw new IllegalArgumentException("Invalid appointment status: " + status);
    }

    private void completeQueueAndRecordVisit(Appointment apt) {
        QueueEntry entry = queueEntryRepository.findByAppointment_AppointmentId(apt.getAppointmentId()).orElse(null);
        if (entry == null) {
            return;
        }

        if (!"Completed".equalsIgnoreCase(entry.getStatus())) {
            entry.setStatus("Completed");
            queueEntryRepository.save(entry);
        }

        if (!visitHistoryRepository.existsByQueueEntry_QueueEntryId(entry.getQueueEntryId())) {
            VisitHistory history = new VisitHistory();
            history.setPatient(apt.getPatient());
            history.setQueueEntry(entry);
            history.setVisitDate(LocalDate.now());
            String svcName = apt.getResolvedService() != null
                    ? apt.getResolvedService().getServiceName()
                    : "Clinic Visit";
            history.setOutcome("Completed - " + svcName);
            visitHistoryRepository.save(history);
        }
    }

    private void releaseSlotAndCancelQueue(Appointment apt) {
        // Free 1 spot in the time slot
        TimeSlot slot = apt.getSlot();
        if (slot != null && slot.getBookedCount() > 0) {
            slot.setBookedCount(slot.getBookedCount() - 1);
            slot.setStatus(slot.getBookedCount() >= slot.getCapacity() ? "Full" : "Available");
            timeSlotRepository.save(slot);
        }

        // Mark the linked queue ticket as Cancelled (unless already completed)
        QueueEntry entry = queueEntryRepository.findByAppointment_AppointmentId(apt.getAppointmentId()).orElse(null);
        if (entry != null && !"Completed".equalsIgnoreCase(entry.getStatus())) {
            entry.setStatus("Cancelled");
            queueEntryRepository.save(entry);
        }
    }

    // ========================================================
    // JSON BUILDERS (DTOs)
    // ========================================================

    public Map<String, Object> toSlotDto(TimeSlot slot) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", String.valueOf(slot.getTimeSlotId()));
        map.put("slotId", slot.getTimeSlotId());
        map.put("date", slot.getSlotDate() != null ? slot.getSlotDate().toString() : "");
        map.put("time", slot.getStartTime() != null ? slot.getStartTime().format(TIME_FMT) : "");
        map.put("capacity", slot.getCapacity());
        map.put("booked", slot.getBookedCount());
        map.put("status", slot.getStatus());
        return map;
    }

    public Map<String, Object> toAppointmentDto(Appointment apt) {
        TimeSlot slot = apt.getSlot();
        ClinicService svc = apt.getResolvedService();
        Doctor doc = apt.getResolvedDoctor();
        Payment payment = paymentRepository.findByAppointment_AppointmentId(apt.getAppointmentId()).orElse(null);
        QueueEntry entry = queueEntryRepository.findByAppointment_AppointmentId(apt.getAppointmentId()).orElse(null);

        String dateStr = (slot != null && slot.getSlotDate() != null) ? slot.getSlotDate().toString() : "";
        String timeStr = (slot != null && slot.getStartTime() != null) ? slot.getStartTime().format(TIME_FMT) : "";
        String scheduledAt = (slot != null && slot.getSlotDate() != null && slot.getStartTime() != null)
                ? LocalDateTime.of(slot.getSlotDate(), slot.getStartTime()).toString()
                : "";

        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", RequestSupport.formatAppointmentCode(apt.getAppointmentId()));
        map.put("appointmentId", apt.getAppointmentId());
        map.put("patientId", apt.getPatient().getPatientId());
        map.put("patientName", apt.getPatient().getUser().getName());
        map.put("serviceId", svc != null ? String.valueOf(svc.getClinicServiceId()) : "");
        map.put("serviceName", svc != null ? svc.getServiceName() : "");
        map.put("doctorName", doc != null ? doc.getDoctorName() : "");
        map.put("date", dateStr);
        map.put("time", timeStr);
        map.put("scheduledAt", scheduledAt);
        map.put("fee", (svc != null && svc.getFee() != null) ? svc.getFee().doubleValue() : 0);
        map.put("queueNumber", entry != null ? entry.getQueueNumber() : "—");
        map.put("status", apt.getStatus() != null ? apt.getStatus() : "Confirmed");
        map.put("paymentStatus", payment != null ? payment.getStatus() : "Pending");
        map.put("paymentMethod", payment != null ? payment.getMethod() : "Unselected");
        map.put("paymentReference", (payment != null && payment.getReferenceNumber() != null) ? payment.getReferenceNumber() : "");
        return map;
    }
}
