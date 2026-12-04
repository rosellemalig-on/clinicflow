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
import com.temptech.clinicflow.entity.Payment;
import com.temptech.clinicflow.exception.NotFoundException;
import com.temptech.clinicflow.repository.AppointmentRepository;
import com.temptech.clinicflow.repository.PaymentRepository;

// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 3 - Payment & Billing (with Simulated Wallet)
//
// Used by : PaymentController.java
// ============================================================

@Service
public class PaymentService {

    private static final String METHOD_WALLET = "Clinic Wallet";
    private static final String METHOD_CASH = "Cash at Clinic";

    private final PaymentRepository paymentRepository;
    private final AppointmentRepository appointmentRepository;
    private final NotificationService notificationService;
    private final WalletService walletService;

    public PaymentService(
            PaymentRepository paymentRepository,
            AppointmentRepository appointmentRepository,
            NotificationService notificationService,
            WalletService walletService
    ) {
        this.paymentRepository = paymentRepository;
        this.appointmentRepository = appointmentRepository;
        this.notificationService = notificationService;
        this.walletService = walletService;
    }

    public List<Map<String, Object>> getAllPayments() {
        List<Payment> payments = paymentRepository.findAllByOrderByPaymentIdDesc();
        List<Map<String, Object>> result = new ArrayList<>();
        for (Payment payment : payments) {
            result.add(toDto(payment));
        }
        return result;
    }

    @Transactional
    public Map<String, Object> confirmPayment(
            Integer appointmentId,
            String paymentMethod,
            String referenceNumber,
            String confirmedBy,
            String walletPin
    ) {
        // Step 1: Load the appointment and verify it is not cancelled
        Appointment appointment = appointmentRepository.findById(appointmentId).orElse(null);
        if (appointment == null) {
            throw new NotFoundException("Appointment not found: " + appointmentId);
        }
        if ("Cancelled".equalsIgnoreCase(appointment.getStatus())) {
            throw new IllegalArgumentException(
                    "Cannot submit or confirm payment for a cancelled appointment."
            );
        }

        // Step 2: Load existing payment record (or create one from the service fee)
        Payment payment = findOrCreatePayment(appointment);
        if ("Paid".equalsIgnoreCase(payment.getStatus())) {
            throw new IllegalArgumentException("This appointment has already been paid.");
        }

        boolean isStaff = "staff".equalsIgnoreCase(confirmedBy);
        String method = resolveMethod(paymentMethod, isStaff);
        String trimmedRef = referenceNumber != null ? referenceNumber.trim() : "";
        String appointmentCode = RequestSupport.formatAppointmentCode(appointmentId);

        // Case A: Clinic Staff verifies and marks payment as Paid
        if (isStaff) {
            return handleStaffConfirmation(appointment, payment, method, trimmedRef, appointmentCode);
        }

        // Prevent double-deducting if a Clinic Wallet payment was already submitted for verification
        boolean alreadyWalletVerifying = METHOD_WALLET.equalsIgnoreCase(payment.getMethod())
                && "For Verification".equalsIgnoreCase(payment.getStatus());
        if (alreadyWalletVerifying) {
            throw new IllegalArgumentException(
                    "Your Clinic Wallet payment (" + payment.getReferenceNumber()
                            + ") has already been deducted and is waiting for staff verification."
            );
        }

        // Case B: Patient pays using Simulated Clinic Wallet (checks PIN + compares balance)
        if (METHOD_WALLET.equalsIgnoreCase(method)) {
            return handleWalletPayment(appointment, payment, walletPin, appointmentCode);
        }

        // Case C: Patient chooses Cash at Clinic (paid at front desk)
        if (METHOD_CASH.equalsIgnoreCase(method)) {
            return handleCashSelection(appointment, payment, appointmentCode);
        }

        // Case D: Patient submits GCash / Maya / Card reference number for staff verification
        return handleExternalReference(appointment, payment, method, trimmedRef, appointmentCode);
    }

    // ========================================================
    // PAYMENT HANDLERS (ONE METHOD PER PAYMENT FLOW)
    // ========================================================

    private Map<String, Object> handleStaffConfirmation(
            Appointment appointment,
            Payment payment,
            String method,
            String trimmedRef,
            String appointmentCode
    ) {
        payment.setMethod(method);
        if (!trimmedRef.isEmpty()) {
            payment.setReferenceNumber(trimmedRef);
        } else if (payment.getReferenceNumber() == null || payment.getReferenceNumber().isBlank()) {
            String dateStamp = LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE);
            payment.setReferenceNumber(String.format("CASH-%s-%03d", dateStamp, appointment.getAppointmentId()));
        }
        payment.setStatus("Paid");
        payment.setPaidAt(LocalDateTime.now());
        payment = paymentRepository.save(payment);

        notificationService.createNotification(
                appointment.getPatient(),
                appointment,
                "update",
                "Payment verified & confirmed",
                "Clinic staff verified your " + method + " payment (Ref: " + payment.getReferenceNumber()
                        + ") for appointment " + appointmentCode + "."
        );
        return toDto(payment);
    }

    private Map<String, Object> handleWalletPayment(
            Appointment appointment,
            Payment payment,
            String walletPin,
            String appointmentCode
    ) {
        // Step 1: Verify PIN, compare balance vs fee, deduct balance, and create WalletTransaction
        String txnRef = walletService.payForAppointment(
                appointment.getPatient(),
                appointment,
                payment.getAmount(),
                walletPin
        );

        // Step 2: Hold payment as "For Verification" so staff can compare & confirm (doesn't go straight to Paid)
        payment.setMethod(METHOD_WALLET);
        payment.setReferenceNumber(txnRef);
        payment.setStatus("For Verification");
        payment.setPaidAt(null);
        payment = paymentRepository.save(payment);

        // Step 3: Notify the patient with the real generated Wallet transaction reference
        notificationService.createNotification(
                appointment.getPatient(),
                appointment,
                "update",
                "Wallet payment submitted for verification",
                String.format(
                        "₱%.2f deducted from your Clinic Wallet (Ref: %s) for appointment %s. Waiting for staff verification.",
                        payment.getAmount().doubleValue(),
                        txnRef,
                        appointmentCode
                )
        );
        return toDto(payment);
    }

    private Map<String, Object> handleCashSelection(
            Appointment appointment,
            Payment payment,
            String appointmentCode
    ) {
        payment.setMethod(METHOD_CASH);
        payment.setStatus("Pending");
        payment.setReferenceNumber(null);
        payment.setPaidAt(null);
        payment = paymentRepository.save(payment);

        notificationService.createNotification(
                appointment.getPatient(),
                appointment,
                "update",
                "Cash payment selected",
                "Please settle your Cash at Clinic payment at the front desk for appointment "
                        + appointmentCode + "."
        );
        return toDto(payment);
    }

    private Map<String, Object> handleExternalReference(
            Appointment appointment,
            Payment payment,
            String method,
            String trimmedRef,
            String appointmentCode
    ) {
        if (trimmedRef.length() < 4) {
            throw new IllegalArgumentException(
                    "Please enter a valid payment reference number (at least 4 characters)."
            );
        }

        payment.setMethod(method);
        payment.setReferenceNumber(trimmedRef);
        payment.setStatus("For Verification");
        payment.setPaidAt(null);
        payment = paymentRepository.save(payment);

        notificationService.createNotification(
                appointment.getPatient(),
                appointment,
                "update",
                "Reference submitted for verification",
                "Your " + method + " reference (" + trimmedRef + ") for appointment "
                        + appointmentCode + " is waiting for staff verification."
        );
        return toDto(payment);
    }

    // ========================================================
    // HELPER METHODS & JSON BUILDER (DTO)
    // ========================================================

    private Payment findOrCreatePayment(Appointment appointment) {
        Payment existing = paymentRepository
                .findByAppointment_AppointmentId(appointment.getAppointmentId())
                .orElse(null);
        if (existing != null) {
            return existing;
        }

        Payment fresh = new Payment();
        fresh.setAppointment(appointment);
        BigDecimal fee = BigDecimal.ZERO;
        if (appointment.getResolvedService() != null && appointment.getResolvedService().getFee() != null) {
            fee = appointment.getResolvedService().getFee();
        }
        fresh.setAmount(fee);
        return fresh;
    }

    private String resolveMethod(String paymentMethod, boolean isStaff) {
        if (paymentMethod != null && !paymentMethod.isBlank()) {
            return paymentMethod.trim();
        }
        return isStaff ? METHOD_CASH : METHOD_WALLET;
    }

    public Map<String, Object> toDto(Payment p) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("paymentId", p.getPaymentId());
        map.put("appointmentId", p.getAppointment().getAppointmentId());
        map.put("amount", p.getAmount());
        map.put("method", p.getMethod() != null ? p.getMethod() : "Unselected");
        map.put("referenceNumber", p.getReferenceNumber() != null ? p.getReferenceNumber() : "");
        map.put("status", p.getStatus() != null ? p.getStatus() : "Pending");
        map.put("paidAt", p.getPaidAt() != null ? p.getPaidAt().toString() : null);
        return map;
    }
}
