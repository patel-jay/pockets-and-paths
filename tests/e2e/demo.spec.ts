import { expect, test } from '@playwright/test';
import { uniqueTestAddress } from '../test-address';

test.use({ extraHTTPHeaders: { 'CF-Connecting-IP': uniqueTestAddress() } });

test('opens the isolated demo and reaches the primary budgeting flow', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Sign in to the demo' })).toBeVisible();
  await page.getByRole('button', { name: 'Enter demo' }).click();

  await expect(page.getByRole('heading', { name: /Welcome back, Alex/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your plans' })).toBeVisible();

  await page.getByRole('link', { name: 'Expenses', exact: true }).first().click();
  await page.getByRole('textbox', { name: 'Search' }).fill('No matching sample expense');
  await expect(page.getByText('No matching expenses', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  const recordRefund = page.getByRole('button', { name: /Record refund for/ }).first();
  const refundedExpenseTitle = (await recordRefund.getAttribute('aria-label'))!.replace(
    'Record refund for ',
    '',
  );
  await recordRefund.click();
  await expect(page.getByRole('heading', { name: 'Record refund' })).toBeVisible();
  await page.getByRole('button', { name: 'Record full refund' }).click();
  await expect(page.getByText('Fully refunded', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: `${refundedExpenseTitle} is fully refunded` }),
  ).toBeDisabled();

  await page.getByRole('button', { name: `Edit refund for ${refundedExpenseTitle}` }).click();
  const editRefundDialog = page.getByRole('dialog', { name: 'Edit refund' });
  await editRefundDialog.getByLabel(/Refund amount in/).fill('1.00');
  await editRefundDialog.getByRole('button', { name: 'Save refund' }).click();
  await expect(page.getByText('Partially refunded', { exact: true })).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: `Delete refund for ${refundedExpenseTitle}` }).click();
  await expect(page.getByText('Partially refunded', { exact: true })).toBeHidden();

  await page.getByRole('button', { name: 'Record refund for Shinkansen tickets' }).click();
  const tripRefund = page.getByRole('dialog', { name: 'Record refund' });
  await tripRefund.getByRole('radio', { name: /Partial refund/ }).check();
  await tripRefund.getByLabel(/Refund amount in/).fill('14200');
  await tripRefund.getByRole('button', { name: 'Record partial refund' }).click();
  await expect(tripRefund).toBeHidden();

  const currentYear = new Date().getUTCFullYear();
  const futureTrip = await page.request.post('/graphql', {
    data: {
      query:
        'mutation CreateTrip($input: CreateBudgetInput!) { createBudget(input: $input) { id } }',
      variables: {
        input: {
          name: 'Next-year getaway',
          type: 'TEMPORARY',
          currency: 'EUR',
          amountMinor: '50000',
          startDate: `${currentYear + 1}-07-01`,
          endDate: `${currentYear + 1}-07-07`,
        },
      },
    },
  });
  expect(await futureTrip.json()).toMatchObject({
    data: { createBudget: { id: expect.any(String) } },
  });

  await page.getByRole('link', { name: 'Budgets', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Budgets' })).toBeVisible();

  await page.getByRole('link', { name: 'Analysis', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Budget analysis' })).toBeVisible();
  const recurringTab = page.getByRole('tab', { name: 'Monthly budgets' });
  const standaloneTab = page.getByRole('tab', { name: 'One-time budgets' });
  await expect(recurringTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Top monthly categories' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Plan vs. spending' })).toBeHidden();

  const monthlyPanel = page.getByRole('tabpanel', { name: 'Monthly budgets' });
  const filters = monthlyPanel.getByRole('group', { name: 'Analysis period' });
  const period = filters.getByRole('combobox', { name: 'Period', exact: true });
  await expect(filters).toBeVisible();
  const [tabBounds, filterBounds] = await Promise.all([
    page.getByRole('tablist', { name: 'Budget type' }).boundingBox(),
    filters.boundingBox(),
  ]);
  expect(filterBounds!.y).toBeGreaterThanOrEqual(tabBounds!.y + tabBounds!.height);
  expect(filterBounds!.width).toBeLessThan(320);
  const currentMonth = String((await period.locator('option').count()) - 1);
  await period.selectOption(currentMonth);

  await recurringTab.press('ArrowRight');
  await expect(standaloneTab).toBeFocused();
  await expect(standaloneTab).toHaveAttribute('aria-selected', 'true');
  await expect(period).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveCount(0);
  const standalonePanel = page.getByRole('tabpanel', { name: 'One-time budgets' });
  await expect(
    standalonePanel.getByRole('heading', { name: 'Top one-time categories' }),
  ).toBeVisible();
  const comparison = standalonePanel.getByRole('region', { name: 'Plan vs. spending' });
  await expect(comparison).toBeVisible();
  const spendingDetails = standalonePanel.getByRole('article').filter({
    has: page.getByRole('heading', { name: 'Spending breakdown' }),
  });
  const jpy = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'JPY' });
  await expect(spendingDetails.locator('.analysis-metric')).toHaveText([
    `Payments${jpy.format(84_200)}`,
    `Refunds${jpy.format(14_200)}`,
    `Net spending${jpy.format(70_000)}`,
  ]);
  await expect(spendingDetails.getByRole('figure')).toHaveCount(0);
  const categories = spendingDetails.locator('.analysis-categories');
  await expect(categories.getByRole('listitem')).toHaveText([
    `Stay${jpy.format(55_800)}`,
    `Transport${jpy.format(14_200)}`,
  ]);
  await expect(categories.locator('.analysis-category-bar span')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'Top monthly categories' })).toBeHidden();

  await expect(comparison.getByRole('link', { name: 'Open Next-year getaway' })).toBeVisible();
  await expect(
    comparison.getByRole('figure', { name: 'EUR one-time budget plan vs. spending' }),
  ).toBeVisible();
  const trip = comparison.getByRole('article').filter({
    has: page.getByRole('heading', { name: 'Japan journey' }),
  });
  const chart = comparison.getByRole('figure', { name: 'JPY one-time budget plan vs. spending' });
  await expect(chart.getByText('Planned', { exact: true })).toBeVisible();
  await expect(chart.getByText('Spent', { exact: true })).toBeVisible();
  await expect(chart.getByText('Refunds', { exact: true })).toHaveCount(0);
  await expect(trip.getByRole('link', { name: 'Open Japan journey' })).toBeVisible();
  const values = trip.locator('dd');
  const expectedValues = [320_000, 70_000, 250_000].map((amount) => jpy.format(amount));
  await expect(trip.locator('dt')).toHaveText(['Planned', 'Spent', 'Remaining']);
  await expect(values).toHaveText(expectedValues);
  await expect(trip.getByText('Refunds', { exact: true })).toHaveCount(0);

  const layout = async () => {
    const [plot, card] = await Promise.all([chart.boundingBox(), trip.boundingBox()]);
    return plot && card
      ? { inline: plot.x + plot.width <= card.x, stacked: plot.y + plot.height <= card.y }
      : null;
  };
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(layout).toMatchObject({ inline: true });
  await page.setViewportSize({ width: 320, height: 700 });
  await expect.poll(layout).toMatchObject({ stacked: true });
  await page.setViewportSize({ width: 1280, height: 900 });

  await recurringTab.click();
  await expect(period).toHaveValue(currentMonth);
  const year = page.getByRole('combobox', { name: 'Year', exact: true });
  await year.selectOption(String(currentYear + 1));
  await expect(year).toHaveValue(String(currentYear + 1));
  await standaloneTab.click();
  await expect(comparison.getByRole('link', { name: 'Open Next-year getaway' })).toBeVisible();
  await expect(values).toHaveText(expectedValues);
  await expect(
    spendingDetails.getByText(jpy.format(14_200), { exact: true }).first(),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Budgets', exact: true }).first().click();

  await page.getByRole('button', { name: 'New budget' }).click();
  const budgetDialog = page.getByRole('dialog', { name: 'Create a budget' });
  const [currencyTop, amountTop] = await Promise.all([
    budgetDialog.getByLabel('Currency').evaluate((element) => element.getBoundingClientRect().top),
    budgetDialog
      .getByLabel('Total budget')
      .evaluate((element) => element.getBoundingClientRect().top),
  ]);
  expect(Math.abs(currencyTop - amountTop)).toBeLessThanOrEqual(1);
  await budgetDialog.getByRole('button', { name: 'Cancel' }).click();

  await page
    .getByRole('link', { name: /monthly/i })
    .first()
    .click();
  await page.getByRole('button', { name: 'Edit budget' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit budget' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Add an expense' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog', { name: 'Add an expense' })).toBeHidden();
});
