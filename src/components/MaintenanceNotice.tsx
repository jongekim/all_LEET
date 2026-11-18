import { useSyncExternalStore } from 'react';
import { CalendarDays } from 'lucide-react';
import { isMaintenanceNoticeActive, timeUntilMaintenanceNoticeEnds } from '../utils/maintenanceNotice';
import '../styles/maintenance.css';

function subscribeToMaintenanceDeadline(onChange: () => void) {
  let timer: number | undefined;
  const refresh = () => {
    window.clearTimeout(timer);
    onChange();
    const remaining = timeUntilMaintenanceNoticeEnds();
    if (remaining > 0) timer = window.setTimeout(refresh, Math.min(remaining, 2_147_483_647));
  };
  refresh();
  document.addEventListener('visibilitychange', refresh);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', refresh);
  };
}

export function MaintenanceNotice() {
  const active = useSyncExternalStore(subscribeToMaintenanceDeadline, isMaintenanceNoticeActive, isMaintenanceNoticeActive);
  if (!active) return null;

  return (
    <section className="maintenance-notice" aria-labelledby="maintenance-title" data-maintenance-notice>
      <div className="maintenance-copy">
        <h2 id="maintenance-title">서비스 점검 중입니다</h2>
        <p>더 나은 서비스를 위해 잠시 쉬어갑니다.<br />점검을 마치고 다시 찾아뵙겠습니다.</p>
        <div className="maintenance-date">
          <CalendarDays size={17} strokeWidth={2.15} aria-hidden="true" />
          <span><time dateTime="2026-12-09">2026년 12월 9일</time> 재개 예정</span>
        </div>
      </div>
      <div className="maintenance-scene" aria-hidden="true">
        <span className="maintenance-halo" />
        <span className="maintenance-spark maintenance-spark--left" />
        <span className="maintenance-spark maintenance-spark--right" />
        <span className="maintenance-hammer"><i /><b /></span>
        <span className="maintenance-barrier"><i /><b /><em /></span>
        <span className="maintenance-cone"><i /></span>
      </div>
      <div className="maintenance-tape" aria-hidden="true" />
    </section>
  );
}
