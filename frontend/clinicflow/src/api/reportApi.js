// ============================================================
// OWNER   : Padilla
// FEATURE : Feature 9 - Reports & Analytics (API Calls)
//
// Backend connection:
//   - GET /api/reports/summary?staffId=... -> ReportController.summary
// ============================================================

import api from "./api";

export function getReportSummary(staffId) {
  if (staffId) {
    return api.get(`/reports/summary?staffId=${encodeURIComponent(staffId)}`);
  }
  return api.get("/reports/summary");
}
