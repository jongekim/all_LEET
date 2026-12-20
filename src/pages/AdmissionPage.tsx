import { PageBackButton } from '../components/PageBackButton';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GraduationCap, Calculator } from 'lucide-react';
import { analyzeLawSchools } from '../utils/lawschool';
import { usageAnalytics } from '../utils/usageAnalytics';
import { analyticsId } from '../utils/analyticsId';
import { useAuth } from '../contexts/AuthContext';
import { persistAdmissionExecution } from '../utils/admissionPersistence';
import { cacheAdmissionResult, type AdmissionResult } from '../utils/admissionResult';
import { consumeGuestAdmission } from '../utils/guestAdmissionQuota';

export function AdmissionPage() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [leet, setLeet] = useState<string>('');
  const [gpa, setGpa] = useState<string>('');
  const [leetError, setLeetError] = useState<string>('');
  const [gpaError, setGpaError] = useState<string>('');
  const [guestStatus, setGuestStatus] = useState<'idle' | 'checking' | 'limited' | 'error'>('idle');

  const handleIntegerInputChange = (
    nextValue: string,
    setValue: (v: string) => void,
    setError: (v: string) => void
  ) => {
    if (nextValue === '') {
      setValue('');
      setError('');
      return;
    }

    // Only allow integer digits. If user tries decimal or other numeric formats, show guidance.
    if (/^\d+$/.test(nextValue)) {
      setValue(nextValue);
      setError('');
      return;
    }

    // If it's not digits (e.g. "120.5"), do not accept it.
    setError('정수만 입력 가능합니다.');
  };

  const handleAnalyze = async () => {
    const leetNum = Number.parseInt(leet, 10);
    const gpaNum = Number.parseInt(gpa, 10);

    if (!leet || !gpa) {
      alert('모든 점수를 입력해주세요.');
      return;
    }

    if (!Number.isInteger(leetNum) || !Number.isInteger(gpaNum)) {
      alert('점수는 정수만 입력해주세요.');
      return;
    }

    if (isNaN(leetNum) || leetNum < 0 || leetNum > 200) {
      alert('LEET 점수는 0-200 사이의 값을 입력해주세요.');
      return;
    }

    if (isNaN(gpaNum) || gpaNum < 0 || gpaNum > 100) {
      alert('학점은 0-100 사이의 값을 입력해주세요.');
      return;
    }

    if (!currentUser) {
      setGuestStatus('checking');
      try {
        if (!(await consumeGuestAdmission())) {
          setGuestStatus('limited');
          return;
        }
      } catch (error) {
        console.error('비회원 지원 분석 이용 횟수를 확인하지 못했습니다.', error);
        setGuestStatus('error');
        return;
      }
    }

    const result: AdmissionResult = {
      owner: currentUser?.id ?? null,
      analyses: analyzeLawSchools(leetNum, gpaNum),
      input: { leet: leetNum, gpa: gpaNum },
    };
    const executionId = analyticsId();
    usageAnalytics().track('admission_completed', 'admission', { target_type: 'admission', target_id: executionId });
    if (currentUser) void persistAdmissionExecution(currentUser.id, executionId, result.input);

    cacheAdmissionResult(result);
    navigate('/admission-result', { state: result });
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">로스쿨 지원 가능성 분석</h1>
              <p className="text-sm text-gray-600 mt-1">나의 점수로 지원 가능한 로스쿨을 확인하세요</p>
            </div>
            <PageBackButton />
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="bg-gradient-to-r from-blue-600 to-purple-600 rounded-lg shadow-lg p-6 text-white">
          <div className="flex items-center gap-3 mb-3">
            <GraduationCap className="w-8 h-8" />
            <h2 className="text-xl font-bold">점수 입력</h2>
          </div>
          <p className="text-sm text-blue-100">
            LEET 점수와 학점(GPA)을 입력하면 25개 로스쿨의 합격 가능성을 분석해드립니다.
          </p>
        </div>

        <div className="bg-white rounded-lg shadow p-6 space-y-6">
          {/* LEET 점수 */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              LEET 표준점수 (언어이해 + 추리논증)
            </label>
            <div className="relative">
              <input
                type="text"
                value={leet}
                onChange={(e) => handleIntegerInputChange(e.target.value, setLeet, setLeetError)}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="예: 120"
                inputMode="numeric"
                pattern="[0-9]*"
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">
                / 200
              </div>
            </div>
            {leetError ? (
              <p className="text-xs text-red-600 mt-1">{leetError}</p>
            ) : (
              <p className="text-xs text-gray-500 mt-1">
                언어이해와 추리논증 표준점수의 합계를 입력하세요.
              </p>
            )}
          </div>

          {/* GPA */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              학점 (100점 만점)
            </label>
            <div className="relative">
              <input
                type="text"
                value={gpa}
                onChange={(e) => handleIntegerInputChange(e.target.value, setGpa, setGpaError)}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="예: 95"
                inputMode="numeric"
                pattern="[0-9]*"
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">
                / 100
              </div>
            </div>
            {gpaError ? (
              <p className="text-xs text-red-600 mt-1">{gpaError}</p>
            ) : (
              <p className="text-xs text-gray-500 mt-1">100점 만점 기준으로 입력하세요.</p>
            )}
          </div>

          {/* 분석 버튼 */}
          <button
            onClick={handleAnalyze}
            disabled={guestStatus === 'checking'}
            className="w-full bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white font-semibold py-4 px-6 rounded-lg transition-all flex items-center justify-center gap-2"
          >
            <Calculator className="w-5 h-5" />
            합격 가능성 분석하기
          </button>
          {!currentUser && guestStatus === 'limited' && (
            <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4 text-sm text-yellow-900">
              <p role="alert">비회원은 하루 3회까지 분석할 수 있습니다. 회원가입 후 로그인하면 무제한으로 이용할 수 있습니다.</p>
              <Link to="/signup" className="mt-2 inline-block font-semibold underline">회원가입</Link>
            </div>
          )}
          {!currentUser && guestStatus === 'error' && (
            <p role="alert" className="text-sm text-red-600">이용 횟수를 확인하지 못했습니다. 다시 시도해 주세요.</p>
          )}
        </div>

        {/* 안내 사항 */}
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-yellow-900 mb-2">📌 안내사항</h3>
          <ul className="text-xs text-yellow-800 space-y-1">
            <li>• 본 서비스는 표준점수와 GPA만을 반영합니다. 백분위 반영 대학, 환산식이 복잡한 대학, 정성요소의 영향이 큰 대학에서는 결과가 다를 수 있습니다.</li>
            <li>• 분석 결과는 최근 입시 데이터를 기반으로 한 예측이며, 실제 합격을 보장하지 않습니다.</li>
            <li>• 본 서비스는 간단히 본인의 위치를 파악할 수 있도록 제공해주는 서비스 입니다. 단순 참고 또는 동기 부여 용도로만 활용하시길 바랍니다.</li>
            <li>• 각 로스쿨의 커트라인은 매년 변동될 수 있습니다.</li>
            <li>• 로스쿨 입시는 정성 요소 등 여러 요인에 의해 크게 영향 받습니다. 본 내용은 단순 참고용으로만 사용하시기 바랍니다.</li>
            <li>• 본 서비스는 표준점수와 GPA를 반영하여 제공합니다. 백분위나 기타 환산식의 영향이 있으므로 자세한 내용은 각 학교의 모집 요강을 확인하시기 바랍니다.</li>
          </ul>
        </div>
      </main>
    </div>
  );
}
