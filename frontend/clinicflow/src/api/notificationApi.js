// ============================================================
// OWNER   : Lepon
// FEATURE : Feature 4 - Notifications (API Calls)
//
// Backend connection:
//   - GET   /api/notifications?patientId=...        -> NotificationController.list
//   - PATCH /api/notifications/{id}/read            -> NotificationController.markRead
//   - PATCH /api/notifications/read-all?patientId=. -> NotificationController.markAllRead
// ============================================================

import api from "./api";

// Fetch notifications for a patient
export function getNotifications(patientId) {
  if (patientId != null) {
    return api.get(`/notifications?patientId=${encodeURIComponent(patientId)}`);
  }
  return api.get("/notifications");
}

// Mark one notification as read
export function markNotificationRead(notificationId) {
  return api.patch(`/notifications/${notificationId}/read`);
}

// Mark all notifications as read
export function markAllNotificationsRead(patientId) {
  if (patientId != null) {
    return api.patch(`/notifications/read-all?patientId=${encodeURIComponent(patientId)}`);
  }
  return api.patch("/notifications/read-all");
}
