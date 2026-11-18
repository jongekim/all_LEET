import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('점검 안내는 모바일 홈에서 조회 실패와 무관하게 보이고 한국 시간에 맞춰 종료된다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.route('**/*', route => {
    const { hostname } = new URL(route.request().url());
    if (hostname === '127.0.0.1') return route.continue();
    if (hostname.endsWith('.supabase.co')) return route.fulfill({ status: 402, json: { message: 'Service restricted' } });
    return route.abort();
  });
  await page.clock.install({ time: new Date('2026-12-09T23:59:00+09:00') });
  await page.goto('/');

  const notice = page.getByRole('region', { name: '서비스 점검 중입니다' });
  await expect(notice).toBeVisible();
  await expect(notice.locator('time')).toHaveAttribute('datetime', '2026-12-09');
  await expect(notice).toContainText('더 나은 서비스를 위해 잠시 쉬어갑니다.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByPlaceholder('your')).toBeVisible();
  await page.getByRole('link', { name: '채점하기' }).click();
  await expect(notice).toBeVisible();

  await page.clock.fastForward(60_000);
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole('region', { name: '기능 바로가기' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: '기능 바로가기' })).toBeVisible();
  await expect(notice).toHaveCount(0);
});
