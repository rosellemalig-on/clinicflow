// ============================================================
// OWNER   : Padilla
// FEATURE : Reports
// ============================================================

import api from "./api";

export const getReportSummary = (staffId) =>
  api.get(staffId ? `/reports/summary?staffId=${encodeURIComponent(staffId)}` : "/reports/summary");