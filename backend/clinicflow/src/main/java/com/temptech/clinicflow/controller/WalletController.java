package com.temptech.clinicflow.controller;

import java.math.BigDecimal;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.temptech.clinicflow.service.RequestSupport;
import com.temptech.clinicflow.service.WalletService;

// ============================================================
// OWNER   : Malig-on
// FEATURE : Feature 3 - Simulated Clinic Wallet (API Endpoints)
//
// Frontend connection: frontend/clinicflow/src/api/walletApi.js
// Business logic     : WalletService.java
// ============================================================

@RestController
@RequestMapping("/api/wallet")
public class WalletController {

    private final WalletService walletService;

    public WalletController(WalletService walletService) {
        this.walletService = walletService;
    }

    // GET /api/wallet?patientId=1
    // Returns the patient's current wallet balance and transaction history
    @GetMapping
    public Map<String, Object> getWallet(@RequestParam(required = false) Integer patientId) {
        return walletService.getWalletSummary(patientId);
    }

    // POST /api/wallet/topup
    // Adds simulated funds to the patient's wallet
    @PostMapping("/topup")
    public Map<String, Object> topUp(@RequestBody Map<String, Object> body) {
        Integer patientId = RequestSupport.parseIntOrNull(body.get("patientId"));
        BigDecimal amount = parseAmount(body.get("amount"));
        return walletService.topUp(patientId, amount);
    }

    // PATCH /api/wallet/pin
    // Updates the patient's 4-digit Wallet security PIN
    @PatchMapping("/pin")
    public Map<String, Object> changePin(@RequestBody Map<String, Object> body) {
        Integer patientId = RequestSupport.parseIntOrNull(body.get("patientId"));
        String currentPin = RequestSupport.trimOrEmpty(body, "currentPin");
        String newPin = RequestSupport.trimOrEmpty(body, "newPin");
        return walletService.changePin(patientId, currentPin, newPin);
    }

    private BigDecimal parseAmount(Object rawAmount) {
        if (rawAmount == null) {
            throw new IllegalArgumentException("Top-up amount is required.");
        }
        try {
            return new BigDecimal(String.valueOf(rawAmount).trim());
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Invalid top-up amount.");
        }
    }
}
