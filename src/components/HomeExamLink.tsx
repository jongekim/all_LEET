import { ChevronRight, Clock } from 'lucide-react';
import { useExamResume } from '../hooks/useExamResume';
import { Link } from 'react-router-dom';
import { examYearLabel, type ExamSession } from '../utils/examMode';
import { subjectLabels } from '../utils/gradingDraft';

export function HomeExamLink({ owner }: { owner: string | null }) {
  const { session: active, expired } = useExamResume(owner);
  const completed = active?.phase === 'result' || expired && !!active;
  const title = completed ? '결과 보기' : active ? '이어서 응시' : '시험 모드';
  const stateLabel: Record<ExamSession['phase'], string> = {
    ready: '시험 시작 전', running: '응시 중', paused: '일시정지', result: '채점 완료',
  };

  return <Link className="home-exam-link" to={active ? '/exam?resume=1' : '/exam'}>
    <span className="home-exam-icon"><Clock size={24} aria-hidden="true" /></span>
    <span>
      <strong>{title}</strong>
      <small>{active
        ? `${examYearLabel(active.year)} ${subjectLabels[active.subject]} · ${expired ? '시간 만료' : stateLabel[active.phase]}`
        : '실전 시계 · OMR · 자동 채점'}</small>
    </span>
    <span className="home-exam-go">{!active && <span>시험 설정</span>}<ChevronRight size={17} aria-hidden="true" /></span>
  </Link>;
}
