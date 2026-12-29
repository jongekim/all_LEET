import { useState, type ReactNode } from 'react';
import { ChevronDown, ClipboardList } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';

const reviewTitle = '정답•정답률•표준점수•백분위';

export function PastExamReview({ children, onOpen, disabled = false }: { children: ReactNode; onOpen?: () => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <Collapsible disabled={disabled} open={!disabled && open} onOpenChange={next => { setOpen(next); if (next) onOpen?.(); }}>
      <CollapsibleTrigger
        className="past-exam-review-trigger past-exam-panel"
        aria-label={`${reviewTitle} ${open ? '접기' : '보기'}`}
      >
        <span className="past-exam-file-icon past-exam-review-icon"><ClipboardList size={22} aria-hidden="true" /></span>
        <span className="past-exam-review-description">
          <span className="text-lg font-bold text-gray-900">{reviewTitle}</span>
          <span className="text-sm text-gray-600">{disabled ? '시험을 종료하면 정답표를 열 수 있어요.' : open ? '다시 누르면 두 표가 접힙니다.' : '문제를 푼 뒤 눌러서 확인하세요.'}</span>
        </span>
        <span className="past-exam-review-action">{open ? '접기' : '보기'}<ChevronDown className="past-exam-review-chevron" size={18} aria-hidden="true" /></span>
      </CollapsibleTrigger>
      {/* 접힌 표도 HTML에 보관한다. 기본 화면·접근성·보기/접기 동작은 유지한다. */}
      <CollapsibleContent forceMount hidden={disabled || !open} className="past-exam-review-content space-y-6">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
