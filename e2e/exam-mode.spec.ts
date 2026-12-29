import { expect, test, type Page } from '@playwright/test';
import type { GradingResult } from '../src/App';
import { editedResult } from '../supabase/functions/_shared/user-data-rules/answerEdit';

async function mockApp(page: Page, signedIn = false, loseResponse = false) {
  const writes: GradingResult[] = [];
  if (signedIn) await page.addInitScript(() => {
    if (sessionStorage.getItem('exam-test-auth-initialized')) return;
    sessionStorage.setItem('exam-test-auth-initialized', '1');
    localStorage.setItem('sb-jkxxtyaanyhmjbdtybkp-auth-token', JSON.stringify({
      access_token: 'exam-test-token', refresh_token: 'exam-test-refresh', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'exam-test-user', email: 'exam@example.test', user_metadata: {}, app_metadata: {}, aud: 'authenticated' },
    }));
  });
  await page.addInitScript(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: false });
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      value: async () => { throw new Error('Fullscreen unavailable in this test'); },
    });
  });
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.continue();
    if (/\/functions\/v1\/make-server-cd835c22\/history\/[^/]+$/.test(url.pathname)) {
      if (request.method() === 'POST') {
        const body = request.postDataJSON();
        const record = { ...body, timestamp: Date.now() + 1000, round: 3 };
        writes.push(record);
        if (loseResponse) return route.abort('failed');
        return route.fulfill({ json: { success: true, data: record } });
      }
      return route.fulfill({ json: { success: true, data: writes } });
    }
    if (request.method() === 'PUT' && url.pathname.endsWith('/history/exam-test-user/' + writes[0]?.timestamp)) {
      const { expected, userAnswers } = request.postDataJSON();
      expect(expected).toEqual(writes[0]);
      writes[0] = editedResult(writes[0], userAnswers);
      return route.fulfill({ json: { success: true, data: writes[0] } });
    }
    if (url.pathname.endsWith('/exam_schedule')) {
      return route.fulfill({ json: [{ key: 'leet', exam_date: '2027-07-18', display_template: 'LEET {dday}', revision: 1, updated_at: '2026-10-04T00:00:00Z' }] });
    }
    return route.fulfill({ json: url.pathname.endsWith('/rpc/current_user_is_admin') ? false : [] });
  });
  return writes;
}

test('메인에서 시험 설정을 열고 작은 화면에서 준비와 중단, 재응시를 거쳐 자동 채점한다', async ({ page }) => {
  await mockApp(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install();
  await page.goto('/');
  await page.getByPlaceholder('1-5').first().fill('4');
  await page.getByRole('link', { name: /시험 모드.*시험 설정/ }).click();
  await expect(page).toHaveURL('/exam');
  await expect(page.locator('#year')).toHaveValue('2027');
  await expect(page.locator('#formField')).toBeHidden();
  await expect(page.getByRole('navigation', { name: '주요 페이지 이동' })).toBeHidden();
  await page.locator('#delta').fill('-59');
  await page.locator('#ten').check();
  await page.locator('#five').check();
  await page.getByRole('button', { name: '전자시계' }).click();
  await page.getByRole('button', { name: '지난 시간' }).click();
  await expect(page.getByRole('button', { name: '지난 시간' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'OMR 준비' }).click();
  await expect(page.locator('#stage')).toHaveClass(/turn/);
  await expect(page.locator('#types')).toBeHidden();
  await page.getByRole('textbox', { name: '성명' }).fill('테스트 응시자');
  await page.getByRole('textbox', { name: '수험번호' }).fill('0123456');
  await page.getByRole('button', { name: '필적 확대' }).click();
  await expect(page.getByRole('dialog', { name: '필적 작성' })).toBeVisible();
  await page.getByRole('button', { name: '완료', exact: true }).click();
  const mark = page.getByRole('button', { name: '1번 1번 선지', exact: true });
  await mark.click();
  await expect(page.locator('#inputToast')).toContainText('먼저');
  await page.clock.fastForward(60_000);
  await expect(page.locator('#digital')).toHaveText('00:00:00');
  await page.getByRole('button', { name: '시험 시작', exact: true }).click();
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await mark.click();
  await page.getByRole('button', { name: '일시정지', exact: true }).click();
  await mark.click();
  await expect(page.locator('#inputToast')).toContainText('일시정지를 해제해');
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  const stayed = await page.locator('#digital').textContent();
  await page.clock.fastForward(60_000);
  await expect(page.locator('#digital')).toHaveText(stayed!);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '나가기', exact: true }).click();
  await expect(page.getByPlaceholder('1-5').first()).toHaveValue('4');
  await page.getByRole('link', { name: /이어서 응시.*일시정지/ }).click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('textbox', { name: '성명' })).toHaveValue('');
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('0123456');
  await page.getByRole('button', { name: '일시정지 해제' }).click();
  await page.clock.fastForward(60_050);
  await expect(page.locator('#flash')).toContainText('종료 10분 전');
  await page.clock.fastForward(300_000);
  await expect(page.locator('#flash')).toContainText('종료 5분 전');
  await page.clock.fastForward(300_000);
  await expect(page).toHaveURL('/result');
  await expect(page.getByRole('region', { name: '응시 정보' })).toContainText('시간 만료');
  await expect(page.getByRole('button', { name: '로그인하고 이 결과 저장하기' })).toBeVisible();
  await page.getByRole('button', { name: '추리논증 설정' }).click();
  await expect(page.locator('#subject')).toHaveValue('reasoning');
  await expect(page.locator('#info')).toContainText('125분');
});

test('기출 짝수형을 적용하고 종료한 결과는 회원이 선택했을 때만 저장한다', async ({ page }) => {
  const writes = await mockApp(page, true);
  await page.goto('/past-exams?year=2026&subject=verbal&type=even');
  await page.getByRole('link', { name: '시험 모드', exact: true }).click();
  await expect(page.locator('#selectionLabel')).toHaveText('2026학년도 · 언어이해 · 짝수형');
  await expect(page.locator('#formField')).toBeHidden();
  await page.locator('#delta').fill('-5');
  await expect(page.locator('#caption')).toHaveText('09:05 → 10:10 종료');
  await page.getByRole('button', { name: 'OMR 준비' }).click();
  await expect(page.locator('#types')).toHaveAttribute('aria-label', '설정 문형 짝수형 · 자동 표기');
  await expect(page.locator('.seal')).toHaveCount(2);
  await page.getByRole('button', { name: '시험 시작', exact: true }).click();
  await page.getByRole('button', { name: '1번 2번 선지', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: '1번 2번 선지', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '시험 종료', exact: true }).click();
  await page.getByRole('button', { name: '종료 후 채점', exact: true }).click();
  await expect(page).toHaveURL('/result');
  await expect(page.getByRole('region', { name: '응시 정보' })).toContainText('설정 65분');
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: '내 기록에 저장', exact: true }).click();
  await expect(page.getByText('채점 결과를 저장했어요.')).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ year: '2026', subject: 'verbal', examType: 'even', userAnswers: { 1: 2 } });
  await page.getByRole('button', { name: '기출문제로 돌아가기' }).click();
  await expect(page).toHaveURL('/past-exams?year=2026&subject=verbal&type=even');
});

test('응시 화면 밖에서 마감된 시험은 결과로 열고 전체 미응답은 저장하지 않는다', async ({ page }) => {
  const writes = await mockApp(page);
  await page.clock.install();
  await page.goto('/past-exams?year=09%EC%98%88%EB%B9%84&subject=reasoning&type=odd');
  await page.setViewportSize({ width: 320, height: 800 });
  for (const name of [/PDF 열기/, /HWP 다운로드/, /^시험 모드$/, /^추리논증 채점하기$/]) {
    await page.getByRole('link', { name }).click({ trial: true });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('link', { name: '시험 모드', exact: true }).click();
  await page.locator('#delta').fill('-119');
  await page.getByRole('button', { name: 'OMR 준비' }).click();
  await expect(page.locator('[data-q]')).toHaveCount(200);
  await page.getByRole('button', { name: '시험 시작', exact: true }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '나가기', exact: true }).click();
  await expect(page.getByRole('link', { name: '이어서 응시', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /정답.*백분위 보기/ })).toBeDisabled();
  await page.clock.fastForward(60_100);
  await page.goto('/');
  await page.getByRole('link', { name: /결과 보기.*시간 만료/ }).click();
  await expect(page).toHaveURL('/result');
  await expect(page.getByText('0 / 40', { exact: true })).toBeVisible();
  await expect(page.getByText('이 정답 개수에 해당하는 환산 자료가 없습니다.')).toBeVisible();
  await expect(page.getByRole('button', { name: /로그인하고 이 결과 저장하기/ })).toHaveCount(0);
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: '기출문제로 돌아가기' }).click();
  await expect(page.getByRole('button', { name: /정답.*백분위 보기/ })).toBeEnabled();
});

test('응답이 유실된 저장을 재전송 없이 확인하고 수정된 3회독 결과를 다시 연다', async ({ page }) => {
  const writes = await mockApp(page, true, true);
  await page.goto('/exam?year=2026&subject=verbal&type=odd');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('OMR 준비').click();
  await button('시험 시작').click();
  await button('1번 3번 선지').click();
  await button('시험 종료').click();
  await button('종료 후 채점').click();
  await button('내 기록에 저장').click();
  await button('저장 기록 확인').click();
  await expect(page.getByText('채점 결과를 저장했어요.')).toBeVisible();
  const edit = async (from: number, to: number) => {
    await button('답안 수정').click();
    await button(`1번 입력 답안 ${from}, 답안 수정`).click();
    await button(`1번 ${to}번 선지 선택`).click();
    await button('수정 반영').click();
    await expect(button('답안 수정')).toBeEnabled();
    expect(writes[0]).toMatchObject({ round: 3, userAnswers: { 1: to } });
  };
  await edit(3, 4);
  await page.goto('/');
  await page.getByRole('link', { name: /결과 보기.*채점 완료/ }).click();
  await expect(page.getByText('1 / 30', { exact: true })).toBeVisible();
  await expect(button('내 기록에 저장')).toHaveCount(0);
  await edit(4, 2);
  expect(writes).toHaveLength(1);
});

test('잘못된 설정 주소는 시험을 다시 선택한 뒤에만 준비할 수 있다', async ({ page }) => {
  await mockApp(page);
  await page.goto('/exam?subject=unknown');
  const prepare = page.getByRole('button', { name: 'OMR 준비' });
  await expect(prepare).toBeDisabled();
  await page.locator('#year').selectOption('2026');
  await expect(prepare).toBeEnabled();
});

test('로그아웃한 뒤에는 이전 회원의 시험을 이어서 열 수 없다', async ({ page }) => {
  await mockApp(page, true);
  await page.goto('/exam');
  await page.getByRole('button', { name: 'OMR 준비' }).click();
  await page.getByRole('button', { name: '시험 시작', exact: true }).click();
  await page.getByRole('button', { name: '1번 2번 선지', exact: true }).click();
  await page.evaluate(() => localStorage.removeItem('sb-jkxxtyaanyhmjbdtybkp-auth-token'));
  await page.goto('/exam?resume=1');
  await expect(page.getByRole('button', { name: 'OMR 준비' })).toBeVisible();
  await expect(page.locator('#stage')).toBeHidden();
});
