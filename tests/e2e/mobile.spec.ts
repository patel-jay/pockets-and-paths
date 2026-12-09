import { expect, test } from '@playwright/test';
import { uniqueTestAddress } from '../test-address';

test.use({
  viewport: { width: 320, height: 568 },
  extraHTTPHeaders: { 'CF-Connecting-IP': uniqueTestAddress() },
});

test('keeps the complete budgeting flow usable at the minimum mobile width', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to the demo' })).toBeVisible();
  await page.getByRole('button', { name: 'Enter demo' }).click();
  await expect(page.getByRole('heading', { name: /Welcome back, Alex/ })).toBeVisible();

  const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
  await expect(mobileNav).toBeVisible();
  for (const label of ['Home', 'Budgets', 'Expenses', 'Analysis']) {
    const box = await mobileNav.getByRole('link', { name: label, exact: true }).boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }

  const settingsLink = page.getByRole('link', { name: 'Settings', exact: true });
  await expect(settingsLink).toBeVisible();
  await expect(mobileNav.getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await expect(page.locator('.topbar .primary-button')).toBeHidden();
  const settingsBox = await settingsLink.boundingBox();
  expect(settingsBox?.width).toBeGreaterThanOrEqual(44);
  expect(settingsBox?.height).toBeGreaterThanOrEqual(44);
  expect(settingsBox?.x).toBe(260);
  expect(settingsBox?.y).toBe(24);

  const actionCenters = await mobileNav
    .locator(':scope > a, :scope > button')
    .evaluateAll((actions) =>
      actions.map((action) => {
        const box = action.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }),
    );
  expect(actionCenters).toHaveLength(5);
  for (const [index, center] of actionCenters.entries()) {
    expect(Math.abs(center.y - actionCenters[0].y)).toBeLessThanOrEqual(1);
    if (index > 1) {
      expect(
        Math.abs(center.x - actionCenters[index - 1].x - (actionCenters[1].x - actionCenters[0].x)),
      ).toBeLessThanOrEqual(1);
    }
  }

  await mobileNav.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByRole('dialog', { name: 'Add an expense' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await mobileNav.getByRole('link', { name: 'Budgets', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Budgets' })).toBeVisible();
  const monthlyBudget = page.getByRole('link', { name: /Open .* monthly/i }).first();
  const monthlyBudgetName = (await monthlyBudget.getAttribute('aria-label'))!.replace('Open ', '');
  await monthlyBudget.click();
  await expect(page.getByRole('heading', { name: monthlyBudgetName, exact: true })).toBeVisible();

  const summaryValues = page.locator('.detail-summary strong');
  await expect(summaryValues).toHaveCount(4);
  for (const value of await summaryValues.all()) {
    const fit = await value.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      right: element.getBoundingClientRect().right,
      cellRight: element.parentElement!.getBoundingClientRect().right,
    }));
    expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth);
    expect(fit.right).toBeLessThanOrEqual(fit.cellRight);
  }

  const horizontalFit = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(horizontalFit.scrollWidth).toBeLessThanOrEqual(horizontalFit.innerWidth);

  for (const target of [
    page.locator('.back-link'),
    page.getByRole('button', { name: 'Edit budget' }),
    page.getByRole('button', { name: 'Split evenly' }),
    page.getByRole('button', { name: 'Add', exact: true }),
    page.getByRole('button', { name: /Edit .* category/ }).first(),
  ]) {
    const box = await target.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }

  const categoryToggle = page
    .locator('.category-actions')
    .getByRole('button', { name: 'Add', exact: true });
  await categoryToggle.click();
  const categoryColor = page.getByLabel('Category color');
  await expect(categoryColor).toHaveAttribute('type', 'color');
  await expect(categoryColor).toHaveValue('#2e7064');
  await categoryColor.fill('#e8795d');
  await expect(page.getByText('#E8795D')).toBeVisible();
  const categoryIconPicker = page.getByRole('group', { name: 'Icon' });
  const petIcon = categoryIconPicker.getByRole('radio', { name: 'Pets' });
  await petIcon.check();
  await expect(petIcon).toBeChecked();
  await categoryToggle.click();

  await page.locator('.detail-header .primary-button').click();
  const expenseDialog = page.getByRole('dialog', { name: 'Add an expense' });
  await expect(expenseDialog).toBeVisible();
  const closeBox = await expenseDialog.getByRole('button', { name: 'Close' }).boundingBox();
  expect(closeBox?.width).toBeGreaterThanOrEqual(44);
  expect(closeBox?.height).toBeGreaterThanOrEqual(44);
  await expenseDialog.getByRole('button', { name: 'Cancel' }).click();

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await mobileNav.getByRole('link', { name: 'Analysis', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Budget analysis' })).toBeVisible();
  const filters = page.getByRole('group', { name: 'Analysis period' });
  const yearFilter = filters.getByRole('combobox', { name: 'Year' });
  const periodFilter = filters.getByRole('combobox', { name: 'Period' });
  await expect(yearFilter).toBeVisible();
  const [yearBounds, periodBounds] = await Promise.all([
    yearFilter.boundingBox(),
    periodFilter.boundingBox(),
  ]);
  expect(yearBounds!.y).toBeCloseTo(periodBounds!.y);
  expect(yearBounds!.height).toBeGreaterThanOrEqual(44);
  expect(periodBounds!.height).toBeGreaterThanOrEqual(44);
  expect(periodBounds!.x + periodBounds!.width).toBeLessThanOrEqual(320);

  for (const label of ['Monthly budgets', 'One-time budgets']) {
    const tab = page.getByRole('tab', { name: label });
    await tab.click();
    await expect(page.getByRole('tabpanel', { name: label })).toBeVisible();
    const analysisFit = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(analysisFit.scrollWidth).toBeLessThanOrEqual(analysisFit.innerWidth);
  }

  await settingsLink.click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  await page.getByRole('button', { name: 'Sign out' }).click();
  const loginHeading = page.getByRole('heading', { name: 'Sign in to the demo' });
  await expect(loginHeading).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  const loginLayout = await page.evaluate(() => ({
    heroHeight: document.querySelector('.login-story')!.getBoundingClientRect().height,
    headingBottom: document.querySelector('#login-title')!.getBoundingClientRect().bottom,
  }));
  expect(loginLayout.heroHeight).toBeLessThan(320);
  expect(loginLayout.headingBottom).toBeLessThanOrEqual(568);
});
