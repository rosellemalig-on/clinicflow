package com.temptech.clinicflow.exception;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Map;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

// ============================================================
// GLOBAL ERROR HANDLER
//
// Catches exceptions thrown by any Controller or Service and turns
// them into clean JSON responses like:
//   { "status": 400, "error": "Bad Request", "message": "..." }
// so the React frontend can display readable error messages.
// ============================================================

@RestControllerAdvice
public class GlobalExceptionHandler {

    // 404 Not Found — e.g. missing appointment, patient, doctor, or slot ID
    @ExceptionHandler(NotFoundException.class)
    public ResponseEntity<Map<String, Object>> handleNotFound(NotFoundException ex) {
        return buildResponse(HttpStatus.NOT_FOUND, ex.getMessage());
    }

    // 409 Conflict — selected time slot is already at max capacity
    @ExceptionHandler(SlotFullException.class)
    public ResponseEntity<Map<String, Object>> handleSlotFull(SlotFullException ex) {
        return buildResponse(HttpStatus.CONFLICT, ex.getMessage());
    }

    // 409 Conflict — two users booked the same slot at the exact same millisecond
    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    public ResponseEntity<Map<String, Object>> handleOptimisticLock() {
        return buildResponse(
                HttpStatus.CONFLICT,
                "This time slot was just updated by another request. Please refresh and try again."
        );
    }

    // 409 Conflict — database unique/foreign-key constraint violation
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, Object>> handleDataIntegrityViolation() {
        return buildResponse(HttpStatus.CONFLICT, "This record conflicts with existing data.");
    }

    // 400 Bad Request — invalid date string (expected YYYY-MM-DD)
    @ExceptionHandler(DateTimeParseException.class)
    public ResponseEntity<Map<String, Object>> handleDateTimeParse() {
        return buildResponse(HttpStatus.BAD_REQUEST, "Invalid date format. Expected YYYY-MM-DD.");
    }

    // 400 Bad Request — wrong type in URL path/query (e.g. text instead of number)
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Map<String, Object>> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        return buildResponse(HttpStatus.BAD_REQUEST, "Invalid value for parameter '" + ex.getName() + "'.");
    }

    // 400 Bad Request — invalid JSON body sent to backend
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleUnreadableBody() {
        return buildResponse(HttpStatus.BAD_REQUEST, "Malformed request body.");
    }

    // 400 Bad Request — business validation rule failed (wrong PIN, insufficient balance, past date, etc.)
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, Object>> handleBadRequest(IllegalArgumentException ex) {
        return buildResponse(HttpStatus.BAD_REQUEST, ex.getMessage());
    }

    private ResponseEntity<Map<String, Object>> buildResponse(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of(
                "timestamp", Instant.now().toString(),
                "status", status.value(),
                "error", status.getReasonPhrase(),
                "message", message != null ? message : status.getReasonPhrase()
        ));
    }
}
