package com.temptech.clinicflow.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.temptech.clinicflow.entity.VisitHistory;

public interface VisitHistoryRepository extends JpaRepository<VisitHistory, Integer> {
    List<VisitHistory> findByPatient_PatientIdOrderByVisitHistoryIdDesc(Integer patientId);
    List<VisitHistory> findAllByOrderByVisitHistoryIdDesc();
    boolean existsByQueueEntry_QueueEntryId(Integer queueEntryId);
}
