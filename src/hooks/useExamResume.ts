import { useEffect, useState } from 'react';
import { readExamSession, type ExamSession } from '../utils/examMode';

export function useExamResume(owner: string | null) {
  const [session, setSession] = useState<ExamSession | null>(null);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      const current = readExamSession(owner);
      const remaining = current?.phase === 'running' && current.deadline !== null
        ? current.deadline - Date.now() : null;
      setSession(current);
      setExpired(remaining !== null && remaining <= 0);
      if (remaining !== null && remaining > 0) timer = window.setTimeout(refresh, remaining);
    };
    refresh();
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [owner]);

  return session?.owner === owner ? { session, expired } : { session: null, expired: false };
}
