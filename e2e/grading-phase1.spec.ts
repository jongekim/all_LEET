import { expect, test, type BrowserContext, type Page } from '@playwright/test';

type Saved = { subject: 'verbal' | 'reasoning'; timestamp: number; groupTimestamp: number; userAnswers: Record<number, number> };
const owner = 'grading-phase1-test-user';

async function mockServices(context: BrowserContext, mode: 'partial' | 'lost' | 'success' | 'unconfirmed' = 'success') {
  const records: Saved[] = [];
  const requests: Saved[] = [];
  const user = { id: owner, email: 'sample@example.test', email_confirmed_at: '2026-01-01', aud: 'authenticated', app_metadata: {}, user_metadata: {} };
  await context.route('https://*.supabase.co/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/auth/v1/token') {
      await route.fulfill({ json: { user, access_token: 'phase1-test-token', refresh_token: 'phase1-test-refresh', expires_in: 3600, token_type: 'bearer' } });
    } else if (url.pathname === '/auth/v1/signup') {
      await route.fulfill({ json: { ...user, email_confirmed_at: null } });
    } else if (url.pathname === '/auth/v1/user') {
      await route.fulfill({ json: user });
    } else if (url.pathname.endsWith('/rpc/current_user_is_admin')) {
      await route.fulfill({ json: false });
    } else if (url.pathname.endsWith('/history/' + owner)) {
      if (request.method() === 'GET') {
        await route.fulfill({ json: { success: true, data: records } });
        return;
      }
      expect(request.method()).toBe('POST');
      expect(request.headers().authorization).toBe('Bearer phase1-test-token');
      const body = request.postDataJSON() as Saved;
      requests.push(body);
      if (mode === 'partial' && body.subject === 'reasoning' && requests.length === 2) {
        await route.fulfill({ status: 503, json: { success: false, code: 'AUTH_UNAVAILABLE' } });
        return;
      }
      if (mode !== 'unconfirmed') records.push({ ...body, timestamp: 100 + records.length, round: 1 } as Saved);
      if (mode === 'lost' || mode === 'unconfirmed') await route.abort('failed');
      else await route.fulfill({ json: { success: true, data: records[records.length - 1] } });
    } else if (url.pathname.includes('/make-server-cd835c22/')) {
      expect(request.method()).toBe('GET');
      await route.fulfill({ json: { success: true, data: [] } });
    } else {
      await route.fulfill({ json: [] });
    }
  });
  return { records, requests };
}

const answer = (page: Page, name: string, n: number) => page.getByRole('spinbutton', { name: `${name} ${n}번 답안`, exact: true });
const grade = (page: Page) => page.getByRole('main').getByRole('button', { name: '채점하기', exact: true });
const save = (page: Page) => page.getByRole('button', { name: '내 기록에 저장', exact: true });
const loginFromResult = (page: Page) => page.getByRole('button', { name: '로그인하고 이 결과 저장하기', exact: true });

async function login(page: Page) {
  await page.locator('input[type="text"]').first().fill('sample');
  await page.locator('input[type="password"]').fill('fixture-only');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/result\?save=guest$/);
  await expect(save(page)).toBeEnabled();
}

async function guestResult(page: Page, both = false) {
  await page.goto('/');
  await answer(page, '언어이해', 1).fill('3');
  if (both) await answer(page, '추리논증', 1).fill('5');
  await grade(page).click();
  await expect(loginFromResult(page)).toBeVisible();
  await loginFromResult(page).click();
}

async function paste(page: Page, n: number, value: string) {
  await answer(page, '추리논증', n).evaluate((element, text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
  }, value);
}

test('비회원 시험 모드 결과는 로그인 후 확인을 거쳐 한 번 저장한다', async ({ page, context }) => {
  const { requests } = await mockServices(context);
  await page.goto('/exam?year=2026&subject=verbal&type=odd');
  for (const name of ['OMR 준비', '시험 시작', '1번 4번 선지', '시험 종료', '종료 후 채점']) {
    await page.getByRole('button', { name, exact: true }).click();
  }
  await loginFromResult(page).click();
  await login(page);
  expect(requests).toHaveLength(0);
  await save(page).click();
  await expect(page.getByText('채점 결과를 저장했어요.')).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ year: '2026', subject: 'verbal', examType: 'odd', userAnswers: { 1: 4 } });
});

test('학년도와 문형별 복원, 기출 연결, 붙여넣기, 미입력 이동, 한 과목 채점', async ({ page, context }) => {
  await mockServices(context);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.getByLabel('시험 학년도').selectOption('2025');
  const even = page.getByRole('button', { name: '짝수형', exact: true });
  await even.click();
  await answer(page, '언어이해', 1).fill('4');
  await even.click();
  await expect(answer(page, '언어이해', 1)).toHaveValue('4');
  await page.reload();
  await expect(answer(page, '언어이해', 1)).toHaveValue('4');
  await expect(page.getByText(/짝수형 답안을 불러왔어요/)).toBeVisible();
  await page.getByLabel('시험 학년도').selectOption('2027');
  await expect(answer(page, '언어이해', 1)).toHaveValue('4');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await page.getByLabel('시험 학년도').selectOption('2025');
  await expect(even).toHaveAttribute('aria-pressed', 'true');
  await expect(answer(page, '언어이해', 1)).toHaveValue('4');
  await page.goto('/past-exams?year=2025&subject=reasoning&type=even');
  await page.getByRole('link', { name: '추리논증 채점하기' }).click();
  await expect(page.getByRole('heading', { name: '추리논증', exact: true })).toBeFocused();
  await expect(page.getByText(/언어이해 1문항도 입력되어 함께 채점됩니다/)).toBeVisible();
  await expect(answer(page, '언어이해', 1)).toHaveValue('4');
  await page.goBack();
  await expect(page).toHaveURL(/past-exams\?year=2025&subject=reasoning&type=even/);
  await page.getByRole('link', { name: '추리논증 채점하기' }).click();
  // 합성 paste 이벤트는 비활성 입력에도 전달되므로 기출 선택과 초안 복구 완료를 먼저 확인한다.
  await expect(page.getByRole('heading', { name: '추리논증', exact: true })).toBeFocused();
  await expect(answer(page, '추리논증', 1)).toBeEnabled();
  await paste(page, 1, '3 1\n5');
  await expect(answer(page, '추리논증', 3)).toHaveValue('5');
  await paste(page, 2, '555');
  await expect(page.getByRole('alert')).toContainText('2번에 이미 답이');
  await expect(answer(page, '추리논증', 2)).toHaveValue('1');
  await expect(answer(page, '추리논증', 4)).toBeEmpty();
  await paste(page, 40, '51');
  await expect(page.getByRole('alert')).toContainText('남은 문항 수');
  await page.getByRole('button', { name: /추리논증 37문항 미입력/ }).last().click();
  await expect(answer(page, '추리논증', 4)).toBeFocused();
  await answer(page, '언어이해', 1).fill('');
  await grade(page).click();
  await expect(page.getByRole('heading', { name: /추리논증.*입력한 답안/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /언어이해.*입력한 답안/ })).toHaveCount(0);
  await page.getByRole('button', { name: '새로운 시험 채점하기' }).click();
  await expect(answer(page, '추리논증', 1)).toBeEmpty();
});

test('선택한 조합만 초기화하고 취소하면 유지한다', async ({ page, context }) => {
  await mockServices(context);
  await page.goto('/');
  await answer(page, '언어이해', 1).fill('2');
  await page.goto('/past-exams?year=2025&subject=verbal&type=odd');
  await page.getByRole('link', { name: '언어이해 채점하기' }).click();
  await expect(answer(page, '언어이해', 1)).toBeEmpty();
  await answer(page, '언어이해', 1).fill('5');
  const reset = page.getByRole('button', { name: '전체 초기화' });
  page.once('dialog', dialog => dialog.dismiss());
  await reset.click();
  await expect(answer(page, '언어이해', 1)).toHaveValue('5');
  page.once('dialog', async dialog => {
    expect(dialog.message()).toContain('2025학년도 홀수형 두 과목');
    await dialog.accept();
  });
  await reset.click();
  await expect(answer(page, '언어이해', 1)).toBeEmpty();
  await page.getByLabel('시험 학년도').selectOption('2027');
  await expect(answer(page, '언어이해', 1)).toHaveValue('2');
});

test('회원가입 화면을 경유해 로그인하고 실패한 과목만 다시 저장한다', async ({ page, context }) => {
  const { requests, records } = await mockServices(context, 'partial');
  await guestResult(page, true);
  await page.getByRole('button', { name: '회원가입', exact: true }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole('link', { name: '채점 결과로 돌아가기' })).toBeVisible();
  await page.getByPlaceholder('your', { exact: true }).fill('sample');
  await page.locator('input[type=password]').first().fill('fixture-only');
  await page.locator('input[type=password]').last().fill('fixture-only');
  await page.getByPlaceholder('홍길동').fill('테스트');
  await page.locator('input[type=date]').fill('1999-01-01');
  await page.locator('select').last().selectOption('서울대학교');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '약관에 동의하고 가입하기' }).click();
  await expect(page.getByText(/인증을 마치면 이 탭으로 돌아와 로그인해주세요/)).toBeVisible();
  await page.getByRole('button', { name: '로그인 페이지로 이동' }).click();
  await login(page);
  expect(requests).toHaveLength(0);
  await expect(page.getByText('s***@example.test 계정으로 저장합니다.')).toBeVisible();
  await save(page).click();
  await expect(page.getByText('언어이해 결과를 저장했어요.')).toBeVisible();
  await page.getByRole('button', { name: '추리논증 다시 저장' }).click();
  await expect(page.getByText('채점 결과를 저장했어요.', {exact:true})).toBeVisible();
  expect(requests.map(result => result.subject)).toEqual(['verbal', 'reasoning', 'reasoning']);
  expect(records).toHaveLength(2);
  expect(records[0].groupTimestamp).toBe(records[1].groupTimestamp);
  await page.getByRole('button', { name: '기록 보기' }).click();
  await expect(page).toHaveURL(/\/history$/);
});

test('응답 유실 뒤 조회로만 확인하고 재전송하지 않는다', async ({ page, context }) => {
  const { requests } = await mockServices(context, 'lost');
  await guestResult(page);
  await login(page);
  await save(page).click();
  await page.getByRole('button', { name: '저장 여부 확인하기' }).click();
  await expect(page.getByText('채점 결과를 저장했어요.', {exact:true})).toBeVisible();
  expect(requests).toHaveLength(1);
});

test('복제된 두 탭의 동시 저장을 한 요청으로 처리한다', async ({ page, context }) => {
  const { requests } = await mockServices(context);
  await guestResult(page);
  await login(page);
  const transfer = await page.evaluate(() => sessionStorage.getItem('all-leet:guest-grading:v1'));
  const copy = await context.newPage();
  await copy.addInitScript(value => sessionStorage.setItem('all-leet:guest-grading:v1', value!), transfer);
  await copy.goto('/result?save=guest');
  await expect(save(copy)).toBeEnabled();
  await Promise.all([save(page).click(), save(copy).click()]);
  for (const tab of [page, copy]) await expect(tab.getByText('채점 결과를 저장했어요.', {exact:true})).toBeVisible();
  expect(requests).toHaveLength(1);
});

test('보관 기간이 지난 결과는 저장 요청 없이 안내한다', async ({ page, context }) => {
  const { requests } = await mockServices(context);
  await guestResult(page);
  await page.evaluate(() => {
    const key = 'all-leet:guest-grading:v1';
    const data = JSON.parse(sessionStorage.getItem(key)!);
    sessionStorage.setItem(key, JSON.stringify({ ...data, expiresAt: Date.now() - 1 }));
  });
  await page.getByRole('link', { name: '채점 결과로 돌아가기' }).click();
  await expect(page.getByText(/결과의 보관 시간이 지났거나/)).toBeVisible();
  expect(requests).toHaveLength(0);
});

test('이력에 아직 없는 미확인 저장 요청을 새로고침 후에도 재전송하지 않는다', async ({ page, context }) => {
  const { requests } = await mockServices(context, 'unconfirmed');
  await guestResult(page);
  await login(page);
  await save(page).click();
  const check = page.getByRole('button', { name: '저장 여부 확인하기' });
  await expect(check).toBeVisible();
  await page.reload();
  await check.click();
  await expect(page.getByText('아직 저장 여부를 확인하지 못했어요. 잠시 후 다시 확인해주세요.')).toBeVisible();
  expect(requests).toHaveLength(1);
});

test('선택 변경 시 두 과목 답안을 그대로 옮기고 새 선택의 채점 기준을 사용한다', async ({ page, context }) => {
  const { requests } = await mockServices(context);
  await page.goto('/');
  const year = page.getByLabel('시험 학년도');
  const first = answer(page, '언어이해', 1);
  const last = answer(page, '추리논증', 40);
  await first.fill('3');
  await last.fill('5');
  await year.selectOption('2025');
  await page.getByRole('button', { name: '짝수형', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(first).toHaveValue('3');
  await expect(last).toHaveValue('5');
  await page.reload();
  await expect(year).toHaveValue('2025');
  await expect(last).toHaveValue('5');
  await expect(page.getByRole('button', { name: '짝수형', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await grade(page).click();
  await expect(page.getByText(/2025학년도 - 짝수형/)).toBeVisible();
  await page.getByRole('button', { name: '새로운 시험 채점하기' }).click();
  await year.selectOption('2027');
  await expect(first).toBeEmpty();
  await expect(last).toBeEmpty();
  expect(requests).toHaveLength(0);
});

test('다른 입력본이 있어도 확인창 없이 현재 답안을 우선한다', async ({ page, context }) => {
  await mockServices(context);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const year = page.getByLabel('시험 학년도');
  const first = answer(page, '언어이해', 1);
  await first.fill('2');
  await page.goto('/past-exams?year=2025&subject=verbal&type=odd');
  await page.getByRole('link', { name: '언어이해 채점하기' }).click();
  await first.fill('5');
  await year.selectOption('2027');
  await expect(year).toHaveValue('2027');
  await expect(first).toHaveValue('5');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await page.reload();
  await expect(first).toHaveValue('5');
});

test('문항이 줄어도 확인창 없이 옮기고 원래 입력본을 보관한다', async ({ page, context }) => {
  await mockServices(context);
  await page.goto('/');
  const year = page.getByLabel('시험 학년도');
  const first = answer(page, '추리논증', 1);
  const last = answer(page, '추리논증', 40);
  await first.fill('2');
  await last.fill('5');
  await year.selectOption('2018');
  await expect(year).toHaveValue('2018');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(first).toHaveValue('2');
  await expect(last).toHaveCount(0);
  await page.reload();
  await expect(year).toHaveValue('2018');
  await page.goto('/past-exams?year=2027&subject=reasoning&type=odd');
  await page.getByRole('link', { name: '추리논증 채점하기' }).click();
  await expect(last).toHaveValue('5');
});

test('과목 제목 옆에 문항 수와 입력 수를 흰 바탕에 표시하고 첫 빈칸으로 이동한다', async ({ page, context }) => {
  await mockServices(context);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const total = page.getByText('40문항', { exact: true });
  await expect(total).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(total).toHaveCSS('font-weight', '600');
  await answer(page, '추리논증', 1).fill('1');
  const count = page.getByText('1/40 입력', { exact: true });
  await expect(count).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await count.click();
  await expect(answer(page, '추리논증', 2)).toBeFocused();
});
