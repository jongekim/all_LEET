import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GradingResult, Subject } from '../App';
import { Button } from '../components/ui/button';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { getExamTypeLabel } from '../utils/examType';
import { examYearLabel, subjectLabels } from '../utils/gradingDraft';
import {
  clearGuestTransfer, previewGuestResults, readGuestTransfer, sameGuestScore,
  writeGuestTransfer, type GuestSaveOptions, type GuestSaveOutcome, type GuestTransfer,
} from '../utils/guestGrading';
import { ResultPage } from './ResultPage';

type SaveGuest = (results: GradingResult[], options: GuestSaveOptions) => Promise<GuestSaveOutcome>;
type UpdateAnswers = (result: GradingResult, answers: Record<number, number>) => Promise<GradingResult>;
const labels = (subjects: Subject[]) => subjects.map(s => subjectLabels[s]).join(', ');

function maskedEmail(email?: string) {
  if (!email?.includes('@')) return '현재 로그인한';
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

export function GuestGradingResultPage({ saveGuest, onUpdateAnswers }: { saveGuest: SaveGuest; onUpdateAnswers: UpdateAnswers }) {
  const { currentUser, loading } = useAuth();
  const navigate = useNavigate();
  const [transfer, setTransfer] = useState<GuestTransfer | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState<Subject[]>([]);
  const [conflict, setConflict] = useState<Subject[]>([]);
  const busy = useRef(false);
  const saveArea = useRef<HTMLElement | null>(null);
  const scope = useRef<object | null>(null);
  const owner = currentUser?.id ?? null;

  useEffect(() => {
    if (loading) return;
    const active = {};
    scope.current = active;
    const stored = readGuestTransfer();
    if (!stored || (stored.ownerId && stored.ownerId !== owner)) {
      clearGuestTransfer();
      setTransfer(null);
      return;
    }
    const bound = { ...stored, ownerId: owner, authInProgress: false };
    setTransfer(bound);
    writeGuestTransfer(bound);
    const expire = window.setTimeout(() => {
      if (scope.current !== active) return;
      clearGuestTransfer();
      setTransfer(null);
    }, Math.max(0, bound.expiresAt - Date.now()));
    return () => {
      window.clearTimeout(expire);
      if (scope.current === active) scope.current = null;
    };
  }, [loading, owner]);

  useEffect(() => {
    if (owner && transfer?.ownerId === owner) saveArea.current?.scrollIntoView({ block: 'nearest' });
  }, [owner, transfer?.id, transfer?.ownerId]);

  if (loading) return <div className="p-6" role="status">로그인 상태를 확인하고 있습니다.</div>;
  if (!transfer || transfer.ownerId !== owner) return <div className="min-h-screen bg-gray-50">
    <PageHeader title="채점 결과" />
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-10 text-center">
      <p role="status">저장할 결과의 보관 시간이 지났거나 결과를 불러올 수 없어요.</p>
      <Button asChild><Link to="/">채점 화면으로</Link></Button>
    </main>
  </div>;

  const replace = (next: GuestTransfer) => {
    setTransfer(next);
    return writeGuestTransfer(next);
  };
  const handleLogin = () => {
    if (!replace({ ...transfer, authInProgress: true })) {
      setMessage('이 탭에서 결과를 보관할 수 없어요. 현재 화면에서 답안을 확인해주세요.');
      return;
    }
    navigate('/login', { replace: true, state: { guestGrading: true } });
  };

  const handleSave = async (verifyOnly: boolean) => {
    if (!owner || busy.current || transfer.ownerId !== owner) return;
    const active = scope.current;
    setMessage('');
    let recalculated: GradingResult[];
    try {
      recalculated = previewGuestResults(transfer.results);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '채점 결과를 확인하지 못했어요.');
      return;
    }
    if (!verifyOnly && !recalculated.every((result, index) => sameGuestScore(transfer.results[index], result))) {
      replace({ ...transfer, results: recalculated });
      setMessage('채점 기준이 변경되어 결과를 다시 계산했어요. 확인 후 저장해주세요.');
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      const outcome = await saveGuest(recalculated, { id: transfer.id, expiresAt: transfer.expiresAt, verifyOnly });
      if (scope.current !== active || Date.now() >= transfer.expiresAt) return;
      if (outcome.saved.length === recalculated.length) {
        clearGuestTransfer();
        navigate('/result', { replace: true, state: {
          results: outcome.saved, savedTimestamps: outcome.saved.map(result => result.timestamp),
          ownerId: owner, entry_source: 'guest_saved', guestSaved: true,
        } });
        return;
      }
      replace({ ...transfer, saved: outcome.saved, unknown: outcome.unknown });
      setFailed(outcome.failed);
      setConflict(outcome.conflict);
      if (verifyOnly && outcome.unknown.length) {
        setMessage('아직 저장 여부를 확인하지 못했어요. 잠시 후 다시 확인해주세요.');
      }
    } catch (error) {
      console.error('비회원 채점 결과 저장 확인 실패', error);
      if (scope.current === active) setMessage(error instanceof Error ? error.message : '이력을 확인하지 못했어요. 다시 시도해주세요.');
    } finally {
      busy.current = false;
      if (scope.current === active) setSaving(false);
    }
  };

  const combined = transfer.results.map(result => transfer.saved.find(saved => saved.subject === result.subject) ?? result);
  const first = combined[0];
  const locked = saving || !!transfer.saved.length || !!transfer.unknown.length || !!conflict.length;
  const panel = (
    <section ref={saveArea} aria-label="채점 결과 저장" className="space-y-3 rounded-lg bg-white p-4 shadow sm:p-6">
      <h2 className="text-lg font-bold text-gray-900">{owner ? '내 기록에 저장' : '이 결과를 내 기록에 저장'}</h2>
      {owner ? <>
        <p>{examYearLabel(first.year)} {getExamTypeLabel(first.year, first.examType)} · {labels(combined.map(r => r.subject))}</p>
        <p className="text-sm text-gray-600">{maskedEmail(currentUser?.email)} 계정으로 저장합니다.</p>
        {transfer.saved.length > 0 && <p role="status" className="text-sm text-green-800">{labels(transfer.saved.map(r => r.subject))} 결과를 저장했어요.</p>}
        {failed.length > 0 && <p role="alert" className="text-sm text-red-700">{labels(failed)} 저장을 다시 시도해주세요.</p>}
        {transfer.unknown.length > 0 && <p role="alert" className="text-sm text-red-700">{labels(transfer.unknown)} 저장 응답을 확인하지 못했어요.</p>}
        {conflict.length > 0 && <p role="alert" className="text-sm text-red-700">{labels(conflict)} 기록이 이미 변경되었어요. 성적 분석에서 확인해주세요.</p>}
        <div className="flex flex-wrap gap-3">
          {!conflict.length && <Button disabled={saving} onClick={() => void handleSave(transfer.unknown.length > 0)}>
            {saving ? '저장 확인 중…' : transfer.unknown.length ? '저장 여부 확인하기' : failed.length ? `${labels(failed)} 다시 저장` : '내 기록에 저장'}
          </Button>}
          {conflict.length > 0 && <Button asChild variant="outline"><Link to="/history">기록 보기</Link></Button>}
          <Button disabled={saving} variant="outline" onClick={() => setMessage('이 결과에서 다시 저장할 수 있어요.')}>나중에</Button>
        </div>
      </> : <Button onClick={handleLogin}>로그인하고 이 결과 저장하기</Button>}
      {message && <p role="status" className="text-sm text-blue-900">{message}</p>}
    </section>
  );

  return <ResultPage
    onUpdateAnswers={onUpdateAnswers}
    handoff={{
      results: combined, panel, locked, saving,
      onEdit: results => {
        if (!replace({ ...transfer, results })) setMessage('이 탭에서 수정한 결과를 보관할 수 없어요.');
      },
    }}
  />;
}
