package com.temptech.clinicflow.repository;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.temptech.clinicflow.entity.Appointment;

public interface AppointmentRepository extends JpaRepository<Appointment, Integer> {
    List<Appointment> findAllByOrderByAppointmentIdDesc();
    List<Appointment> findByPatient_PatientIdOrderByAppointmentIdDesc(Integer patientId);

    @Query("select count(a) > 0 from Appointment a "
            + "where a.patient.patientId = :patientId "
            + "and a.slot.slotDate = :slotDate "
            + "and a.slot.startTime = :startTime "
            + "and lower(coalesce(a.status, '')) <> 'cancelled'")
    boolean existsActiveForPatientAtTime(
            @Param("patientId") Integer patientId,
            @Param("slotDate") LocalDate slotDate,
            @Param("startTime") LocalTime startTime
    );
}