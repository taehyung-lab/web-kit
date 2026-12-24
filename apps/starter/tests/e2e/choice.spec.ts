// 파일 책임: 선택 칸 복사본의 모양·커서처럼 실제 CSS가 있어야 보이는 결과를 관찰한다.
import { expect, test, type Locator, type Page } from '@playwright/test';

const open = (page: Page) => page.goto('/tests/e2e/pages/choice.html');

/** 체크박스 안에 실제로 그려진 표시. 색·크기가 아니라 가로줄과 체크 중 무엇이 보이는지만 읽는다. */
const mark = (box: Locator) =>
  box.evaluate((element) => {
    const line = getComputedStyle(element, '::before');
    const check = element.querySelector('svg');
    return {
      line: line.content !== 'none' && parseFloat(line.width) > 0 && parseFloat(line.height) > 0,
      check: check !== null && getComputedStyle(check).display !== 'none',
    };
  });

test('일부만 고른 체크박스는 체크가 아니라 가로줄로 보인다', async ({ page }) => {
  await open(page);
  const seats = page.getByRole('group', { name: '좌석 여러 개' });
  const group = seats.getByRole('checkbox', { name: '1층' });
  await expect(group).toHaveAttribute('aria-checked', 'false');
  expect(await mark(group)).toEqual({ line: false, check: false });

  await seats.getByRole('checkbox', { name: 'R석' }).click();
  await expect(group).toHaveAttribute('aria-checked', 'mixed');
  expect(await mark(group)).toEqual({ line: true, check: false });

  await seats.getByRole('checkbox', { name: 'S석' }).click();
  await expect(group).toHaveAttribute('aria-checked', 'true');
  expect(await mark(group)).toEqual({ line: false, check: true });
});

test('라디오 옆 글자는 손 모양 커서를 보이고 누르면 그 값을 고른다', async ({ page }) => {
  await open(page);
  const seat = page.getByRole('group', { name: '좌석 하나', exact: true });
  const text = seat.getByText('S석', { exact: true });
  await expect(text).toHaveCSS('cursor', 'pointer');
  await text.click();
  await expect(seat.getByRole('radio', { name: 'S석' })).toBeChecked();
  await expect(seat.getByRole('radio', { name: 'R석' })).not.toBeChecked();
});

test('막힌 라디오 옆 글자는 손 모양 커서가 없고 눌러도 고르지 않는다', async ({ page }) => {
  await open(page);
  const seat = page.getByRole('group', { name: '막힌 좌석', exact: true });
  const text = seat.getByText('S석', { exact: true });
  await expect(text).not.toHaveCSS('cursor', 'pointer');
  await text.click({ force: true });
  await expect(seat.getByRole('radio', { name: 'S석' })).not.toBeChecked();
});
