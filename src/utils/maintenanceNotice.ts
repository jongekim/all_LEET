// Keep the notice visible through the announced date in Korea.
const maintenanceNoticeEndsAt = Date.parse('2026-12-10T00:00:00+09:00');

export function isMaintenanceNoticeActive(now = Date.now()) {
  return now < maintenanceNoticeEndsAt;
}

export function timeUntilMaintenanceNoticeEnds(now = Date.now()) {
  return Math.max(0, maintenanceNoticeEndsAt - now);
}
