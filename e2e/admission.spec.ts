import { expect, test, type Page } from '@playwright/test';

const analyze = (page: Page) => page.getByRole('button', { name: '합격 가능성 분석하기' });
const resultHeading = (page: Page) => page.getByRole('heading', { name: '합격 가능성 분석 결과' });

async function fillScores(page: Page) {
  await page.getByPlaceholder('예: 120').fill('130');
  await page.getByPlaceholder('예: 95').fill('97');
}

test('비회원은 여러 탭에서 하루 3회까지 분석하고 초과 시 회원가입 안내를 받는다', async ({ page, context }) => {
  test.setTimeout(60_000);
  const writes: string[] = [];
  await context.route('https://*.supabase.co/**', route => {
    if (route.request().url().includes('/admission-history/')) writes.push(route.request().url());
    return route.fulfill({ json: [] });
  });
  const beforeMidnight = new Date('2026-12-20T14:59:59Z');
  await page.clock.setFixedTime(beforeMidnight);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('region', { name: '기능 바로가기' }).getByRole('link', { name: /로스쿨 지원 가능성 분석/ }).click();
  await expect(page).toHaveURL('/admission');

  const validation = page.waitForEvent('dialog').then(async dialog => {
    expect(dialog.message()).toBe('모든 점수를 입력해주세요.');
    await dialog.accept();
  });
  await Promise.all([validation, analyze(page).click()]);

  for (let attempt = 0; attempt < 2; attempt++) {
    await fillScores(page);
    await analyze(page).click();
    await expect(resultHeading(page)).toBeVisible();
    if (attempt === 0) {
      await page.goto('/admission-result', { waitUntil: 'domcontentloaded' });
      await expect(resultHeading(page)).toBeVisible();
    }
    await page.getByRole('button', { name: '다른 점수로 다시 분석하기' }).click();
  }

  const otherTab = await context.newPage();
  await otherTab.clock.setFixedTime(beforeMidnight);
  await otherTab.goto('/admission', { waitUntil: 'domcontentloaded' });
  await Promise.all([fillScores(page), fillScores(otherTab)]);
  await Promise.all([analyze(page).click(), analyze(otherTab).click()]);
  const tabs = [page, otherTab];
  await expect.poll(() => tabs.filter(tab => tab.url().endsWith('/admission-result')).length).toBe(1);
  const limitedTab = tabs.find(tab => tab.url().endsWith('/admission'))!;
  await expect(limitedTab.getByRole('alert')).toContainText('회원가입 후 로그인하면 무제한');
  await expect(limitedTab.getByPlaceholder('예: 120')).toHaveValue('130');
  await limitedTab.reload({ waitUntil: 'domcontentloaded' });
  await fillScores(limitedTab);
  await analyze(limitedTab).click();
  await expect(limitedTab.getByRole('alert')).toContainText('하루 3회');
  await limitedTab.getByRole('main').getByRole('link', { name: '회원가입', exact: true }).click();
  await expect(limitedTab).toHaveURL('/signup');

  await limitedTab.clock.setFixedTime(new Date('2026-12-20T15:00:00Z'));
  await limitedTab.goto('/admission', { waitUntil: 'domcontentloaded' });
  await fillScores(limitedTab);
  await analyze(limitedTab).click();
  await expect(resultHeading(limitedTab)).toBeVisible();
  expect(writes).toEqual([]);
});

test('비회원에게 회원의 기존 탭 결과를 표시하지 않는다', async ({ page }) => {
  await page.route('https://*.supabase.co/**', route => route.fulfill({ json: [] }));
  await page.addInitScript(() => {
    sessionStorage.setItem('admissionAnalyses', '[]');
    sessionStorage.setItem('admissionInput', '{"leet":130,"gpa":97}');
  });
  await page.goto('/admission-result');
  await expect(page).toHaveURL('/admission');
  await expect(resultHeading(page)).toHaveCount(0);
});
