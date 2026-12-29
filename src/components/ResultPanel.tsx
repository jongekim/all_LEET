import { GradingResult } from '../App';
import { projectHistoricalFields } from '../../supabase/functions/_shared/user-data-rules/fieldProjection';
import { FieldAnalysis } from './FieldAnalysis';

interface ResultPanelProps {
  result: GradingResult;
  example?: boolean;
  hasConversion?: boolean;
  onQuestionSelect: (question: number) => void;
}

export function ResultPanel({ result, onQuestionSelect, example = false, hasConversion = true }: ResultPanelProps) {
  const projection = projectHistoricalFields(result, example);
  const subjectName = result.subject === 'verbal' ? '언어이해' : '추리논증';
  const correctRate = ((result.correct / result.total) * 100).toFixed(1);
  
  // 2020년 이전 시험 여부 확인
  const yearNum = result.year === '09예비' ? 2009 : parseInt(result.year);
  const isPre2020 = yearNum < 2020;

  return (
    <div className="bg-white rounded-lg shadow p-4 sm:p-6 space-y-6">
      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-4">채점 결과</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-blue-50 rounded-lg p-4">
            <div className="text-sm text-blue-600 font-semibold mb-1">과목</div>
            <div className="text-2xl font-bold text-blue-900">{subjectName}</div>
          </div>
          <div className="bg-green-50 rounded-lg p-4">
            <div className="text-sm text-green-600 font-semibold mb-1">정답 개수</div>
            <div className="text-2xl font-bold text-green-900">
              {result.correct} / {result.total}
            </div>
            <div className="text-sm text-green-700 mt-1">{correctRate}%</div>
          </div>
          {hasConversion && <><div className="bg-purple-50 rounded-lg p-4">
            <div className="text-sm text-purple-600 font-semibold mb-1">표준점수</div>
            <div className="text-2xl font-bold text-purple-900">
              {result.standardScore}
              {isPre2020 && result.adjustedScore && (
                <span className="text-base text-purple-600 ml-1">
                  (보정 {result.adjustedScore})
                </span>
              )}
            </div>
            {isPre2020 && (
              <div className="text-xs text-purple-700 mt-1">
                2020년 이전 시험
              </div>
            )}
          </div>
          <div className="bg-orange-50 rounded-lg p-4">
            <div className="text-sm text-orange-600 font-semibold mb-1">백분위</div>
            <div className="text-2xl font-bold text-orange-900">{result.percentile}</div>
          </div></>}
        </div>
        {!hasConversion && <p className="mt-3 text-sm text-gray-600">이 정답 개수에 해당하는 환산 자료가 없습니다.</p>}
      </div>

      {(projection.status === 'ready' || projection.status === 'example') && <FieldAnalysis result={result} analysis={projection.analysis} onQuestionSelect={onQuestionSelect} />}
    </div>
  );
}
