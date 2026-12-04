package com.temptech.clinicflow.service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.temptech.clinicflow.entity.Appointment;
import com.temptech.clinicflow.entity.Patient;
import com.temptech.clinicflow.entity.WalletTransaction;
import com.temptech.clinicflow.repository.PatientRepository;
import com.temptech.clinicflow.repository.WalletTransactionRepository;

// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 3 - Simulated Clinic Wallet (Business Logic)
//
// Purpose :
//   1. Gives each patient a simulated wallet balance (default ₱1,000)
//   2. Compares wallet balance vs appointment fee before paying
//   3. Requires a 4-digit PIN security check (default "1234")
//   4. Saves a WalletTransaction log (Before -> After balance)
//      so payments never go straight through without verification
//
// Used by : WalletController.java, PaymentService.java
// ============================================================

@Service
public class WalletService {

    private static final BigDecimal DEFAULT_STARTING_BALANCE = BigDecimal.valueOf(1000.00);
    private static final BigDecimal MAX_TOPUP_AMOUNT = BigDecimal.valueOf(50000.00);
    private static final String DEFAULT_PIN = "1234";
    private static final DateTimeFormatter DISPLAY_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd hh:mm a");

    private final PatientRepository patientRepository;
    private final WalletTransactionRepository walletTransactionRepository;
    private final AuthService authService;

    public WalletService(
            PatientRepository patientRepository,
            WalletTransactionRepository walletTransactionRepository,
            AuthService authService
    ) {
        this.patientRepository = patientRepository;
        this.walletTransactionRepository = walletTransactionRepository;
        this.authService = authService;
    }

    // ========================================================
    // 1. GET WALLET BALANCE & TRANSACTION HISTORY
    // ========================================================

    @Transactional
    public Map<String, Object> getWalletSummary(Integer patientId) {
        Patient patient = authService.resolvePatient(patientId);
        ensureWalletInitialized(patient);

        List<WalletTransaction> history = walletTransactionRepository
                .findByPatient_PatientIdOrderByTransactionIdDesc(patient.getPatientId());

        List<Map<String, Object>> transactionDtos = new ArrayList<>();
        for (WalletTransaction txn : history) {
            transactionDtos.add(toTransactionDto(txn));
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("patientId", patient.getPatientId());
        result.put("balance", patient.getWalletBalance().doubleValue());
        result.put("usingDefaultPin", DEFAULT_PIN.equals(patient.getWalletPin()));
        result.put("transactions", transactionDtos);
        return result;
    }

    // ========================================================
    // 2. SIMULATED TOP-UP (CASH IN)
    // ========================================================

    @Transactional
    public Map<String, Object> topUp(Integer patientId, BigDecimal amount) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Please enter a valid top-up amount greater than 0.");
        }
        if (amount.compareTo(MAX_TOPUP_AMOUNT) > 0) {
            throw new IllegalArgumentException("Maximum single top-up amount is ₱50,000.");
        }

        Patient patient = authService.resolvePatient(patientId);
        ensureWalletInitialized(patient);

        // Step 1: Record balance before and compute balance after
        BigDecimal balanceBefore = patient.getWalletBalance();
        BigDecimal balanceAfter = balanceBefore.add(amount);

        // Step 2: Save the new wallet balance
        patient.setWalletBalance(balanceAfter);
        patientRepository.save(patient);

        // Step 3: Record the Top-Up transaction in the ledger
        String refCode = buildReference("TOPUP", patient.getPatientId());
        saveTransaction(
                patient,
                null,
                refCode,
                "TOP_UP",
                amount,
                balanceBefore,
                balanceAfter,
                "Simulated wallet cash-in"
        );

        return getWalletSummary(patient.getPatientId());
    }

    // ========================================================
    // 3. CHANGE 4-DIGIT SECURITY PIN
    // ========================================================

    @Transactional
    public Map<String, Object> changePin(Integer patientId, String currentPin, String newPin) {
        Patient patient = authService.resolvePatient(patientId);
        ensureWalletInitialized(patient);

        String trimmedCurrent = currentPin != null ? currentPin.trim() : "";
        String trimmedNew = newPin != null ? newPin.trim() : "";

        if (!patient.getWalletPin().equals(trimmedCurrent)) {
            throw new IllegalArgumentException("Current Wallet PIN is incorrect.");
        }
        if (!trimmedNew.matches("\\d{4}")) {
            throw new IllegalArgumentException("New Wallet PIN must be exactly 4 digits (e.g., 2580).");
        }

        patient.setWalletPin(trimmedNew);
        patientRepository.save(patient);
        return getWalletSummary(patient.getPatientId());
    }

    // ========================================================
    // 4. PAY APPOINTMENT USING WALLET (CALLED BY PaymentService)
    // ========================================================

    @Transactional
    public String payForAppointment(
            Patient patient,
            Appointment appointment,
            BigDecimal fee,
            String enteredPin
    ) {
        ensureWalletInitialized(patient);

        // Step 1 (Security check): Verify the 4-digit Wallet PIN
        String pin = enteredPin != null ? enteredPin.trim() : "";
        if (pin.isEmpty()) {
            throw new IllegalArgumentException("Please enter your 4-digit Wallet PIN to authorize payment.");
        }
        if (!patient.getWalletPin().equals(pin)) {
            throw new IllegalArgumentException("Incorrect Wallet PIN. Payment was blocked for security.");
        }

        // Step 2 (Balance comparison): Compare wallet balance against appointment fee
        BigDecimal balanceBefore = patient.getWalletBalance();
        BigDecimal amountDue = fee != null ? fee : BigDecimal.ZERO;
        if (balanceBefore.compareTo(amountDue) < 0) {
            throw new IllegalArgumentException(
                    String.format(
                            "Insufficient wallet balance. Available: ₱%.2f, Required: ₱%.2f. Please top up your wallet first.",
                            balanceBefore.doubleValue(),
                            amountDue.doubleValue()
                    )
            );
        }

        // Step 3: Deduct the fee from the patient's wallet
        BigDecimal balanceAfter = balanceBefore.subtract(amountDue);
        patient.setWalletBalance(balanceAfter);
        patientRepository.save(patient);

        // Step 4: Save a verifiable transaction record and return the reference code
        String refCode = buildReference("WAL", appointment.getAppointmentId());
        String serviceName = appointment.getResolvedService() != null
                ? appointment.getResolvedService().getServiceName()
                : "Clinic Appointment";
        String aptCode = RequestSupport.formatAppointmentCode(appointment.getAppointmentId());

        saveTransaction(
                patient,
                appointment,
                refCode,
                "PAYMENT",
                amountDue,
                balanceBefore,
                balanceAfter,
                "Payment for " + serviceName + " (" + aptCode + ")"
        );

        return refCode;
    }

    // ========================================================
    // PRIVATE HELPERS
    // ========================================================

    // Ensures older rows created before the wallet column existed get default balance & PIN
    private void ensureWalletInitialized(Patient patient) {
        boolean changed = false;
        if (patient.getWalletBalance() == null) {
            patient.setWalletBalance(DEFAULT_STARTING_BALANCE);
            changed = true;
        }
        if (patient.getWalletPin() == null || patient.getWalletPin().isBlank()) {
            patient.setWalletPin(DEFAULT_PIN);
            changed = true;
        }
        if (changed) {
            patientRepository.save(patient);
        }
    }

    private void saveTransaction(
            Patient patient,
            Appointment appointment,
            String refCode,
            String type,
            BigDecimal amount,
            BigDecimal balanceBefore,
            BigDecimal balanceAfter,
            String description
    ) {
        WalletTransaction txn = new WalletTransaction();
        txn.setPatient(patient);
        txn.setAppointment(appointment);
        txn.setReferenceCode(refCode);
        txn.setType(type);
        txn.setAmount(amount);
        txn.setBalanceBefore(balanceBefore);
        txn.setBalanceAfter(balanceAfter);
        txn.setDescription(description);
        txn.setCreatedAt(LocalDateTime.now());
        walletTransactionRepository.save(txn);
    }

    private String buildReference(String prefix, Integer id) {
        String dateStamp = LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE);
        long suffix = System.currentTimeMillis() % 10000;
        return String.format("%s-%s-%d-%04d", prefix, dateStamp, id, suffix);
    }

    private Map<String, Object> toTransactionDto(WalletTransaction txn) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("transactionId", txn.getTransactionId());
        map.put("referenceCode", txn.getReferenceCode());
        map.put("type", txn.getType());
        map.put("amount", txn.getAmount() != null ? txn.getAmount().doubleValue() : 0);
        map.put("balanceBefore", txn.getBalanceBefore() != null ? txn.getBalanceBefore().doubleValue() : 0);
        map.put("balanceAfter", txn.getBalanceAfter() != null ? txn.getBalanceAfter().doubleValue() : 0);
        map.put("description", txn.getDescription() != null ? txn.getDescription() : "");
        map.put("createdAt", txn.getCreatedAt() != null ? txn.getCreatedAt().format(DISPLAY_TIME) : "");
        return map;
    }
}
