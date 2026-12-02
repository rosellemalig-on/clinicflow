package com.temptech.clinicflow.repository;

import java.time.LocalDate;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.temptech.clinicflow.entity.Report;

public interface ReportRepository extends JpaRepository<Report, Integer> {
    Optional<Report> findFirstByReportDateOrderByReportIdDesc(LocalDate reportDate);
}