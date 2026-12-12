import { expect, test } from '@playwright/test';

// Skip SW installation reloads while filling forms, and set the browser clock
// to UTC so the signup tests exercise the Korean calendar boundary.
test.use({ serviceWorkers: 'block', timezoneId: 'UTC' });

test.describe('공개 읽기 전용 화면', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('https://*.supabase.co/**', route => route.fulfill({ json: [] }));
  });

  test('홈에서 채점 입력 UI를 표시한다', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: /리트 채점은 all LEET/ })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('main').getByRole('button', { name: '채점하기' })).toBeVisible({ timeout: 15_000 });
  });

  test('로그인 화면은 제출하지 않고 입력 UI를 표시한다', async ({ page }) => {
    await page.goto('/login');

    const emailInput = page.getByPlaceholder('your');
    const passwordInput = page.getByPlaceholder('••••••••');
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();
    await expect(page.getByRole('button', { name: '로그인' })).toBeVisible();

    await emailInput.fill('readonly-e2e');
    await passwordInput.fill('not-submitted');
    await expect(emailInput).toHaveValue('readonly-e2e');
    await expect(passwordInput).toHaveValue('not-submitted');
  });

  test('회원가입과 정책 화면을 표시한다', async ({ page }) => {
    await page.goto('/signup');
    await expect(page.getByRole('heading', { name: '간편가입' })).toBeVisible();

    await page.goto('/privacy-policy');
    await expect(page.getByRole('heading', { name: '개인정보처리방침' })).toBeVisible();
  });

  for (const { label, birthDate, beforeBirthday, onBirthday } of [
    {
      label: '14번째 생일',
      birthDate: '2013-07-18',
      beforeBirthday: '2027-07-17T14:59:59Z',
      onBirthday: '2027-07-17T15:00:00Z',
    },
    {
      label: '윤일 출생자의 14번째 생일',
      birthDate: '2012-02-29',
      beforeBirthday: '2026-02-28T14:59:59Z',
      onBirthday: '2026-02-28T15:00:00Z',
    },
  ]) {
    test(`${label}의 한국 자정부터 가입 요청을 보낼 수 있다`, async ({ page }) => {
      let signupRequests = 0;
      await page.route('https://*.supabase.co/auth/v1/signup', (route) => {
        signupRequests++;
        return route.fulfill({ status: 400, json: { message: 'Mock signup response' } });
      });
      await page.clock.setFixedTime(new Date(beforeBirthday));
      await page.goto('/signup');
      await page.getByPlaceholder('your').fill('signup-age-test');
      await page.locator('input[type=password]').nth(0).fill('mock-password');
      await page.locator('input[type=password]').nth(1).fill('mock-password');
      await page.getByPlaceholder('홍길동').fill('가입 검증');
      await page.locator('input[type=date]').fill(birthDate);
      await page.locator('form select').last().selectOption('서울대학교');

      const submit = page.getByRole('button', { name: '약관에 동의하고 가입하기' });
      await submit.click();
      await expect(page.getByText('만 14세 이상만 회원가입할 수 있습니다.')).toBeVisible();
      expect(signupRequests).toBe(0);

      await page.clock.setFixedTime(new Date(onBirthday));
      await submit.click();
      await expect(page.getByText('회원가입에 실패했습니다. 다시 시도해주세요.')).toBeVisible();
      expect(signupRequests).toBe(1);
    });
  }

  test('로그인하지 않은 사용자는 관리자 공지 화면에 접근할 수 없다', async ({ page }) => {
    await page.goto('/admin/announcements');

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: '로그인' })).toBeVisible();
  });
});
