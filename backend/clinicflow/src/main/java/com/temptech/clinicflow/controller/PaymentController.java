package com.temptech.clinicflow.controller;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.PaymentService;

// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 3 - Payment & Billing (API Endpoints)
//
// Frontend connection: frontend/clinicflow/src/api/paymentApi.js
// Business logic     : PaymentService.java
// ============================================================

@RestController
@RequestMapping("/api/payments")
public class PaymentController {

    private final PaymentService paymentService;

    public PaymentController(PaymentService paymentService) {
        this.paymentService = paymentService;
    }

    // GET /api/payments
    // Returns all payment records (newest first)
    @GetMapping
    public List<Map<String, Object>> listAll() {
        return paymentService.getAllPayments();
    }

    // POST /api/payments/{appointmentId}/confirm
    // Used by patients (Wallet / GCash / Maya / Card / Cash) and staff (Verify & Mark Paid)
    @PostMapping("/{appointmentId}/confirm")
    public Map<String, Object> confirm(
            @PathVariable Integer appointmentId,
            @RequestBody(required = false) Map<String, String> body
    ) {
        String method = null;
        String referenceNumber = null;
        String walletPin = null;
        String confirmedBy = "patient";

        if (body != null) {
            method = body.containsKey("method") ? body.get("method") : body.get("paymentMethod");
            referenceNumber = body.get("referenceNumber");
            walletPin = body.get("walletPin");

            String actor = body.get("confirmedBy");
            if (actor != null && !actor.isBlank()) {
                confirmedBy = actor.trim();
            }
        }

        return paymentService.confirmPayment(appointmentId, method, referenceNumber, confirmedBy, walletPin);
    }
}
