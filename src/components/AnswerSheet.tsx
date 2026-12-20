import { GradingResult } from '../App';
import { useId, useRef, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';

interface AnswerSheetProps {
  subjectLabel: string;
  questionCount: number;
  userAnswers: Record<number, number>;
  onAnswersChange: (answers: Record<number, number>) => void;
  disabled?: boolean;
  result: GradingResult | null;
  correctAnswers?: Record<number, number>;
}

export function AnswerSheet({ subjectLabel, questionCount, userAnswers, onAnswersChange, result, correctAnswers, disabled }: AnswerSheetProps) {
  const inputId = useId();
  const questions = Array.from({ length: questionCount }, (_, i) => i + 1);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [revealedAnswers, setRevealedAnswers] = useState<Set<number>>(new Set());

  const [inputError, setInputError] = useState('');

  useEffect(() => {
    inputRefs.current = inputRefs.current.slice(0, questionCount);
  }, [questionCount]);

  // 결과가 바뀔 때마다 보여진 정답 초기화
  useEffect(() => {
    setRevealedAnswers(new Set());
  }, [result]);

  function focusNext(number: number) {
    const target = inputRefs.current[number - 1];
    target?.focus();
    target?.select();
  }

  function handleInputChange(number: number, input: HTMLInputElement) {
    if (input.validity.badInput || (input.value && !/^[1-5]$/.test(input.value))) {
      setInputError('1부터 5까지 숫자를 입력해주세요.');
      return;
    }
    setInputError('');
    onAnswersChange({ [number]: Number(input.value) });
    if (input.value) focusNext(number + 1);
  }

  function handlePaste(number: number, event: React.ClipboardEvent<HTMLInputElement>) {
    if (result || disabled) return;
    event.preventDefault();
    const digits = event.clipboardData.getData('text').replace(/\s/g, '');
    if (!/^[1-5]+$/.test(digits)) {
      setInputError('1부터 5까지 숫자만 붙여넣을 수 있어요.');
      return;
    }
    if (number + digits.length - 1 > questionCount) {
      setInputError('남은 문항 수를 넘겼어요. 붙여넣을 답안을 확인해주세요.');
      return;
    }
    const entries = [...digits].map((digit, index) => [number + index, Number(digit)] as const);
    const collision = digits.length > 1 && entries.find(([question, answer]) => userAnswers[question] && userAnswers[question] !== answer);
    if (collision) {
      setInputError(`${collision[0]}번에 이미 답이 있어요. 확인 후 다시 붙여넣어 주세요.`);
      return;
    }
    setInputError('');
    onAnswersChange(Object.fromEntries(entries));
    focusNext(number + digits.length);
  }

  const handleKeyDown = (questionNum: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    // 백스페이스 키를 누르고 현재 입력이 비어있으면 이전 입력으로 이동
    if (!result && e.key === 'Backspace' && !userAnswers[questionNum]) {
      if (questionNum > 1) {
        const prevInput = inputRefs.current[questionNum - 2];
        if (prevInput) {
          e.preventDefault();
          prevInput.focus();
        }
      }
    }
  };

  const toggleRevealAnswer = (questionNum: number) => {
    const newRevealed = new Set(revealedAnswers);
    if (newRevealed.has(questionNum)) {
      newRevealed.delete(questionNum);
    } else {
      newRevealed.add(questionNum);
    }
    setRevealedAnswers(newRevealed);
  };

  const isCorrect = (questionNum: number): boolean | null => {
    if (!correctAnswers || !userAnswers[questionNum]) return null;
    return userAnswers[questionNum] === correctAnswers[questionNum];
  };

  const getInputClassName = (questionNum: number): string => {
    const baseClass = "w-full px-3 py-2 border rounded-lg text-center font-semibold";
    const isAnswered = userAnswers[questionNum];
    
    if (!result || !isAnswered) {
      return `${baseClass} border-gray-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500`;
    }

    const correct = isCorrect(questionNum);
    if (correct === true) {
      return `${baseClass} border-green-500 bg-green-50 text-green-900`;
    } else if (correct === false) {
      return `${baseClass} border-red-500 bg-red-50 text-red-900 cursor-pointer hover:bg-red-100`;
    }
    
    return `${baseClass} border-gray-300`;
  };

  const handleCellClick = (questionNum: number) => {
    if (!result) return;
    const correct = isCorrect(questionNum);
    if (correct === false) {
      toggleRevealAnswer(questionNum);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-gray-900">
          답안 입력 (총 {questionCount}문제)
        </h2>
        {result && (
          <div className="flex items-center gap-4 text-sm">
            <div className="flex items-center gap-1">
              <Check className="w-4 h-4 text-green-600" />
              <span className="text-green-600 font-semibold">맞음</span>
            </div>
            <div className="flex items-center gap-1">
              <X className="w-4 h-4 text-red-600" />
              <span className="text-red-600 font-semibold">틀림 (클릭하여 정답 보기)</span>
            </div>
          </div>
        )}
      </div>
      {inputError && <p role="alert" className="mb-3 text-sm text-red-700">{inputError}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
        {questions.map((questionNum) => {
          const correct = isCorrect(questionNum);
          const isRevealed = revealedAnswers.has(questionNum);
          
          return (
            <div
              key={questionNum}
              className="flex items-center gap-2 relative"
            >
              <label htmlFor={inputId + '-' + questionNum} className="font-semibold text-gray-700 min-w-[3rem]">
                {questionNum}.
              </label>
              <div className="relative flex-1">
                <input
                  id={inputId + '-' + questionNum}
                  aria-label={subjectLabel + ' ' + questionNum + '번 답안'}
                  ref={(el) => {
                    inputRefs.current[questionNum - 1] = el;
                  }}
                  type="number"
                  inputMode="numeric"
                  data-answer-number={questionNum}
                  disabled={disabled}
                  min="1"
                  max="5"
                  value={userAnswers[questionNum] || ''}
                  onChange={(e) => handleInputChange(questionNum, e.currentTarget)}
                  onPaste={(e) => handlePaste(questionNum, e)}
                  onKeyDown={(e) => handleKeyDown(questionNum, e)}
                  onClick={() => handleCellClick(questionNum)}
                  className={getInputClassName(questionNum)}
                  placeholder="1-5"
                  readOnly={result !== null}
                />
                {result && correct !== null && (
                  <div className="absolute -right-2 -top-2 bg-white rounded-full">
                    {correct ? (
                      <Check className="w-5 h-5 text-green-600" />
                    ) : (
                      <X className="w-5 h-5 text-red-600" />
                    )}
                  </div>
                )}
                {isRevealed && correctAnswers && (
                  <div className="absolute inset-0 flex items-center justify-center bg-blue-600 text-white font-bold text-lg rounded-lg pointer-events-none">
                    {correctAnswers[questionNum]}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
