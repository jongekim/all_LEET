import { useBookmarks, type BookmarkControls } from '../hooks/useMyPageData';
import { identityFor, subjectLabel, timeOf } from '../utils/myPageModel';
import { exampleNotes } from '../utils/myPageExample';
import '../styles/my-page.css';
import { useToolTracking } from '../hooks/useToolTracking';
import { ResultTelemetryProvider } from '../components/ResultTelemetryProvider';
import { finishResultTiming } from '../utils/analyticsTiming';
import { getExamTypeLabel, isSingleFormYear } from '../utils/examType';
import { PageHeader } from '../components/PageHeader';
import { PageBackButton } from '../components/PageBackButton';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { GradingResult, Subject } from '../App';
import { ResultPanel } from '../components/ResultPanel';
import { ResultRateVisibilityProvider } from '../components/ResultRateVisibilityProvider';
import { EditableAnswers } from '../components/EditableAnswers';
import { editedResult, sameAnswers } from '../../supabase/functions/_shared/user-data-rules/answerEdit';
import { Home, Star, X } from 'lucide-react';
import { useAuth, supabase } from '../contexts/AuthContext';
import { Textarea } from '../components/ui/textarea';
import { Button } from '../components/ui/button';
import { usageAnalytics } from '../utils/usageAnalytics';
import { beginGuestTransfer } from '../utils/guestGrading';
import { examDuration, examQuery, examSaveStatus, hasExamConversion, setExamSaveStatus, type ExamResultInfo } from '../utils/examMode';
import type { GradingContext } from '../utils/analyticsClient';
import { HistoryApiError } from '../utils/historyApi';

interface ResultWithAnswers extends GradingResult {
  correctAnswers?: Record<number, number>;
}

type NotesBySubject = Record<Subject, Record<number, string>>;

function emptyNotesBySubject(): NotesBySubject {
  return { verbal: {}, reasoning: {} };
}

function savedExamInHistory(history: GradingResult[] | undefined, result: GradingResult, timestamp?: number) {
  // Once saved, later edits can change the answers while the record identity stays the same.
  const matches = history?.filter(record =>
    record.groupTimestamp === result.groupTimestamp && record.total === result.total &&
    record.year === result.year && record.subject === result.subject && record.examType === result.examType &&
    (timestamp !== undefined
      ? record.timestamp === timestamp
      : sameAnswers(record.userAnswers, result.userAnswers ?? {}, result.total)));
  return matches?.length === 1 ? matches[0] : undefined;
}

function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  if (!open) return null;

  const maxWidthClassName =
    size === 'sm'
      ? 'max-w-lg'
      : size === 'lg'
        ? 'max-w-4xl'
        : 'max-w-2xl';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-5 sm:p-6">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={
          `relative w-full ${maxWidthClassName} max-h-[min(92dvh,calc(100vh-2rem))] overflow-hidden rounded-lg border bg-white shadow-lg`
        }
      >
        <div className="flex max-h-full flex-col p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-lg font-semibold text-gray-900">{title}</div>
              {description ? (
                <div className="mt-1 text-sm text-gray-600">{description}</div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              aria-label="닫기"
            >
              <X className="h-5 w-5 text-gray-600" />
            </button>
          </div>

          <div className="mt-5 flex-1 overflow-y-auto">{children}</div>

          {footer ? (
            <div className="mt-6 flex justify-end gap-2 pt-4">{footer}</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const modalBtnBase =
  'inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none h-9 px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 active:scale-[0.99]';
const modalBtnPrimary = `${modalBtnBase} bg-blue-600 hover:bg-blue-700 text-white shadow-sm`;
const modalBtnSecondary = `${modalBtnBase} bg-gray-200 hover:bg-gray-300 text-gray-900`;
const modalBtnOutline = `${modalBtnBase} border border-gray-300 bg-white hover:bg-gray-50 text-gray-900`;
const modalBtnDestructive = `${modalBtnBase} border border-red-300 bg-white text-red-700 hover:bg-red-50 hover:border-red-400`;

export interface AdminResultView {
  results: GradingResult[];
  loadNotes: () => Promise<{subject: Subject; question_no: number; content: string}[]>;
  changeNote: (subject: Subject, question: number, content: string | null) => Promise<void>;
  onBack: () => void;
}
type UpdateAnswers = (expected: GradingResult, answers: Record<number, number>) => Promise<GradingResult>;
type SaveExam = (result: GradingResult) => Promise<GradingResult | void>;
type GuestResultHandoff = {
  results: GradingResult[];
  panel: React.ReactNode;
  locked: boolean;
  saving: boolean;
  onEdit: (results: GradingResult[]) => void;
};

type MyPageResult = {
  results: GradingResult[]; demo: boolean; target?: {subject:Subject;no:number};
  onBack:()=>void; exit?:React.ReactNode; onHistory?:()=>void; bookmarks:BookmarkControls;
};

type ExamResultProps = {
  onSaveExam?: SaveExam;
  examHistory?: GradingResult[];
};

export function ResultPage({ admin, onUpdateAnswers, handoff, myPage, onSaveExam, examHistory }: ExamResultProps & {
  admin?: AdminResultView;
  onUpdateAnswers?: UpdateAnswers;
  handoff?: GuestResultHandoff;
  myPage?: MyPageResult;
} = {}) {
  const location = useLocation();
  const { currentUser } = useAuth();
  const results = myPage?.results ?? admin?.results ?? handoff?.results ?? location.state?.results ?? (location.state?.result ? [location.state.result] : undefined);
  const wrongOwner = !admin && location.state?.ownerId && location.state.ownerId !== currentUser?.id;
  if (!results?.length || wrongOwner) return <div className="min-h-screen bg-gray-50">
    <PageHeader title="채점 결과" />
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 text-center">
      <h2 className="text-2xl font-bold text-gray-900">결과를 찾을 수 없습니다</h2>
    </main>
  </div>;
  const resultKey = `${currentUser?.id ?? 'guest'}:${results.map((r: GradingResult) => `${r.subject}:${r.timestamp}`).join(',')}`;
  return <ResultTelemetryProvider source={location.state?.entry_source || 'new_grading'} enabled={!admin&&!myPage?.demo}><ResultRateVisibilityProvider key={resultKey}>
    <ResultPageContent initialResults={results} admin={admin} onUpdateAnswers={onUpdateAnswers}
      handoff={handoff} myPage={myPage} onSaveExam={onSaveExam}
      examHistory={currentUser && location.state?.ownerId === currentUser.id ? examHistory : undefined} />
  </ResultRateVisibilityProvider></ResultTelemetryProvider>;
}
function ResultPageContent({ admin, onUpdateAnswers, initialResults, handoff, myPage, onSaveExam, examHistory }: ExamResultProps & {
  admin?: AdminResultView; onUpdateAnswers?: UpdateAnswers; initialResults: GradingResult[]; handoff?: GuestResultHandoff; myPage?:MyPageResult;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const results = admin?.results ?? location.state?.results as GradingResult[] | undefined;
  const singleResult = location.state?.result as GradingResult | undefined;
  const saveErrors = location.state?.saveErrors as string[] | undefined;

  // 이전 버전과의 호환성을 위해 단일 결과도 처리
  const [localResults, setLocalResults] = useState(initialResults);
  const exam = !admin && !myPage && !handoff ? location.state?.examResult as ExamResultInfo | undefined : undefined;
  const priorExamSave = exam && examSaveStatus(exam.id);
  const savedTimestamp = priorExamSave && 'timestamp' in priorExamSave
    ? priorExamSave.timestamp : location.state?.savedTimestamps?.[0];
  const savedExam = exam && savedTimestamp !== undefined
    ? savedExamInHistory(examHistory, localResults[0], savedTimestamp) : undefined;
  const finalResults = useMemo(() => admin?.results ?? handoff?.results ?? (savedExam ? [savedExam] : localResults),
    [admin?.results, handoff?.results, savedExam, localResults]);
  const examRecord = exam ? finalResults[0] : undefined;
  const canSaveExamScore = !!exam && !!examRecord && hasExamConversion(exam, examRecord.correct);
  const [examSaving, setExamSaving] = useState(false);
  const [examSaveError, setExamSaveError] = useState('');
  const [examSaveUnconfirmed, setExamSaveUnconfirmed] = useState(false);
  const examSaveRunning = useRef(false);
  const [transferError, setTransferError] = useState('');
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [dirty, setDirty] = useState(false);
  const [markSubject,setMarkSubject]=useState<Subject|null>(null);
  const savingAnswers = useRef(false);
  const answerCards = useRef<Partial<Record<Subject, HTMLDivElement | null>>>({});
  const questionTarget = useRef<HTMLElement | null>(null);
  const questionTargetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [questionAnnouncement, setQuestionAnnouncement] = useState('');
  useEffect(() => () => {
    clearTimeout(questionTargetTimer.current);
    questionTarget.current?.classList.remove('answer-sheet-question-target');
  }, []);
  const focusQuestion = (subject: Subject, question: number) => {
    const target = answerCards.current[subject]?.querySelector<HTMLElement>(`[data-question-number="${question}"]`);
    if (!target) return;
    clearTimeout(questionTargetTimer.current);
    questionTarget.current?.classList.remove('answer-sheet-question-target');
    questionTarget.current = target;
    target.classList.add('answer-sheet-question-target');
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    setQuestionAnnouncement(`${subject === 'verbal' ? '언어이해' : '추리논증'} ${question}번 답안표로 이동했습니다.`);
    questionTargetTimer.current = setTimeout(() => target.classList.remove('answer-sheet-question-target'), 3500);
  };
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const example = !!myPage?.demo;
  const persisted = !!currentUser && !example && (!!myPage || location.state?.ownerId === currentUser.id);
  const storedBookmarks=useBookmarks(currentUser?.id??null,persisted&&!myPage&&!admin);
  const bookmarks=myPage?.bookmarks??storedBookmarks;
  const ownSaved=(result:GradingResult)=>!admin&&(example||persisted&&(
    !!myPage || location.state?.entry_source==='history' || location.state?.savedTimestamps?.includes(result.timestamp)
    || !!location.state?.guestSaved
  ));
  const examSavePending = examSaveUnconfirmed || !!priorExamSave && 'pending' in priorExamSave;
  const examAlreadySaved = !!examRecord && persisted && savedTimestamp !== undefined;
  const matchingExamRecord = examSavePending && examRecord && savedExamInHistory(examHistory, examRecord);
  const saveExamResult = async () => {
    if (!exam || !examRecord || !persisted || !onSaveExam || examSaveRunning.current || examAlreadySaved) return;
    const previous = examSaveStatus(exam.id);
    if (previous && 'timestamp' in previous) return;
    if (examSavePending && !matchingExamRecord) return;
    examSaveRunning.current = true;
    setExamSaving(true);
    setExamSaveError('');
    setExamSaveStatus(exam.id, { pending: true });
    try {
      const saved = matchingExamRecord || await onSaveExam(examRecord);
      if (!saved) throw new Error('저장 결과를 확인하지 못했습니다.');
      setExamSaveStatus(exam.id, { timestamp: saved.timestamp });
      if (!alive.current) return;
      setLocalResults([saved]);
      navigate(location.pathname, { replace: true, state: {
        ...location.state, results: [saved], savedTimestamps: [saved.timestamp],
      } });
    } catch (error) {
      console.error('시험 모드 결과 저장 실패', error);
      const canRetry = error instanceof HistoryApiError &&
        ['AUTH_REQUIRED', 'AUTH_UNAVAILABLE', 'OWNER_MISMATCH', 'SESSION_UNAVAILABLE', 'INVALID_INPUT'].includes(error.code);
      if (canRetry) setExamSaveStatus(exam.id, null);
      if (alive.current) {
        setExamSaveUnconfirmed(!canRetry);
        setExamSaveError(canRetry ? error.message : '저장 결과를 확인하지 못했습니다. 성적 분석에서 기록을 확인해 주세요.');
      }
    } finally {
      examSaveRunning.current = false;
      if (alive.current) setExamSaving(false);
    }
  };
  const myTarget=myPage?.target;
  useEffect(()=>{
    if(myTarget) {
      const ticket=requestAnimationFrame(()=>focusQuestion(myTarget.subject,myTarget.no));
      return ()=>cancelAnimationFrame(ticket);
    }
  },[myTarget]);
  const leave = (action: () => void) => {
    if (savingAnswers.current || handoff?.saving || examSaveRunning.current) return;
    if (!dirty || window.confirm('저장하지 않은 변경사항을 버리고 이동할까요?')) action();
  };
  const updateAnswers: UpdateAnswers = async (expected, answers) => {
    savingAnswers.current = true;
    try {
      const saved = persisted && onUpdateAnswers ? await onUpdateAnswers(expected, answers) : editedResult(expected, answers);
      if (alive.current) {
        const next = finalResults.map(result => result.subject === saved.subject && result.timestamp === saved.timestamp ? saved : result);
        setLocalResults(next);
        if (handoff) handoff.onEdit(next);
        else if (!myPage) navigate('/result', { replace: true, state: { ...location.state, results: next, result: undefined } });
      }
      return saved;
    } finally { savingAnswers.current = false; }
  };

  useEffect(() => {
    const viewedResults = results || (singleResult ? [singleResult] : undefined);
    if (admin || !viewedResults?.length) return;
    const tracking = usageAnalytics();
    const context = location.state?.telemetry as GradingContext | undefined;
    if (location.state?.entry_source === 'new_grading' && context) {
      tracking.trackGrading('grading_result_viewed', context, { entry_source: 'new_grading' });
      finishResultTiming(context);
    } else if (location.state?.entry_source === 'history' || location.state?.entry_source === 'example') {
      const first = viewedResults[0];
      tracking.track('past_result_viewed', 'history', { entry_source: location.state.entry_source, year: first.year, exam_type: isSingleFormYear(first.year) ? 'single' : first.examType, subjects: viewedResults.length > 1 ? 'both' : first.subject }, location.key);
    }
  }, [location.key, location.state, results, singleResult, admin]);

  // 종합 점수 계산
  const hasMultipleSubjects = finalResults.length > 1;
  const totalStandardScore = hasMultipleSubjects 
    ? finalResults.reduce((sum, r) => sum + r.standardScore, 0)
    : null;
  const totalAdjustedScore = hasMultipleSubjects
    ? finalResults.reduce((sum, r) => sum + (r.adjustedScore || r.standardScore), 0)
    : null;
  const avgPercentile = hasMultipleSubjects
    ? Math.round(finalResults.reduce((sum, r) => sum + r.percentile, 0) / finalResults.length)
    : null;
  const yearNum = finalResults[0].year === '09예비' ? 2009 : parseInt(finalResults[0].year);
  const isPre2020 = yearNum < 2020;
  const hasAdjustedScoreInResults = finalResults.some((r) => typeof r.adjustedScore === 'number');
  
  const attemptGroupTimestamp = useMemo(() => {
    const first = finalResults[0];
    return (typeof first.groupTimestamp === 'number' ? first.groupTimestamp : first.timestamp);
  }, [finalResults]);

  const [notesBySubject, setNotesBySubject] = useState<NotesBySubject>(()=>{
    const collected=emptyNotesBySubject();
    if(example)for(const r of initialResults)for(const note of exampleNotes)
      if(note.group_timestamp===timeOf(r)&&note.subject===r.subject)collected[r.subject][note.question_no]=note.content;
    return collected;
  });
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);

  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [activeSubject, setActiveSubject] = useState<Subject>('verbal');
  const [activeQuestionNo, setActiveQuestionNo] = useState<number>(1);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteDraftDirty, setNoteDraftDirty] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);

  const [allNotesOpen, setAllNotesOpen] = useState(false);

  const ensureNotesLoaded = async (): Promise<NotesBySubject | null> => {
    if (!currentUser || example) return null;
    if (notesLoaded || notesLoading) return null;

    setNotesLoading(true);
    setNotesError(null);
    try {
      const noteQuery=supabase.from('grading_notes').select('subject, question_no, content, group_timestamp');
      const response = admin ? { data: await admin.loadNotes(), error: null } : await (myPage
        ? noteQuery.in('group_timestamp',[...new Set(finalResults.map(timeOf))])
        : noteQuery.eq('group_timestamp',attemptGroupTimestamp))
        .order('subject', { ascending: true }).order('question_no', { ascending: true });
      const { data, error } = response;

      if (error) throw error;

      const next = emptyNotesBySubject();
      for (const row of data || []) {
        const subject = row.subject as Subject;
        if (subject !== 'verbal' && subject !== 'reasoning') continue;
        if(myPage && !finalResults.some(record=>record.subject===subject && timeOf(record)===Number('group_timestamp' in row?row.group_timestamp:null)))continue;
        next[subject][row.question_no] = row.content || '';
      }

      setNotesBySubject(next);
      setNotesLoaded(true);
      return next;
    } catch (e: any) {
      console.error('Failed to load grading notes:', e);
      const code = e?.code || e?.error_code || e?.cause?.code;
      if (code === 'PGRST205') {
        setNotesError('메모 DB(grading_notes) 테이블이 없습니다. Supabase 마이그레이션을 먼저 적용해주세요.');
      } else {
        setNotesError('메모를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
      }
      return null;
    } finally {
      setNotesLoading(false);
    }
  };

  useEffect(() => {
    if(example)return;
    setNotesBySubject(emptyNotesBySubject());
    setNotesLoaded(false);
    setNotesError(null);

    // 결과 페이지에서는 해당 회차 메모만 1회 조회 (히스토리 페이지에서는 조회하지 않음)
    if (currentUser && !handoff) {
      void ensureNotesLoaded();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, attemptGroupTimestamp, example]);

  const openNoteModal = (subject: Subject, questionNo: number) => {
    // ✅ 즉시 모달을 열어 클릭 반응을 보장
    setActiveSubject(subject);
    setActiveQuestionNo(questionNo);
    setNoteDraft((notesBySubject?.[subject]?.[questionNo] || '').toString());
    setNoteDraftDirty(false);
    setNoteModalOpen(true);

    // 로그인 상태라면 백그라운드로 메모 로딩
    if (currentUser) {
      void (async () => {
        const loaded = await ensureNotesLoaded();
        if (!loaded) return;
        // 사용자가 이미 입력을 시작했다면 덮어쓰지 않음
        setNoteDraft(prev => {
          if (noteDraftDirty) return prev;
          return (loaded?.[subject]?.[questionNo] || '').toString();
        });
      })();
    }
  };

  const {observe:observeNote,begin:beginNote}=useToolTracking('note',!!currentUser&&!admin&&!example&&location.state?.entry_source!=='example');
  const activeRecord=finalResults.find(r=>r.subject===activeSubject)??finalResults[0];
  const noteTime=myPage?timeOf(activeRecord):attemptGroupTimestamp;
  const saveActiveNote = async () => {
    if (!currentUser || example) return;

    if (admin) { await admin.changeNote(activeSubject, activeQuestionNo, noteDraft.trim() || null); return; }
    const noteResult=beginNote();
    const trimmed = noteDraft.trim();
    setNoteSaving(true);
    try {
      if (trimmed.length === 0) {
        const { error } = await supabase
          .from('grading_notes')
          .delete()
          .eq('user_id', currentUser.id)
          .eq('group_timestamp', noteTime)
          .eq('subject', activeSubject)
          .eq('question_no', activeQuestionNo);
        if (error) throw error;

        setNotesBySubject(prev => ({
          ...prev,
          [activeSubject]: {
            ...prev[activeSubject],
            [activeQuestionNo]: '',
          },
        }));
      } else {
        const { error } = await supabase
          .from('grading_notes')
          .upsert(
            {
              user_id: currentUser.id,
              group_timestamp: noteTime,
              year: finalResults[0].year,
              exam_type: finalResults[0].examType,
              subject: activeSubject,
              question_no: activeQuestionNo,
              content: trimmed,
            },
            {
              onConflict: 'user_id,group_timestamp,subject,question_no',
            },
          );
        if (error) throw error;

        setNotesBySubject(prev => ({
          ...prev,
          [activeSubject]: {
            ...prev[activeSubject],
            [activeQuestionNo]: trimmed,
          },
        }));
      }

      noteResult('success');
      setNoteModalOpen(false);
    } catch (e) {
      noteResult('failed');
      console.error('Failed to save note:', e);
      alert('메모 저장에 실패했습니다. 다시 시도해주세요.');
    } finally {
      setNoteSaving(false);
    }
  };

  const deleteActiveNote = async () => {
    const existing = (notesBySubject?.[activeSubject]?.[activeQuestionNo] || '').trim();

    // 저장된 메모가 없으면 입력만 비우기
    if (!currentUser || example) return;
    if (!existing) {
      setNoteDraft('');
      setNoteDraftDirty(true);
      return;
    }

    if (admin) { await admin.changeNote(activeSubject, activeQuestionNo, null); return; }
    if (!window.confirm('이 메모를 삭제할까요?')) return;

    setNoteSaving(true);
    try {
      const { error } = await supabase
        .from('grading_notes')
        .delete()
        .eq('user_id', currentUser.id)
        .eq('group_timestamp', noteTime)
        .eq('subject', activeSubject)
        .eq('question_no', activeQuestionNo);
      if (error) throw error;

      setNotesBySubject(prev => ({
        ...prev,
        [activeSubject]: {
          ...prev[activeSubject],
          [activeQuestionNo]: '',
        },
      }));

      setNoteDraft('');
      setNoteDraftDirty(false);
      setNoteModalOpen(false);
    } catch (e) {
      console.error('Failed to delete note:', e);
      alert('메모 삭제에 실패했습니다. 다시 시도해주세요.');
    } finally {
      setNoteSaving(false);
    }
  };

  const openAllNotesModal = () => {
    // ✅ 즉시 모달을 열어 클릭 반응을 보장
    setAllNotesOpen(true);
    if (currentUser) {
      void ensureNotesLoaded();
    }
  };

  const allNotesCount = useMemo(() => {
    const v = Object.values(notesBySubject.verbal || {}).filter(t => (t || '').trim().length > 0).length;
    const r = Object.values(notesBySubject.reasoning || {}).filter(t => (t || '').trim().length > 0).length;
    return v + r;
  }, [notesBySubject]);

  return (
    <div className="min-h-screen bg-gray-50">
      {!!saveErrors?.length && (
        <div role="alert" className="max-w-7xl mx-auto px-4 py-3 bg-amber-50 text-amber-900">
          <p className="font-semibold">채점은 완료했지만 일부 이력 저장을 확인하지 못했습니다.</p>
          {saveErrors.map((message, index) => <p key={index}>{message}</p>)}
          <p>답안과 채점 결과는 아래에서 확인할 수 있습니다. 성적 분석에서 저장된 이력을 먼저 확인해주세요.</p>
        </div>
      )}
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">채점 결과 {example&&<span className="mp-tag">예시</span>}</h1>
              <p className="text-sm text-gray-600 mt-1">
                {finalResults[0].year}학년도 - {getExamTypeLabel(finalResults[0].year, finalResults[0].examType)}
                {hasMultipleSubjects && ' (언어이해 + 추리논증)'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {myPage?.exit}
              <PageBackButton onClick={() => leave(() => myPage ? myPage.onBack() : admin ? admin.onBack() : navigate('/'))} />
                <Button
                  onClick={() => leave(() => myPage?.onHistory ? myPage.onHistory() : admin ? admin.onBack() : navigate('/history'))}
                  className="gap-2 whitespace-nowrap bg-blue-600 text-white hover:bg-blue-700 shadow-md"
                >
                  <Home className="w-4 h-4" />
                  성적 분석
                </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {exam && <section aria-label="응시 정보" className="rounded-lg bg-blue-50 p-4 text-sm text-blue-900">
          <strong>시험 모드</strong> · 설정 {exam.minutes}분 · 풀이 {examDuration(exam.elapsed)} · {exam.expired ? '시간 만료' : '직접 종료'}
        </section>}
        {/* 종합 점수 (두 과목 모두 채점한 경우) */}
        {hasMultipleSubjects && (
          <div className="bg-gradient-to-r from-purple-600 to-blue-600 rounded-lg shadow-lg p-6 text-white">
            <h2 className="text-xl font-bold mb-4">종합 점수</h2>
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white/20 backdrop-blur rounded-lg p-4 text-center">
                <div className="text-sm opacity-90 mb-1">표준점수 합산</div>
                <div className="text-3xl font-bold">
                  {totalStandardScore?.toFixed(1)}
                  {isPre2020 && hasAdjustedScoreInResults && totalAdjustedScore !== null && (
                    <span className="block sm:inline text-base opacity-90 mt-1 sm:mt-0 sm:ml-2 whitespace-nowrap">
                      (보정 {totalAdjustedScore.toFixed(1)})
                    </span>
                  )}
                </div>
              </div>
              <div className="bg-white/20 backdrop-blur rounded-lg p-4 text-center">
                <div className="text-sm opacity-90 mb-1">백분위 평균</div>
                <div className="text-3xl font-bold">{avgPercentile}</div>
              </div>
            </div>
            <p className="text-xs mt-4 opacity-80">
              * 표준점수는 두 과목의 합계, 백분위는 평균값입니다.
            </p>
          </div>
        )}

        {/* 각 과목별 결과 */}
        {finalResults.map((result, index) => {
          const available = exam ? !!savedExam : ownSaved(result);
          const marking=markSubject===result.subject;
          const questionId=(no:number)=>identityFor(result,no)?.question_id;
          const markedIds=new Set(bookmarks.items.map(item=>item.question_id));
          const selected=new Set<number>(Array.from({length:result.total},(_,i)=>i+1).filter(no=>markedIds.has(questionId(no)??'')));
          const marks=available?{selected,select:marking?(no:number)=>{
            const id=questionId(no);
            if(id)void bookmarks.toggle({year:result.year,subject:result.subject,question_id:id,origin_timestamp:result.timestamp});
          }:undefined,disabled:(no:number)=>!questionId(no)||!!bookmarks.pending||bookmarks.loading||bookmarks.error}:undefined;
          const markControls=available?<div className="mp-result-tools">
            {bookmarks.error?<button type="button" className="mp-link" onClick={()=>void bookmarks.retry()}>다시 볼 문항 다시 불러오기</button>:
              <Button type="button" variant="outline" size="sm" className="gap-1" aria-pressed={marking}
                aria-label={`${subjectLabel[result.subject]} ${marking?'다시 볼 문항 선택 완료':'다시 볼 문항 선택'}`}
                onClick={()=>setMarkSubject(marking?null:result.subject)} disabled={editingSubject!==null||markSubject!==null&&!marking||bookmarks.loading}>
                  {marking ? '완료' : <><Star className="w-4 h-4" aria-hidden="true" />다시 볼 문항</>}
              </Button>}
            {marking&&<p className="text-sm text-gray-600">다시 볼 문항을 눌러 표시하거나 해제하세요.</p>}
            {marking&&bookmarks.saveError&&<p className="text-sm text-red-700" role="alert">별표를 저장하지 못했어요. 표시 상태를 확인하고 다시 눌러 주세요.</p>}
          </div>:undefined;
          return <div key={index}>
            <ResultPanel result={result} example={example || location.state?.entry_source === 'example'}
              hasConversion={!exam || hasExamConversion(exam, result.correct)} onQuestionSelect={question => focusQuestion(result.subject, question)} />

            <div className="mt-6 bg-white rounded-lg shadow p-4 sm:p-6" data-result-answers={result.subject}
              ref={element => { answerCards.current[result.subject] = element; }}>
              <EditableAnswers result={result} notes={notesBySubject[result.subject]}
                onOpenNote={handoff ? undefined : q => openNoteModal(result.subject, q)}
                editing={editingSubject === result.subject}
                anotherEditing={markSubject!==null || editingSubject !== null && editingSubject !== result.subject}
                marks={marks} markControls={markControls} example={example}
                canEdit={!example && !admin && !handoff?.locked && !!result.userAnswers && location.state?.entry_source !== 'example' &&
                  (!exam || !!savedExam) &&
                  (!location.state?.ownerId || (persisted && !!onUpdateAnswers &&
                    (myPage || location.state?.entry_source === 'history' || location.state?.savedTimestamps?.includes(result.timestamp))))}
                persisted={persisted} onStart={() => setEditingSubject(result.subject)}
                onFinish={() => setEditingSubject(null)} onApply={updateAnswers} onDirtyChange={setDirty} />
            </div>
          </div>;
        })}
        <div className="field-analysis-live" role="status">{questionAnnouncement}</div>

        {/* 메모 한번에 보기 */}
        {!handoff && <div className="flex flex-col sm:flex-row gap-3">
          <button
            ref={observeNote} onClick={openAllNotesModal}
            className="flex-1 bg-white hover:bg-gray-50 text-gray-900 font-semibold py-3 px-6 rounded-lg transition-colors border border-gray-200"
          >
            메모 한번에 보기{currentUser ? ` (${allNotesCount})` : ''}
          </button>
        </div>}

        {handoff && <fieldset className="m-0 min-w-0 border-0 p-0" disabled={editingSubject !== null}>{handoff.panel}</fieldset>}
        {exam && examRecord && canSaveExamScore && persisted && Object.keys(examRecord.userAnswers ?? {}).length > 0 && (
          <section aria-label="시험 결과 저장" className="space-y-3 rounded-lg bg-white p-4 shadow sm:p-6">
            {examAlreadySaved ? <p role="status" className="text-sm text-green-800">
              {savedExam ? '채점 결과를 저장했어요.' : '저장한 기록은 성적 분석에서 확인해 주세요.'}
            </p> :
              <Button onClick={() => void saveExamResult()} disabled={examSaving || (examSavePending && !matchingExamRecord)}>
                {examSaving ? '저장 중…' : matchingExamRecord ? '저장 기록 확인' : '내 기록에 저장'}
              </Button>}
            {!examAlreadySaved && !examSaving && (examSaveError || examSavePending && !matchingExamRecord) &&
              <p role="alert" className="text-sm text-red-700">{examSaveError || '저장 결과를 확인 중입니다. 성적 분석에서 기록을 확인해 주세요.'}</p>}
          </section>
        )}
        {!handoff && !admin && !currentUser && (!exam || canSaveExamScore) && location.state?.entry_source === 'new_grading' && location.state?.guestAttemptId && (
          <section aria-label="채점 결과 저장" className="space-y-3 rounded-lg bg-white p-4 shadow sm:p-6">
            <h2 className="text-lg font-bold text-gray-900">이 결과를 내 기록에 저장</h2>
            <p className="text-sm text-gray-600">로그인 후 이 화면에서 저장을 이어갈 수 있어요.</p>
            <Button onClick={() => leave(() => {
              if (beginGuestTransfer(location.state.guestAttemptId, finalResults)) {
                navigate('/login', { replace: true, state: { guestGrading: true } });
              } else setTransferError('이 탭에서 결과를 보관할 수 없어요. 현재 화면에서 답안을 확인해주세요.');
            })}>로그인하고 이 결과 저장하기</Button>
            {transferError && <p role="alert" className="text-sm text-red-700">{transferError}</p>}
          </section>
        )}
        {persisted && location.state?.guestSaved && (
          <section className="space-y-3 rounded-lg bg-white p-4 shadow sm:p-6">
            <p role="status" className="text-sm text-green-800">채점 결과를 저장했어요.</p>
            <Button variant="outline" onClick={() => leave(() => navigate('/history'))}>기록 보기</Button>
          </section>
        )}

        {/* 액션 버튼 */}
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => leave(() => admin ? admin.onBack() : navigate(exam ? `/past-exams?${examQuery(exam)}` : '/'))}
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-6 rounded-lg transition-colors"
          >
            {exam ? '기출문제로 돌아가기' : '새로운 시험 채점하기'}
          </button>
          {exam?.subject === 'verbal' && <Button variant="outline" onClick={() => leave(() =>
            navigate(`/exam?${examQuery({ ...exam, subject: 'reasoning' })}&new=1`))}>추리논증 설정</Button>}
          {exam && <Button variant="outline" onClick={() => leave(() =>
            navigate(`/exam?${examQuery(exam)}&new=1`))}>새 시험 설정</Button>}
          <button
            onClick={() => leave(() => myPage?.onHistory ? myPage.onHistory() : admin ? admin.onBack() : navigate('/history'))}
            className="flex-1 bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold py-3 px-6 rounded-lg transition-colors"
          >
            전체 히스토리 보기
          </button>
        </div>
      </main>

      {/* 문항별 메모 모달 */}
      <Modal
        open={noteModalOpen}
        onClose={() => setNoteModalOpen(false)}
        size="md"
        title={`${activeSubject === 'verbal' ? '언어이해' : '추리논증'} ${activeQuestionNo}번 메모`}
        description={
          example ? '예시 메모' : currentUser
            ? '복기 포인트를 적어두세요.'
            : '로그인 후 메모 기능을 이용할 수 있습니다.'
        }
        footer={
          example ? <Button variant="outline" type="button" onClick={()=>setNoteModalOpen(false)}>닫기</Button> : currentUser ? (
            <>
              <button
                type="button"
                onClick={deleteActiveNote}
                disabled={noteSaving}
                className={modalBtnDestructive}
              >
                삭제
              </button>
              <button
                type="button"
                className={modalBtnPrimary}
                onClick={saveActiveNote}
                disabled={noteSaving}
              >
                {noteSaving ? '저장 중...' : '저장'}
              </button>
            </>
          ) : (
            <>
              <button type="button" className={modalBtnPrimary} onClick={() => navigate('/login')}>
                로그인
              </button>
            </>
          )
        }
      >
        <div className="space-y-2">
          <Textarea
            id={`note-${activeSubject}-${activeQuestionNo}`}
            name="grading_note"
            value={noteDraft}
            onChange={(e) => {
              setNoteDraftDirty(true);
              setNoteDraft(e.target.value);
            }}
            placeholder="예) 조건 해석을 반대로 함 / 단순 실수"
            className="min-h-40 p-4 text-base leading-relaxed sm:text-sm"
            disabled={!currentUser}
            readOnly={example}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                if (currentUser) void saveActiveNote();
              }
            }}
          />
          <div className="text-xs text-gray-500">
            {currentUser ? '' : '메모는 로그인 후 저장됩니다.'}
          </div>
        </div>
      </Modal>

      {/* 메모 한번에 보기 모달 */}
      <Modal
        open={allNotesOpen}
        onClose={() => setAllNotesOpen(false)}
        size="lg"
        title="메모 한번에 보기"
        description={`${finalResults[0].year}학년도 - ${getExamTypeLabel(finalResults[0].year, finalResults[0].examType)}`}
      >
        {!currentUser ? (
          <div className="space-y-3">
            <div className="text-sm text-gray-700">로그인 후 메모를 확인할 수 있습니다.</div>
            <div className="flex justify-end">
              <button type="button" className={modalBtnPrimary} onClick={() => navigate('/login')}>
                로그인
              </button>
            </div>
          </div>
        ) : (
          <>
            {notesLoading && <div className="text-sm text-gray-600">메모 불러오는 중...</div>}
            {notesError && <div className="text-sm text-red-600">{notesError}</div>}

            {!notesLoading && !notesError && (
              <div className="space-y-6">
                {(['verbal', 'reasoning'] as Subject[])
                  .filter(s => finalResults.some(r => r.subject === s))
                  .map((subject) => {
                    const entries = Object.entries(notesBySubject[subject] || {})
                      .map(([q, text]) => ({ q: Number(q), text: (text || '').trim() }))
                      .filter(x => x.text.length > 0)
                      .sort((a, b) => a.q - b.q);

                    return (
                      <div key={subject}>
                        <div className="flex items-center justify-between mb-2">
                          <h4 className="text-base font-bold text-gray-900">
                            {subject === 'verbal' ? '언어이해' : '추리논증'}
                          </h4>
                          <div className="text-xs text-gray-500">{entries.length}개</div>
                        </div>

                        {entries.length === 0 ? (
                          <div className="text-sm text-gray-600 bg-gray-50 border border-gray-200 rounded-lg p-3">
                            메모가 없습니다.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {entries.map(({ q, text }) => (
                              <div key={q} className="border rounded-lg p-3">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <div className="text-sm font-semibold text-gray-900">{q}번</div>
                                    <div className="text-sm text-gray-700 whitespace-pre-wrap break-words mt-1">{text}</div>
                                  </div>
                                  <button
                                    type="button"
                                    className={`${modalBtnOutline} h-8 px-3 text-sm`}
                                    onClick={() => {
                                      setAllNotesOpen(false);
                                      openNoteModal(subject, q);
                                    }}
                                  >
                                    편집
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
