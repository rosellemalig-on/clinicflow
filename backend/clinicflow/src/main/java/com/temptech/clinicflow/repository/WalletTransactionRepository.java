package com.temptech.clinicflow.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.temptech.clinicflow.entity.WalletTransaction;

public interface WalletTransactionRepository extends JpaRepository<WalletTransaction, Integer> {

    List<WalletTransaction> findByPatient_PatientIdOrderByTransactionIdDesc(Integer patientId);
}
