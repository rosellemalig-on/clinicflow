package com.temptech.clinicflow.service;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.temptech.clinicflow.entity.Appointment;
import com.temptech.clinicflow.entity.Patient;
import com.temptech.clinicflow.entity.QueueEntry;
import com.temptech.clinicflow.entity.Staff;
import com.temptech.clinicflow.entity.User;
import com.temptech.clinicflow.exception.NotFoundException;
import com.temptech.clinicflow.repository.AppointmentRepository;
import com.temptech.clinicflow.repository.PatientRepository;
import com.temptech.clinicflow.repository.QueueEntryRepository;
import com.temptech.clinicflow.repository.StaffRepository;
import com.temptech.clinicflow.repository.UserRepository;

// ============================================================
// OWNER   : Malig-on
// FEATURE : Auth & Patient Profile
// ============================================================

@Service
public class AuthService {

    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    private final UserRepository userRepository;
    private final PatientRepository patientRepository;
    private final StaffRepository staffRepository;
    private final AppointmentRepository appointmentRepository;
    private final QueueEntryRepository queueEntryRepository;
    private final PasswordEncoder passwordEncoder;
    private final String staffAccessCode;

    public AuthService(
            UserRepository userRepository,
            PatientRepository patientRepository,
            StaffRepository staffRepository,
            AppointmentRepository appointmentRepository,
            QueueEntryRepository queueEntryRepository,
            PasswordEncoder passwordEncoder,
            @Value("${clinicflow.staff.access-code:CLINICFLOW-STAFF-2026}") String staffAccessCode
    ) {
        this.userRepository = userRepository;
        this.patientRepository = patientRepository;
        this.staffRepository = staffRepository;
        this.appointmentRepository = appointmentRepository;
        this.queueEntryRepository = queueEntryRepository;
        this.passwordEncoder = passwordEncoder;
        this.staffAccessCode = staffAccessCode;
    }

    @Transactional
    public Map<String, Object> register(Map<String, String> req) {
        User user = createUser(req, "patient");

        Patient patient = new Patient();
        patient.setUser(user);
        patient.setBloodType("Unknown");
        patient = patientRepository.save(patient);

        return toAuthDto(user, patient, null);
    }

    @Transactional
    public Map<String, Object> registerStaff(Map<String, String> req) {
        String accessCode = RequestSupport.trimOrEmpty(req, "accessCode");
        if (accessCode.isEmpty() || !accessCode.equals(staffAccessCode)) {
            throw new IllegalArgumentException("Invalid clinic staff access code.");
        }
        Staff staff = createStaffInternal(req);
        return toAuthDto(staff.getUser(), null, staff);
    }

    public List<Map<String, Object>> getAllStaffAccounts() {
        return staffRepository.findAll().stream()
                .map(this::toStaffDto)
                .toList();
    }

    @Transactional
    public Map<String, Object> createStaffAccount(Map<String, String> req) {
        Staff staff = createStaffInternal(req);
        return toStaffDto(staff);
    }

    @Transactional
    public Map<String, Object> updateStaffStatus(Integer staffId, boolean active, Integer actingUserId) {
        Staff staff = staffRepository.findById(staffId)
                .orElseThrow(() -> new NotFoundException("Staff account not found: " + staffId));
        User user = staff.getUser();

        if (!active && actingUserId != null && actingUserId.equals(user.getUserId())) {
            throw new IllegalArgumentException("You cannot deactivate your own staff account.");
        }
        if (!active && user.isActive()) {
            long activeStaffCount = staffRepository.findAll().stream()
                    .filter(s -> s.getUser() != null && s.getUser().isActive())
                    .count();
            if (activeStaffCount <= 1) {
                throw new IllegalArgumentException("Cannot deactivate the last active staff account.");
            }
        }

        user.setActive(active);
        userRepository.save(user);
        return toStaffDto(staff);
    }

    private Staff createStaffInternal(Map<String, String> req) {
        User user = createUser(req, "staff");

        Staff staff = new Staff();
        staff.setUser(user);
        return staffRepository.save(staff);
    }

    private User createUser(Map<String, String> req, String role) {
        String name = RequestSupport.trimOrEmpty(req, "name");
        String email = RequestSupport.trimOrEmpty(req, "email").toLowerCase();
        String contactNumber = RequestSupport.trimOrEmpty(req, "contactNumber");
        String password = RequestSupport.rawOrEmpty(req, "password");

        if (name.isEmpty() || !isValidEmail(email) || password.length() < 8) {
            throw new IllegalArgumentException("Name, valid email, and a password of at least 8 characters are required.");
        }
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new IllegalArgumentException("An account with this email already exists.");
        }

        User user = new User();
        user.setName(name);
        user.setEmail(email);
        user.setContactNumber(contactNumber);
        user.setPassword(passwordEncoder.encode(password));
        user.setRole(role);
        user.setActive(true);
        return userRepository.save(user);
    }

    public Map<String, Object> login(Map<String, String> req) {
        String email = RequestSupport.trimOrEmpty(req, "email");
        String password = RequestSupport.rawOrEmpty(req, "password");
        String expectedRole = RequestSupport.trimOrEmpty(req, "role").toLowerCase();
        if (expectedRole.isEmpty()) {
            expectedRole = "patient";
        }

        User user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new IllegalArgumentException("Incorrect email or password."));

        if (!passwordEncoder.matches(password, user.getPassword())) {
            throw new IllegalArgumentException("Incorrect email or password.");
        }
        if (!user.isActive()) {
            throw new IllegalArgumentException("This account has been deactivated. Please contact clinic administration.");
        }
        if (!user.getRole().equalsIgnoreCase(expectedRole)) {
            throw new IllegalArgumentException("This account does not have " + expectedRole + " access.");
        }

        Patient patient = patientRepository.findByUser_UserId(user.getUserId()).orElse(null);
        Staff staff = staffRepository.findByUser_UserId(user.getUserId()).orElse(null);
        return toAuthDto(user, patient, staff);
    }

    public Map<String, Object> getPatientProfile(Integer patientId) {
        Patient patient = resolvePatient(patientId);
        return toPatientDto(patient);
    }

    @Transactional
    public Map<String, Object> updatePatientProfile(Integer patientId, Map<String, String> req) {
        Patient patient = resolvePatient(patientId);
        User user = patient.getUser();

        String fullName = RequestSupport.trimOrEmpty(req, "fullName");
        if (!fullName.isEmpty()) {
            user.setName(fullName);
        }

        String rawEmail = RequestSupport.trimOrEmpty(req, "email").toLowerCase();
        if (!rawEmail.isEmpty()) {
            if (!isValidEmail(rawEmail)) {
                throw new IllegalArgumentException("Please enter a valid email address.");
            }
            if (!rawEmail.equalsIgnoreCase(user.getEmail()) && userRepository.existsByEmailIgnoreCase(rawEmail)) {
                throw new IllegalArgumentException("That email address is already in use.");
            }
            user.setEmail(rawEmail);
        }

        if (req != null && req.containsKey("phone")) {
            user.setContactNumber(RequestSupport.trimOrEmpty(req, "phone"));
        }
        userRepository.save(user);

        if (req != null && req.containsKey("dateOfBirth")) {
            String dob = RequestSupport.trimOrEmpty(req, "dateOfBirth");
            patient.setDateOfBirth(dob.isEmpty() ? null : LocalDate.parse(dob));
        }
        if (req != null && req.containsKey("sex")) {
            patient.setGender(RequestSupport.trimOrEmpty(req, "sex"));
        }
        if (req != null && req.containsKey("bloodType")) {
            String bloodType = RequestSupport.trimOrEmpty(req, "bloodType");
            patient.setBloodType(bloodType.isEmpty() ? "Unknown" : bloodType);
        }
        if (req != null && req.containsKey("address")) {
            patient.setAddress(RequestSupport.trimOrEmpty(req, "address"));
        }
        if (req != null && req.containsKey("allergies")) {
            patient.setAllergies(RequestSupport.trimOrEmpty(req, "allergies"));
        }
        if (req != null && req.containsKey("emergencyContact")) {
            patient.setEmergencyContact(RequestSupport.trimOrEmpty(req, "emergencyContact"));
        }
        if (req != null && req.containsKey("medicalNotes")) {
            patient.setMedicalNotes(RequestSupport.trimOrEmpty(req, "medicalNotes"));
        }

        patient = patientRepository.save(patient);
        return toPatientDto(patient);
    }

    private boolean isValidEmail(String email) {
        return email != null && EMAIL_PATTERN.matcher(email).matches();
    }

    public List<Map<String, Object>> getAllPatientsForStaff() {
        List<QueueEntry> entries = queueEntryRepository.findAllByOrderByQueueEntryIdAsc();
        return patientRepository.findAll().stream().map(patient -> {
            Map<String, Object> dto = toPatientDto(patient);
            List<Appointment> apts = appointmentRepository.findByPatient_PatientIdOrderByAppointmentIdDesc(patient.getPatientId());
            String lastService = apts.isEmpty() || apts.get(0).getResolvedService() == null
                    ? "—"
                    : apts.get(0).getResolvedService().getServiceName();
            String queueStatus = entries.stream()
                    .filter(e -> e.getAppointment().getPatient().getPatientId().equals(patient.getPatientId()))
                    .reduce((first, second) -> second)
                    .map(QueueEntry::getStatus)
                    .orElse("Registered");
            dto.put("lastService", lastService);
            dto.put("queueStatus", queueStatus);
            return dto;
        }).toList();
    }

    public Patient resolvePatient(Integer patientId) {
        if (patientId != null) {
            return patientRepository.findById(patientId)
                    .orElseThrow(() -> new NotFoundException("Patient not found: " + patientId));
        }
        return patientRepository.findAll().stream().findFirst()
                .orElseThrow(() -> new NotFoundException("No patient record exists."));
    }

    private Map<String, Object> toAuthDto(User user, Patient patient, Staff staff) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", user.getUserId());
        map.put("userId", user.getUserId());
        map.put("patientId", patient != null ? patient.getPatientId() : null);
        map.put("staffId", staff != null ? staff.getStaffId() : null);
        map.put("name", user.getName());
        map.put("email", user.getEmail());
        map.put("contactNumber", user.getContactNumber() != null ? user.getContactNumber() : "");
        map.put("role", user.getRole());
        return map;
    }

    public Map<String, Object> toStaffDto(Staff staff) {
        User u = staff.getUser();
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", "STF-" + (100 + staff.getStaffId()));
        map.put("staffId", staff.getStaffId());
        map.put("userId", u.getUserId());
        map.put("name", u.getName() != null ? u.getName() : "");
        map.put("email", u.getEmail() != null ? u.getEmail() : "");
        map.put("contactNumber", u.getContactNumber() != null ? u.getContactNumber() : "");
        map.put("role", u.getRole());
        map.put("active", u.isActive());
        return map;
    }

    public Map<String, Object> toPatientDto(Patient patient) {
        User u = patient.getUser();
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", "PAT-" + (100 + patient.getPatientId()));
        map.put("patientId", patient.getPatientId());
        map.put("fullName", u.getName() != null ? u.getName() : "");
        map.put("email", u.getEmail() != null ? u.getEmail() : "");
        map.put("phone", u.getContactNumber() != null ? u.getContactNumber() : "");
        map.put("dateOfBirth", patient.getDateOfBirth() != null ? patient.getDateOfBirth().toString() : "");
        map.put("sex", patient.getGender() != null ? patient.getGender() : "");
        map.put("bloodType", patient.getBloodType() != null ? patient.getBloodType() : "Unknown");
        map.put("address", patient.getAddress() != null ? patient.getAddress() : "");
        map.put("allergies", patient.getAllergies() != null ? patient.getAllergies() : "");
        map.put("emergencyContact", patient.getEmergencyContact() != null ? patient.getEmergencyContact() : "");
        map.put("medicalNotes", patient.getMedicalNotes() != null ? patient.getMedicalNotes() : "");
        return map;
    }
}
