import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { mountExam } from '../components/exam/mountExam';
import { gradeAnswers } from '../utils/grading';
import { getPastExamSelection } from '../utils/pastExamData';
import { isSingleFormYear } from '../utils/examType';
import { examPaper, examSaveStatus, examYears, readExamSession, type ExamResultInfo } from '../utils/examMode';

export function ExamModePage({ owner }: { owner: string | null }) {
  const host = useRef<HTMLDivElement>(null);
  const { search } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!host.current) return;
    const params = new URLSearchParams(search);
    const fromPast = params.has('year') && params.get('new') !== '1';
    const selection = getPastExamSelection(params);
    if (!params.has('year')) selection.year = examYears[0];
    const invalid = (params.has('year') && !examYears.includes(params.get('year') ?? '')) ||
      (params.has('subject') && !['verbal', 'reasoning'].includes(params.get('subject') ?? '')) ||
      (params.has('type') && !['odd', 'even'].includes(params.get('type') ?? '')) ||
      (params.get('type') === 'even' && isSingleFormYear(selection.year));
    const existing = readExamSession(owner);
    const matchingActive = existing && existing.phase !== 'result' &&
      existing.year === selection.year && existing.subject === selection.subject && existing.examType === selection.examType;

    return mountExam(host.current, {
      owner,
      selection,
      fromPast,
      invalid,
      resume: params.get('resume') === '1' || !search || (!invalid && !!matchingActive),
      onLeave: navigate,
      onFinish: session => {
        const paper = examPaper(session);
        if (!paper || session.completedAt === null) return;
        const { year, subject, examType } = session;
        const result = {
          ...gradeAnswers(year, subject, session.marks, paper.total, examType),
          timestamp: session.completedAt,
          groupTimestamp: session.completedAt,
        };
        const examResult: ExamResultInfo = {
          id: session.id, year, subject, examType, elapsed: session.elapsed,
          minutes: paper.minutes + session.adjustment, expired: session.endedByTimeout,
        };
        const saveStatus = examSaveStatus(session.id);
        if (saveStatus && 'timestamp' in saveStatus) result.timestamp = saveStatus.timestamp;
        navigate('/result', { replace: true, state: {
          results: [result], examResult, ownerId: owner, entry_source: 'new_grading',
          savedTimestamps: saveStatus && 'timestamp' in saveStatus ? [saveStatus.timestamp] : [],
          guestAttemptId: owner === null && Object.keys(session.marks).length ? session.id : undefined,
        } });
      },
    }, existing);
  }, [search, owner, navigate]);

  return <div ref={host} className="exam-mode-surface" />;
}
