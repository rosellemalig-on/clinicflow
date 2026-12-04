package com.temptech.clinicflow.service;

import java.time.LocalDate;
import java.util.ArrayList;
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
// FEATURE : Auth, Staff Accounts & Feature 1 (Patient Profile)
//
// Used by : AuthController, PatientController,
//           StaffPatientController, StaffAccountController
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

    // ========================================================
    // AUTHENTICATION (REGISTER & LOGIN)
    // ========================================================

    @Transactional
    public Map<String, Object> register(Map<String, String> req) {
        // Step 1: Create the base user account with role "patient"
        User user = createUser(req, "patient");

        // Step 2: Create the matching patient medical profile
        Patient patient = new Patient();
        patient.setUser(user);
        patient.setBloodType("Unknown");
        patient = patientRepository.save(patient);

        return toAuthDto(user, patient, null);
    }

    @Transactional
    public Map<String, Object> registerStaff(Map<String, String> req) {
        // Step 1: Verify the secret clinic staff access code
        String accessCode = RequestSupport.trimOrEmpty(req, "accessCode");
        if (accessCode.isEmpty() || !accessCode.equals(staffAccessCode)) {
            throw new IllegalArgumentException("Invalid clinic staff access code.");
        }

        // Step 2: Create the staff user and staff record
        Staff staff = createStaffInternal(req);
        return toAuthDto(staff.getUser(), null, staff);
    }

    public Map<String, Object> login(Map<String, String> req) {
        String email = RequestSupport.trimOrEmpty(req, "email");
        String password = RequestSupport.rawOrEmpty(req, "password");
        String expectedRole = RequestSupport.trimOrEmpty(req, "role").toLowerCase();
        if (expectedRole.isEmpty()) {
            expectedRole = "patient";
        }

        // Step 1: Find user by email
        User user = userRepository.findByEmailIgnoreCase(email).orElse(null);
        if (user == null) {
            throw new IllegalArgumentException("Incorrect email or password.");
        }

        // Step 2: Check password, account active status, and role
        if (!passwordEncoder.matches(password, user.getPassword())) {
            throw new IllegalArgumentException("Incorrect email or password.");
        }
        if (!user.isActive()) {
            throw new IllegalArgumentException(
                    "This account has been deactivated. Please contact clinic administration."
            );
        }
        if (!user.getRole().equalsIgnoreCase(expectedRole)) {
            throw new IllegalArgumentException("This account does not have " + expectedRole + " access.");
        }

        // Step 3: Load linked patient or staff record and return session data
        Patient patient = patientRepository.findByUser_UserId(user.getUserId()).orElse(null);
        Staff staff = staffRepository.findByUser_UserId(user.getUserId()).orElse(null);
        return toAuthDto(user, patient, staff);
    }

    @Transactional
    public Map<String, Object> changePassword(Map<String, Object> req) {
        Integer userId = RequestSupport.parseIntOrNull(req != null ? req.get("userId") : null);
        String email = RequestSupport.trimOrEmpty(req, "email");
        String currentPassword = RequestSupport.rawOrEmpty(req, "currentPassword");
        String newPassword = RequestSupport.rawOrEmpty(req, "newPassword");

        User user = null;
        if (userId != null) {
            user = userRepository.findById(userId).orElse(null);
        } else if (!email.isEmpty()) {
            user = userRepository.findByEmailIgnoreCase(email).orElse(null);
        }

        if (user == null) {
            throw new NotFoundException("Account not found.");
        }
        if (!user.isActive()) {
            throw new IllegalArgumentException(
                    "This account has been deactivated. Please contact clinic administration."
            );
        }
        if (currentPassword.isEmpty() || !passwordEncoder.matches(currentPassword, user.getPassword())) {
            throw new IllegalArgumentException("Current password is incorrect.");
        }
        if (newPassword.length() < 8) {
            throw new IllegalArgumentException("New password must be at least 8 characters long.");
        }
        if (passwordEncoder.matches(newPassword, user.getPassword())) {
            throw new IllegalArgumentException("New password must be different from your current password.");
        }

        user.setPassword(passwordEncoder.encode(newPassword));
        userRepository.save(user);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("ok", true);
        res.put("message", "Password updated successfully.");
        return res;
    }

    // ========================================================
    // STAFF ACCOUNT MANAGEMENT
    // ========================================================

    public List<Map<String, Object>> getAllStaffAccounts() {
        List<Staff> staffList = staffRepository.findAll();
        List<Map<String, Object>> result = new ArrayList<>();
        for (Staff staff : staffList) {
            result.add(toStaffDto(staff));
        }
        return result;
    }

    @Transactional
    public Map<String, Object> createStaffAccount(Map<String, String> req) {
        Staff staff = createStaffInternal(req);
        return toStaffDto(staff);
    }

    @Transactional
    public Map<String, Object> updateStaffStatus(Integer staffId, boolean active, Integer actingUserId) {
        Staff staff = staffRepository.findById(staffId).orElse(null);
        if (staff == null) {
            throw new NotFoundException("Staff account not found: " + staffId);
        }
        User user = staff.getUser();

        // Prevent staff from locking themselves out
        if (!active && actingUserId != null && actingUserId.equals(user.getUserId())) {
            throw new IllegalArgumentException("You cannot deactivate your own staff account.");
        }

        // Prevent deactivating the very last active staff account
        if (!active && user.isActive()) {
            int activeStaffCount = countActiveStaffAccounts();
            if (activeStaffCount <= 1) {
                throw new IllegalArgumentException("Cannot deactivate the last active staff account.");
            }
        }

        user.setActive(active);
        userRepository.save(user);
        return toStaffDto(staff);
    }

    private int countActiveStaffAccounts() {
        int count = 0;
        for (Staff staff : staffRepository.findAll()) {
            if (staff.getUser() != null && staff.getUser().isActive()) {
                count++;
            }
        }
        return count;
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
            throw new IllegalArgumentException(
                    "Name, valid email, and a password of at least 8 characters are required."
            );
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

    // ========================================================
    // FEATURE 1: PATIENT PROFILE & STAFF PATIENT LIST
    // ========================================================

    public Map<String, Object> getPatientProfile(Integer patientId) {
        Patient patient = resolvePatient(patientId);
        return toPatientDto(patient);
    }

    @Transactional
    public Map<String, Object> updatePatientProfile(Integer patientId, Map<String, String> req) {
        // Step 1: Load the patient and linked user account
        Patient patient = resolvePatient(patientId);
        User user = patient.getUser();

        // Step 2: Update User fields (name, email, phone)
        String fullName = RequestSupport.trimOrEmpty(req, "fullName");
        if (!fullName.isEmpty()) {
            user.setName(fullName);
        }

        String rawEmail = RequestSupport.trimOrEmpty(req, "email").toLowerCase();
        if (!rawEmail.isEmpty()) {
            if (!isValidEmail(rawEmail)) {
                throw new IllegalArgumentException("Please enter a valid email address.");
            }
            boolean emailChanged = !rawEmail.equalsIgnoreCase(user.getEmail());
            if (emailChanged && userRepository.existsByEmailIgnoreCase(rawEmail)) {
                throw new IllegalArgumentException("That email address is already in use.");
            }
            user.setEmail(rawEmail);
        }

        if (req != null && req.containsKey("phone")) {
            user.setContactNumber(RequestSupport.trimOrEmpty(req, "phone"));
        }
        userRepository.save(user);

        // Step 3: Update Patient medical profile fields
        if (req != null && req.containsKey("dateOfBirth")) {
            String dob = RequestSupport.trimOrEmpty(req, "dateOfBirth");
            if (dob.isEmpty()) {
                patient.setDateOfBirth(null);
            } else {
                patient.setDateOfBirth(LocalDate.parse(dob));
            }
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

        // Step 4: Save and return the updated profile JSON
        patient = patientRepository.save(patient);
        return toPatientDto(patient);
    }

    public List<Map<String, Object>> getAllPatientsForStaff() {
        List<QueueEntry> allEntries = queueEntryRepository.findAllByOrderByQueueEntryIdAsc();
        List<Patient> patients = patientRepository.findAll();
        List<Map<String, Object>> result = new ArrayList<>();

        for (Patient patient : patients) {
            Map<String, Object> dto = toPatientDto(patient);

            // Find the patient's most recent booked service
            List<Appointment> apts = appointmentRepository
                    .findByPatient_PatientIdOrderByAppointmentIdDesc(patient.getPatientId());
            String lastService = "—";
            if (!apts.isEmpty() && apts.get(0).getResolvedService() != null) {
                lastService = apts.get(0).getResolvedService().getServiceName();
            }

            // Find the patient's latest queue status (default "Registered" if none yet)
            String queueStatus = "Registered";
            for (QueueEntry entry : allEntries) {
                Integer entryPatientId = entry.getAppointment().getPatient().getPatientId();
                if (patient.getPatientId().equals(entryPatientId)) {
                    queueStatus = entry.getStatus();
                }
            }

            dto.put("lastService", lastService);
            dto.put("queueStatus", queueStatus);
            result.add(dto);
        }

        return result;
    }

    public Patient resolvePatient(Integer patientId) {
        if (patientId != null) {
            Patient found = patientRepository.findById(patientId).orElse(null);
            if (found == null) {
                throw new NotFoundException("Patient not found: " + patientId);
            }
            return found;
        }

        List<Patient> allPatients = patientRepository.findAll();
        if (allPatients.isEmpty()) {
            throw new NotFoundException("No patient record exists.");
        }
        return allPatients.get(0);
    }

    // ========================================================
    // HELPER METHODS & JSON BUILDERS (DTOs)
    // ========================================================

    private boolean isValidEmail(String email) {
        return email != null && EMAIL_PATTERN.matcher(email).matches();
    }

    private String emptyIfNull(String value) {
        return value != null ? value : "";
    }

    private Map<String, Object> toAuthDto(User user, Patient patient, Staff staff) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", user.getUserId());
        map.put("userId", user.getUserId());
        map.put("patientId", patient != null ? patient.getPatientId() : null);
        map.put("staffId", staff != null ? staff.getStaffId() : null);
        map.put("name", user.getName());
        map.put("email", user.getEmail());
        map.put("contactNumber", emptyIfNull(user.getContactNumber()));
        map.put("role", user.getRole());
        return map;
    }

    public Map<String, Object> toStaffDto(Staff staff) {
        User u = staff.getUser();
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", "STF-" + (100 + staff.getStaffId()));
        map.put("staffId", staff.getStaffId());
        map.put("userId", u.getUserId());
        map.put("name", emptyIfNull(u.getName()));
        map.put("email", emptyIfNull(u.getEmail()));
        map.put("contactNumber", emptyIfNull(u.getContactNumber()));
        map.put("role", u.getRole());
        map.put("active", u.isActive());
        return map;
    }

    public Map<String, Object> toPatientDto(Patient patient) {
        User u = patient.getUser();
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", "PAT-" + (100 + patient.getPatientId()));
        map.put("patientId", patient.getPatientId());
        map.put("fullName", emptyIfNull(u.getName()));
        map.put("email", emptyIfNull(u.getEmail()));
        map.put("phone", emptyIfNull(u.getContactNumber()));
        map.put("dateOfBirth", patient.getDateOfBirth() != null ? patient.getDateOfBirth().toString() : "");
        map.put("sex", emptyIfNull(patient.getGender()));
        map.put("bloodType", patient.getBloodType() != null ? patient.getBloodType() : "Unknown");
        map.put("address", emptyIfNull(patient.getAddress()));
        map.put("allergies", emptyIfNull(patient.getAllergies()));
        map.put("emergencyContact", emptyIfNull(patient.getEmergencyContact()));
        map.put("medicalNotes", emptyIfNull(patient.getMedicalNotes()));
        return map;
    }
}
