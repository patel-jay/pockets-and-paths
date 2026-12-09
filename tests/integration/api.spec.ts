import { expect, test, type APIRequest, type APIRequestContext } from '@playwright/test';
import { uniqueTestAddress } from '../test-address';

const DEMO_CREDENTIALS = {
  email: 'demo@pocketsandpaths.app',
  password: 'pathfinder',
};

type GraphQLBody<T> = {
  data?: T;
  errors?: { message: string }[];
};

function newDemoContext(request: APIRequest, address = uniqueTestAddress()) {
  return request.newContext({
    baseURL: 'http://127.0.0.1:4173',
    extraHTTPHeaders: { 'CF-Connecting-IP': address },
  });
}

async function login(api: APIRequestContext) {
  const response = await api.post('/api/auth/demo-login', { data: DEMO_CREDENTIALS });
  expect(response.ok()).toBe(true);
  await expect(response.json()).resolves.toMatchObject({ authenticated: true });
}

async function reset(api: APIRequestContext) {
  const response = await api.post('/api/auth/reset', { data: {} });
  expect(response.ok()).toBe(true);
}

async function graphql<T>(
  api: APIRequestContext,
  query: string,
  variables?: Record<string, unknown>,
): Promise<GraphQLBody<T>> {
  const response = await api.post('/graphql', { data: { query, variables } });
  expect(response.ok()).toBe(true);
  return response.json() as Promise<GraphQLBody<T>>;
}

const budgetsQuery = `
  query IntegrationBudgets {
    budgets {
      id
      name
      type
      status
      phase
      currency
      startDate
      endDate
      amount { minor currency }
      spent { minor currency }
      progress
      isOverBudget
      overspent { minor currency }
      categories { id name hasLimit }
    }
  }
`;

test('limits demo creation and resets together while letting existing demos sign in', async ({
  playwright,
}) => {
  const address = uniqueTestAddress();
  const demo = await newDemoContext(playwright.request, address);
  const newBrowser = await newDemoContext(playwright.request, address);
  const otherAddress = await newDemoContext(playwright.request);

  try {
    await login(demo);
    const resets = await Promise.all(
      Array.from({ length: 10 }, () => demo.post('/api/auth/reset', { data: {} })),
    );
    expect(resets.map((response) => response.status()).sort()).toEqual([
      ...Array.from({ length: 9 }, () => 200),
      429,
    ]);

    const blocked = await newBrowser.post('/api/auth/demo-login', { data: DEMO_CREDENTIALS });
    expect(blocked.status()).toBe(429);
    expect(Number(blocked.headers()['retry-after'])).toBeGreaterThan(0);

    const logout = await demo.post('/api/auth/logout', { data: {} });
    expect(logout.ok()).toBe(true);
    await login(demo);
    await login(otherAddress);
  } finally {
    await Promise.all([demo.dispose(), newBrowser.dispose(), otherAddress.dispose()]);
  }
});

test('updates, archives, and restores a budget without losing its history', async ({
  playwright,
}) => {
  const api = await newDemoContext(playwright.request);

  try {
    await login(api);
    await reset(api);
    const initial = await graphql<{
      budgets: {
        id: string;
        type: 'MONTHLY' | 'TEMPORARY';
        categories: { id: string }[];
      }[];
    }>(api, budgetsQuery);
    const temporaryBudget = initial.data!.budgets.find((budget) => budget.type === 'TEMPORARY')!;

    const updated = await graphql<{
      updateBudget: {
        id: string;
        name: string;
        amount: { minor: string };
        startDate: string;
        endDate: string;
        phase: string;
      };
    }>(
      api,
      `
        mutation UpdateIntegrationBudget($input: UpdateBudgetInput!) {
          updateBudget(input: $input) {
            id
            name
            amount {
              minor
            }
            startDate
            endDate
            phase
          }
        }
      `,
      {
        input: {
          budgetId: temporaryBudget.id,
          name: 'Kyoto spring journey',
          amountMinor: '410000',
          startDate: '2031-03-10',
          endDate: '2031-03-24',
        },
      },
    );
    expect(updated.errors).toBeUndefined();
    expect(updated.data?.updateBudget).toMatchObject({
      name: 'Kyoto spring journey',
      amount: { minor: '410000' },
      startDate: '2031-03-10',
      endDate: '2031-03-24',
      phase: 'UPCOMING',
    });

    const archived = await graphql<{ archiveBudget: { id: string; status: string } }>(
      api,
      `
        mutation ArchiveIntegrationBudget($id: ID!) {
          archiveBudget(id: $id) {
            id
            status
          }
        }
      `,
      { id: temporaryBudget.id },
    );
    expect(archived.data?.archiveBudget.status).toBe('ARCHIVED');

    const [openBudgets, archivedBudgets] = await Promise.all([
      graphql<{ budgets: { id: string }[] }>(api, budgetsQuery),
      graphql<{ budgets: { id: string; status: string }[] }>(
        api,
        `
          query ArchivedIntegrationBudgets {
            budgets(status: ARCHIVED) {
              id
              status
            }
          }
        `,
      ),
    ]);
    expect(openBudgets.data?.budgets.some((budget) => budget.id === temporaryBudget.id)).toBe(
      false,
    );
    expect(archivedBudgets.data?.budgets).toContainEqual({
      id: temporaryBudget.id,
      status: 'ARCHIVED',
    });

    const dashboard = await graphql<{
      dashboard: {
        openBudgets: { id: string }[];
        recentExpenses: { budgetId: string }[];
      };
    }>(
      api,
      `
        query DashboardWithoutArchivedBudget {
          dashboard {
            openBudgets {
              id
            }
            recentExpenses {
              budgetId
            }
          }
        }
      `,
    );
    expect(
      dashboard.data?.dashboard.openBudgets.some((budget) => budget.id === temporaryBudget.id),
    ).toBe(false);
    expect(
      dashboard.data?.dashboard.recentExpenses.some(
        (expense) => expense.budgetId === temporaryBudget.id,
      ),
    ).toBe(false);

    const blockedUpdate = await graphql(
      api,
      `
        mutation UpdateArchivedBudget($input: UpdateBudgetInput!) {
          updateBudget(input: $input) {
            id
          }
        }
      `,
      {
        input: {
          budgetId: temporaryBudget.id,
          name: 'Should not change',
          amountMinor: '410000',
          startDate: '2031-03-10',
          endDate: '2031-03-24',
        },
      },
    );
    expect(blockedUpdate.errors?.[0]?.message).toContain('Restore this budget');

    const blockedExpense = await graphql(
      api,
      `
        mutation PreviewArchivedExpense($input: ExpenseImpactInput!) {
          previewExpense(input: $input) {
            budgetWillOverspend
          }
        }
      `,
      {
        input: {
          budgetId: temporaryBudget.id,
          categoryId: temporaryBudget.categories[0].id,
          amountMinor: '1000',
          expenseDate: '2031-03-15',
        },
      },
    );
    expect(blockedExpense.errors?.[0]?.message).toContain('Restore this budget');

    const restored = await graphql<{ restoreBudget: { status: string } }>(
      api,
      `
        mutation RestoreIntegrationBudget($id: ID!) {
          restoreBudget(id: $id) {
            status
          }
        }
      `,
      { id: temporaryBudget.id },
    );
    expect(restored.data?.restoreBudget.status).toBe('ACTIVE');
    const reopened = await graphql<{ budgets: { id: string }[] }>(api, budgetsQuery);
    expect(reopened.data?.budgets.some((budget) => budget.id === temporaryBudget.id)).toBe(true);
  } finally {
    await api.dispose();
  }
});

test('keeps every seeded expense attached to a category in its budget', async ({ playwright }) => {
  const api = await newDemoContext(playwright.request);

  try {
    await login(api);
    await reset(api);
    const result = await graphql<{
      budgets: {
        name: string;
        phase: 'ACTIVE' | 'UPCOMING' | 'ENDED';
        categories: { id: string; name: string; icon: string }[];
        expenses: {
          title: string;
          categoryId: string;
          categoryName: string;
          categoryIcon: string;
        }[];
      }[];
      dashboard: {
        openBudgets: { name: string; phase: 'ACTIVE' | 'UPCOMING' }[];
        recentExpenses: { categoryName: string }[];
      };
    }>(
      api,
      `
        query SeededExpenseCategories {
          budgets {
            name
            phase
            categories {
              id
              name
              icon
            }
            expenses {
              title
              categoryId
              categoryName
              categoryIcon
            }
          }
          dashboard {
            openBudgets {
              name
              phase
            }
            recentExpenses {
              categoryName
            }
          }
        }
      `,
    );

    expect(result.errors).toBeUndefined();
    const monthlyPlan = result.data!.budgets.find((budget) => budget.name.endsWith(' monthly'));
    const journeyPlan = result.data!.budgets.find((budget) => budget.name === 'Japan journey');
    expect(monthlyPlan?.phase).toBe('ACTIVE');
    expect(journeyPlan?.phase).toBe('UPCOMING');
    expect(result.data!.dashboard.openBudgets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: monthlyPlan?.name, phase: 'ACTIVE' }),
        expect.objectContaining({ name: 'Japan journey', phase: 'UPCOMING' }),
      ]),
    );

    for (const budget of result.data!.budgets) {
      const categories = new Map(budget.categories.map((category) => [category.id, category]));
      for (const expense of budget.expenses) {
        const category = categories.get(expense.categoryId);
        expect(category?.name).toBe(expense.categoryName);
        expect(category?.icon).toBe(expense.categoryIcon);
      }
    }

    const cinemaNight = result
      .data!.budgets.flatMap((budget) => budget.expenses)
      .find((expense) => expense.title === 'Cinema night');
    expect(cinemaNight?.categoryName).toBe('Leisure');
    expect(cinemaNight?.categoryIcon).toBe('entertainment');

    const recentCategories = result.data!.dashboard.recentExpenses.map(
      (expense) => expense.categoryName,
    );
    expect(new Set(recentCategories).size).toBe(recentCategories.length);
  } finally {
    await api.dispose();
  }
});

test('persists and validates a category icon choice', async ({ playwright }) => {
  const api = await newDemoContext(playwright.request);

  try {
    await login(api);
    await reset(api);
    const initial = await graphql<{ budgets: { id: string }[] }>(api, budgetsQuery);
    const budgetId = initial.data!.budgets[0].id;
    const created = await graphql<{
      createCategory: { id: string; color: string; icon: string };
    }>(
      api,
      `
        mutation CreateIconCategory($input: CreateCategoryInput!) {
          createCategory(input: $input) {
            id
            color
            icon
          }
        }
      `,
      {
        input: {
          budgetId,
          name: 'Pet care',
          limitMinor: null,
          color: '#6382a8',
          icon: 'pets',
        },
      },
    );

    expect(created.errors).toBeUndefined();
    expect(created.data?.createCategory).toMatchObject({ color: '#6382a8', icon: 'pets' });

    const updated = await graphql<{
      updateCategory: { color: string; icon: string };
    }>(
      api,
      `
        mutation UpdateIconCategory($input: UpdateCategoryInput!) {
          updateCategory(input: $input) {
            color
            icon
          }
        }
      `,
      {
        input: {
          categoryId: created.data!.createCategory.id,
          limitMinor: null,
          color: '#e8795d',
          icon: 'health',
        },
      },
    );

    expect(updated.errors).toBeUndefined();
    expect(updated.data?.updateCategory).toEqual({ color: '#e8795d', icon: 'health' });

    const invalid = await graphql(
      api,
      `
        mutation InvalidIconCategory($input: CreateCategoryInput!) {
          createCategory(input: $input) {
            id
          }
        }
      `,
      {
        input: {
          budgetId,
          name: 'Invalid appearance',
          limitMinor: null,
          color: '#2e7064',
          icon: 'not-an-icon',
        },
      },
    );
    expect(invalid.data).toBeNull();
    expect(invalid.errors?.[0]?.message).toContain('supported category icon');
  } finally {
    await api.dispose();
  }
});

test('keeps each browser viewer isolated across database queries and mutations', async ({
  playwright,
}) => {
  const viewerA = await newDemoContext(playwright.request);
  const viewerB = await newDemoContext(playwright.request);

  try {
    await Promise.all([login(viewerA), login(viewerB)]);
    await Promise.all([reset(viewerA), reset(viewerB)]);

    const uniqueName = `Private plan ${Date.now()}`;
    const created = await graphql<{ createBudget: { id: string } }>(
      viewerA,
      `
        mutation CreateIntegrationBudget($input: CreateBudgetInput!) {
          createBudget(input: $input) {
            id
          }
        }
      `,
      {
        input: {
          name: uniqueName,
          type: 'MONTHLY',
          currency: 'INR',
          amountMinor: '250000',
          startDate: '2031-01-01',
          endDate: null,
        },
      },
    );
    expect(created.errors).toBeUndefined();

    const [a, b] = await Promise.all([
      graphql<{ budgets: { name: string }[] }>(viewerA, budgetsQuery),
      graphql<{ budgets: { name: string }[] }>(viewerB, budgetsQuery),
    ]);
    expect(a.data?.budgets.some((budget) => budget.name === uniqueName)).toBe(true);
    expect(b.data?.budgets.some((budget) => budget.name === uniqueName)).toBe(false);
  } finally {
    await Promise.all([viewerA.dispose(), viewerB.dispose()]);
  }
});

test('rejects a category owned by another viewer', async ({ playwright }) => {
  const viewerA = await newDemoContext(playwright.request);
  const viewerB = await newDemoContext(playwright.request);

  try {
    await Promise.all([login(viewerA), login(viewerB)]);
    await Promise.all([reset(viewerA), reset(viewerB)]);
    const [a, b] = await Promise.all([
      graphql<{
        budgets: { id: string; categories: { id: string }[] }[];
      }>(viewerA, budgetsQuery),
      graphql<{
        budgets: { id: string; categories: { id: string }[] }[];
      }>(viewerB, budgetsQuery),
    ]);

    const foreignCategoryId = a.data!.budgets[0].categories[0].id;
    const ownBudgetId = b.data!.budgets[0].id;
    const result = await graphql(
      viewerB,
      `
        mutation ForeignCategory($input: ExpenseImpactInput!) {
          previewExpense(input: $input) {
            budgetWillOverspend
          }
        }
      `,
      {
        input: {
          budgetId: ownBudgetId,
          categoryId: foreignCategoryId,
          amountMinor: '10000',
          expenseDate: new Date().toISOString().slice(0, 10),
        },
      },
    );

    expect(result.data).toBeNull();
    expect(result.errors?.[0]?.message).toContain('Category does not belong');
  } finally {
    await Promise.all([viewerA.dispose(), viewerB.dispose()]);
  }
});

test('previews and records an expense beyond the overall budget', async ({ playwright }) => {
  const api = await newDemoContext(playwright.request);

  try {
    await login(api);
    await reset(api);
    const initial = await graphql<{
      budgets: {
        id: string;
        currency: string;
        startDate: string;
        categories: { id: string }[];
      }[];
    }>(api, budgetsQuery);
    const budget = initial.data!.budgets[0];
    const input = {
      budgetId: budget.id,
      categoryId: budget.categories[0].id,
      title: 'Emergency rebooking',
      amountMinor: '50000000',
      expenseDate: `${budget.startDate.slice(0, 7)}-15`,
      notes: 'Integration test expense',
    };

    const previewInput = {
      budgetId: input.budgetId,
      categoryId: input.categoryId,
      amountMinor: input.amountMinor,
      expenseDate: input.expenseDate,
    };
    const preview = await graphql<{
      previewExpense: { budgetWillOverspend: boolean; budgetOverspent: { minor: string } };
    }>(
      api,
      `
        mutation PreviewIntegrationExpense($input: ExpenseImpactInput!) {
          previewExpense(input: $input) {
            budgetWillOverspend
            budgetOverspent {
              minor
            }
          }
        }
      `,
      { input: previewInput },
    );
    expect(preview.data?.previewExpense.budgetWillOverspend).toBe(true);
    expect(Number(preview.data?.previewExpense.budgetOverspent.minor)).toBeGreaterThan(0);

    const added = await graphql<{
      addExpense: { id: string; amount: { minor: string; currency: string } };
    }>(
      api,
      `
        mutation AddIntegrationExpense($input: AddExpenseInput!) {
          addExpense(input: $input) {
            id
            amount {
              minor
              currency
            }
          }
        }
      `,
      { input },
    );
    expect(added.errors).toBeUndefined();
    expect(added.data?.addExpense.amount).toEqual({
      minor: input.amountMinor,
      currency: budget.currency,
    });

    const updated = await graphql<{
      budgets: {
        id: string;
        progress: number;
        isOverBudget: boolean;
        overspent: { minor: string };
      }[];
    }>(api, budgetsQuery);
    const updatedBudget = updated.data!.budgets.find((candidate) => candidate.id === budget.id)!;
    expect(updatedBudget.isOverBudget).toBe(true);
    expect(updatedBudget.progress).toBeGreaterThan(100);
    expect(Number(updatedBudget.overspent.minor)).toBeGreaterThan(0);
  } finally {
    await api.dispose();
  }
});

test('moves edited expenses between monthly periods and pages the ledger', async ({
  playwright,
}) => {
  const api = await newDemoContext(playwright.request);

  try {
    await login(api);
    const created = await graphql<{
      createBudget: { id: string; categories: { id: string }[] };
    }>(
      api,
      `
        mutation CreatePeriodBudget($input: CreateBudgetInput!) {
          createBudget(input: $input) {
            id
            categories {
              id
            }
          }
        }
      `,
      {
        input: {
          name: `Period test ${crypto.randomUUID()}`,
          type: 'MONTHLY',
          currency: 'SGD',
          amountMinor: '100000',
          startDate: '2030-01-01',
          endDate: null,
        },
      },
    );
    expect(created.errors).toBeUndefined();
    const budgetId = created.data!.createBudget.id;
    const categoryId = created.data!.createBudget.categories[0].id;

    const add = async (title: string, amountMinor: string, expenseDate: string) => {
      const result = await graphql<{ addExpense: { id: string } }>(
        api,
        `
          mutation AddPeriodExpense($input: AddExpenseInput!) {
            addExpense(input: $input) {
              id
            }
          }
        `,
        {
          input: {
            budgetId,
            categoryId,
            title,
            amountMinor,
            expenseDate,
            notes: null,
          },
        },
      );
      expect(result.errors).toBeUndefined();
      return result.data!.addExpense.id;
    };

    const movedExpenseId = await add('January first', '500', '2030-01-08');
    await add('January second', '700', '2030-01-09');

    const firstPage = await graphql<{
      expensePage: { items: { id: string }[]; nextCursor: string | null };
    }>(
      api,
      `
        query PeriodExpensePage($filter: ExpenseFilterInput!, $after: String) {
          expensePage(filter: $filter, first: 1, after: $after) {
            items {
              id
            }
            nextCursor
          }
        }
      `,
      { filter: { budgetId, dateFrom: '2030-01-01', dateTo: '2030-01-31' } },
    );
    expect(firstPage.data?.expensePage.items).toHaveLength(1);
    expect(firstPage.data?.expensePage.nextCursor).toBeTruthy();

    const secondPage = await graphql<{
      expensePage: { items: { id: string }[]; nextCursor: string | null };
    }>(
      api,
      `
        query PeriodExpensePage($filter: ExpenseFilterInput!, $after: String) {
          expensePage(filter: $filter, first: 1, after: $after) {
            items {
              id
            }
            nextCursor
          }
        }
      `,
      {
        filter: { budgetId, dateFrom: '2030-01-01', dateTo: '2030-01-31' },
        after: firstPage.data!.expensePage.nextCursor,
      },
    );
    expect(secondPage.data?.expensePage.items[0].id).not.toBe(
      firstPage.data?.expensePage.items[0].id,
    );

    const updated = await graphql<{ updateExpense: { id: string } }>(
      api,
      `
        mutation MovePeriodExpense($input: UpdateExpenseInput!) {
          updateExpense(input: $input) {
            id
          }
        }
      `,
      {
        input: {
          expenseId: movedExpenseId,
          budgetId,
          categoryId,
          title: 'Moved to February',
          amountMinor: '900',
          expenseDate: '2030-02-03',
          notes: null,
        },
      },
    );
    expect(updated.errors).toBeUndefined();

    const periods = await graphql<{
      january: { spent: { minor: string }; periodStart: string };
      february: { spent: { minor: string }; periodStart: string };
    }>(
      api,
      `
        query PeriodTotals($id: ID!) {
          january: budget(id: $id, periodStart: "2030-01-01") {
            spent {
              minor
            }
            periodStart
          }
          february: budget(id: $id, periodStart: "2030-02-01") {
            spent {
              minor
            }
            periodStart
          }
        }
      `,
      { id: budgetId },
    );
    expect(periods.data?.january).toEqual({ spent: { minor: '700' }, periodStart: '2030-01-01' });
    expect(periods.data?.february).toEqual({
      spent: { minor: '900' },
      periodStart: '2030-02-01',
    });

    const removed = await graphql<{ deleteExpense: boolean }>(
      api,
      'mutation DeletePeriodExpense($id: ID!) { deleteExpense(id: $id) }',
      { id: movedExpenseId },
    );
    expect(removed.data?.deleteExpense).toBe(true);
  } finally {
    await api.dispose();
  }
});

test('separates recurring and standalone analysis without losing advance payments', async ({
  playwright,
}) => {
  const api = await newDemoContext(playwright.request);

  try {
    await login(api);
    await reset(api);

    const createBudget = async (
      name: string,
      type: 'MONTHLY' | 'TEMPORARY',
      amountMinor: string,
      startDate: string,
      endDate: string | null,
    ) => {
      const result = await graphql<{
        createBudget: { id: string; categories: { id: string; name: string }[] };
      }>(
        api,
        `
          mutation CreateAnalysisBudget($input: CreateBudgetInput!) {
            createBudget(input: $input) {
              id
              categories {
                id
                name
              }
            }
          }
        `,
        {
          input: { name, type, currency: 'SGD', amountMinor, startDate, endDate },
        },
      );
      expect(result.errors).toBeUndefined();
      return result.data!.createBudget;
    };

    const addExpense = async (
      budgetId: string,
      categoryId: string,
      title: string,
      amountMinor: string,
      expenseDate: string,
    ) => {
      const result = await graphql<{ addExpense: { id: string } }>(
        api,
        `
          mutation AddAnalysisExpense($input: AddExpenseInput!) {
            addExpense(input: $input) {
              id
            }
          }
        `,
        {
          input: { budgetId, categoryId, title, amountMinor, expenseDate, notes: null },
        },
      );
      expect(result.errors).toBeUndefined();
      return result.data!.addExpense.id;
    };

    const monthly = await createBudget(
      `Analysis monthly ${crypto.randomUUID()}`,
      'MONTHLY',
      '100000',
      '2030-01-01',
      null,
    );
    const standalone = await createBudget(
      `Renovation ${crypto.randomUUID()}`,
      'TEMPORARY',
      '50000',
      '2030-03-10',
      '2030-03-20',
    );

    const recurringFood = monthly.categories.find((category) => category.name === 'Food')!;
    const standaloneFood = standalone.categories.find((category) => category.name === 'Food')!;
    await addExpense(monthly.id, recurringFood.id, 'January groceries', '1000', '2030-01-08');
    await addExpense(standalone.id, standaloneFood.id, 'Advance deposit', '3000', '2029-12-12');
    await addExpense(standalone.id, standaloneFood.id, 'Food for crew', '4000', '2030-03-12');
    const refundedExpenseId = await addExpense(
      standalone.id,
      standaloneFood.id,
      'Refunded deposit',
      '2000',
      '2025-02-10',
    );
    const refund = await graphql(
      api,
      'mutation RefundAnalysisExpense($input: CreateRefundInput!) { createRefund(input: $input) { id } }',
      { input: { expenseId: refundedExpenseId, kind: 'FULL', refundDate: '2025-03-10' } },
    );
    expect(refund.errors).toBeUndefined();

    const report = await graphql<{
      yearAnalysis: {
        availableYears: number[];
        currencies: {
          currency: string;
          planned: { minor: string };
          monthlySpent: { minor: string };
          tripSpent: { minor: string };
          totalSpent: { minor: string };
          months: {
            month: number;
            planned: { minor: string };
            monthlySpent: { minor: string };
            tripSpent: { minor: string };
          }[];
        }[];
        trips: {
          id: string;
          spent: { minor: string };
          cashFlowInYear: { minor: string };
        }[];
      };
    }>(
      api,
      `
        query IntegrationYearAnalysis($year: Int!) {
          yearAnalysis(year: $year) {
            availableYears
            currencies {
              currency
              planned {
                minor
              }
              monthlySpent {
                minor
              }
              tripSpent {
                minor
              }
              totalSpent {
                minor
              }
              categories {
                name
                spent {
                  minor
                }
              }
              recurringCategories {
                name
                spent {
                  minor
                }
              }
              standaloneCategories {
                name
                spent {
                  minor
                }
              }
              months {
                month
                planned {
                  minor
                }
                monthlySpent {
                  minor
                }
                tripSpent {
                  minor
                }
                recurringCategories {
                  name
                  spent {
                    minor
                  }
                }
                standaloneCategories {
                  name
                  spent {
                    minor
                  }
                }
              }
            }
            trips {
              id
              spent {
                minor
              }
              cashFlowInYear {
                minor
              }
            }
          }
        }
      `,
      { year: 2030 },
    );

    expect(report.errors).toBeUndefined();
    expect(report.data?.yearAnalysis.availableYears).toEqual(expect.arrayContaining([2029, 2030]));
    const sgd = report.data!.yearAnalysis.currencies.find((item) => item.currency === 'SGD')!;
    expect(sgd.planned.minor).toBe('1200000');
    expect(sgd.monthlySpent.minor).toBe('1000');
    expect(sgd.tripSpent.minor).toBe('4000');
    expect(sgd.totalSpent.minor).toBe('5000');
    expect(sgd).toMatchObject({
      categories: [{ name: 'Food', spent: { minor: '5000' } }],
      recurringCategories: [{ name: 'Food', spent: { minor: '1000' } }],
      standaloneCategories: [{ name: 'Food', spent: { minor: '4000' } }],
    });
    expect(sgd.months).toHaveLength(12);
    expect(sgd.months[0]).toMatchObject({
      recurringCategories: [{ name: 'Food', spent: { minor: '1000' } }],
      standaloneCategories: [],
    });
    expect(sgd.months[1]).toMatchObject({
      month: 2,
      planned: { minor: '100000' },
      monthlySpent: { minor: '0' },
      tripSpent: { minor: '0' },
    });
    expect(report.data?.yearAnalysis.trips).toContainEqual({
      id: standalone.id,
      spent: { minor: '7000' },
      cashFlowInYear: { minor: '4000' },
    });

    const periodQuery = `
      query StandalonePeriodAnalysis($year: Int!) {
        yearAnalysis(year: $year) {
          currencies {
            currency
            tripSpent { minor }
            standalonePaid { minor }
            standaloneRefunded { minor }
            months {
              standalonePaid { minor }
              standaloneRefunded { minor }
            }
          }
          trips { id }
        }
      }
    `;
    const bookingYear = await graphql<{
      yearAnalysis: {
        currencies: { currency: string; tripSpent: { minor: string } }[];
        trips: { id: string }[];
      };
    }>(api, periodQuery, { year: 2029 });
    const bookingCurrency = bookingYear.data!.yearAnalysis.currencies.find(
      (item) => item.currency === 'SGD',
    );
    expect(bookingCurrency?.tripSpent.minor).toBe('3000');
    expect(bookingYear.data?.yearAnalysis.trips.some((item) => item.id === standalone.id)).toBe(
      false,
    );

    const refundYear = await graphql<{
      yearAnalysis: { currencies: { currency: string; months: unknown[] }[] };
    }>(api, periodQuery, { year: 2025 });
    expect(refundYear.errors).toBeUndefined();
    const refundCurrency = refundYear.data!.yearAnalysis.currencies.find(
      (item) => item.currency === 'SGD',
    )!;
    expect(refundCurrency).toMatchObject({
      tripSpent: { minor: '0' },
      standalonePaid: { minor: '2000' },
      standaloneRefunded: { minor: '2000' },
    });
    expect(refundCurrency.months[1]).toMatchObject({
      standalonePaid: { minor: '2000' },
      standaloneRefunded: { minor: '0' },
    });
    expect(refundCurrency.months[2]).toMatchObject({
      standalonePaid: { minor: '0' },
      standaloneRefunded: { minor: '2000' },
    });

    const pastBudget = await createBudget(
      'Past event',
      'TEMPORARY',
      '25000',
      '2024-06-01',
      '2024-06-05',
    );
    const allTime = await graphql<{
      oneTimeBudgetAnalysis: {
        budgets: {
          id: string;
          status: string;
          planned: { minor: string };
          spent: { minor: string };
        }[];
        currencies: {
          currency: string;
          paid: { minor: string };
          refunded: { minor: string };
          spent: { minor: string };
        }[];
      };
    }>(
      api,
      `
        {
          oneTimeBudgetAnalysis {
            budgets {
              id
              status
              planned {
                minor
              }
              spent {
                minor
              }
            }
            currencies {
              currency
              paid {
                minor
              }
              refunded {
                minor
              }
              spent {
                minor
              }
              categories {
                name
                spent {
                  minor
                }
              }
            }
          }
        }
      `,
    );
    expect(allTime.errors).toBeUndefined();
    expect(allTime.data?.oneTimeBudgetAnalysis.budgets).toEqual(
      expect.arrayContaining([
        {
          id: standalone.id,
          status: 'ACTIVE',
          planned: { minor: '50000' },
          spent: { minor: '7000' },
        },
        { id: pastBudget.id, status: 'ACTIVE', planned: { minor: '25000' }, spent: { minor: '0' } },
      ]),
    );
    expect(allTime.data?.oneTimeBudgetAnalysis.budgets.some(({ id }) => id === monthly.id)).toBe(
      false,
    );
    expect(
      allTime.data?.oneTimeBudgetAnalysis.currencies.find(({ currency }) => currency === 'SGD'),
    ).toMatchObject({
      paid: { minor: '9000' },
      refunded: { minor: '2000' },
      spent: { minor: '7000' },
      categories: [{ name: 'Food', spent: { minor: '7000' } }],
    });
  } finally {
    await api.dispose();
  }
});

test('records, edits, and removes partial and full refunds safely', async ({ playwright }) => {
  const api = await newDemoContext(playwright.request);

  try {
    await login(api);
    await reset(api);

    const created = await graphql<{
      createBudget: { id: string; categories: { id: string }[] };
    }>(
      api,
      `
        mutation CreateRefundBudget($input: CreateBudgetInput!) {
          createBudget(input: $input) {
            id
            categories {
              id
            }
          }
        }
      `,
      {
        input: {
          name: `Refund test ${crypto.randomUUID()}`,
          type: 'MONTHLY',
          currency: 'USD',
          amountMinor: '100000',
          startDate: '2025-01-01',
          endDate: null,
        },
      },
    );
    expect(created.errors).toBeUndefined();
    const budgetId = created.data!.createBudget.id;
    const categoryId = created.data!.createBudget.categories[0].id;

    const expense = await graphql<{ addExpense: { id: string } }>(
      api,
      `
        mutation AddRefundedExpense($input: AddExpenseInput!) {
          addExpense(input: $input) {
            id
          }
        }
      `,
      {
        input: {
          budgetId,
          categoryId,
          title: 'Cancelled flight',
          amountMinor: '10000',
          expenseDate: '2025-12-20',
          notes: null,
        },
      },
    );
    const expenseId = expense.data!.addExpense.id;

    const partial = await graphql<{ createRefund: { id: string; amount: { minor: string } } }>(
      api,
      `
        mutation AddPartialRefund($input: CreateRefundInput!) {
          createRefund(input: $input) {
            id
            amount {
              minor
            }
          }
        }
      `,
      {
        input: {
          expenseId,
          kind: 'PARTIAL',
          amountMinor: '3000',
          refundDate: '2026-01-15',
          notes: 'First airline credit',
        },
      },
    );
    expect(partial.errors).toBeUndefined();
    expect(partial.data?.createRefund.amount.minor).toBe('3000');
    const partialRefundId = partial.data!.createRefund.id;

    const edited = await graphql<{ updateRefund: { amount: { minor: string } } }>(
      api,
      `
        mutation EditPartialRefund($input: UpdateRefundInput!) {
          updateRefund(input: $input) {
            amount {
              minor
            }
          }
        }
      `,
      {
        input: {
          refundId: partialRefundId,
          amountMinor: '2500',
          refundDate: '2026-01-16',
          notes: 'Corrected amount',
        },
      },
    );
    expect(edited.data?.updateRefund.amount.minor).toBe('2500');

    const full = await graphql<{ createRefund: { id: string; amount: { minor: string } } }>(
      api,
      `
        mutation AddRemainingRefund($input: CreateRefundInput!) {
          createRefund(input: $input) {
            id
            amount {
              minor
            }
          }
        }
      `,
      {
        input: {
          expenseId,
          kind: 'FULL',
          amountMinor: null,
          refundDate: '2026-02-02',
          notes: null,
        },
      },
    );
    expect(full.errors).toBeUndefined();
    expect(full.data?.createRefund.amount.minor).toBe('7500');
    const fullRefundId = full.data!.createRefund.id;

    const state = await graphql<{
      expenses: {
        id: string;
        refundStatus: string | null;
        refundedAmount: { minor: string };
        netAmount: { minor: string };
        refunds: { id: string; amount: { minor: string }; refundDate: string }[];
      }[];
      budget: {
        grossSpent: { minor: string };
        refunded: { minor: string };
        spent: { minor: string };
      };
    }>(
      api,
      `
        query RefundState($budgetId: ID!) {
          expenses(budgetId: $budgetId) {
            id
            refundStatus
            refundedAmount {
              minor
            }
            netAmount {
              minor
            }
            refunds {
              id
              amount {
                minor
              }
              refundDate
            }
          }
          budget(id: $budgetId, periodStart: "2025-12-01") {
            grossSpent {
              minor
            }
            refunded {
              minor
            }
            spent {
              minor
            }
          }
        }
      `,
      { budgetId },
    );
    const refundedExpense = state.data!.expenses.find((item) => item.id === expenseId)!;
    expect(refundedExpense).toMatchObject({
      refundStatus: 'FULL',
      refundedAmount: { minor: '10000' },
      netAmount: { minor: '0' },
    });
    expect(refundedExpense.refunds).toHaveLength(2);
    expect(state.data?.budget).toEqual({
      grossSpent: { minor: '10000' },
      refunded: { minor: '10000' },
      spent: { minor: '0' },
    });

    const jsonExport = await api.get('/api/export?format=json');
    expect(jsonExport.ok()).toBe(true);
    await expect(jsonExport.json()).resolves.toMatchObject({
      formatVersion: 2,
      refunds: expect.arrayContaining([
        expect.objectContaining({ expense_id: expenseId, amount_minor: 2500 }),
        expect.objectContaining({ expense_id: expenseId, amount_minor: 7500 }),
      ]),
    });
    const csvExport = await api.get('/api/export?format=csv');
    expect(csvExport.ok()).toBe(true);
    const csv = await csvExport.text();
    expect(csv).toContain('transaction_type,transaction_date');
    expect(csv).toContain('"REFUND"');
    expect(csv).toContain('"Refund · Cancelled flight"');

    const extraRefund = await graphql(
      api,
      `
        mutation AddExcessRefund($input: CreateRefundInput!) {
          createRefund(input: $input) {
            id
          }
        }
      `,
      {
        input: {
          expenseId,
          kind: 'PARTIAL',
          amountMinor: '1',
          refundDate: '2026-02-03',
          notes: null,
        },
      },
    );
    expect(extraRefund.errors?.[0]?.message).toContain('fully refunded');

    const deleteOriginal = await graphql(
      api,
      'mutation DeleteRefundedExpense($id: ID!) { deleteExpense(id: $id) }',
      { id: expenseId },
    );
    expect(deleteOriginal.errors?.[0]?.message).toContain('Delete the recorded refunds');

    const cashFlow = await graphql<{
      originalYear: { currencies: { currency: string; monthlySpent: { minor: string } }[] };
      refundYear: { currencies: { currency: string; monthlySpent: { minor: string } }[] };
    }>(
      api,
      `
        query RefundCashFlow {
          originalYear: yearAnalysis(year: 2025) {
            currencies {
              currency
              monthlySpent {
                minor
              }
            }
          }
          refundYear: yearAnalysis(year: 2026) {
            currencies {
              currency
              monthlySpent {
                minor
              }
            }
          }
        }
      `,
    );
    expect(
      cashFlow.data?.originalYear.currencies.find((item) => item.currency === 'USD')?.monthlySpent
        .minor,
    ).toBe('10000');
    expect(
      cashFlow.data?.refundYear.currencies.find((item) => item.currency === 'USD')?.monthlySpent
        .minor,
    ).toBe('-10000');

    const removedFull = await graphql<{ deleteRefund: boolean }>(
      api,
      'mutation DeleteFullRefund($id: ID!) { deleteRefund(id: $id) }',
      { id: fullRefundId },
    );
    expect(removedFull.data?.deleteRefund).toBe(true);

    const partialState = await graphql<{
      expenses: { id: string; refundStatus: string | null; netAmount: { minor: string } }[];
    }>(
      api,
      `
        query PartialRefundState($budgetId: ID!) {
          expenses(budgetId: $budgetId) {
            id
            refundStatus
            netAmount {
              minor
            }
          }
        }
      `,
      { budgetId },
    );
    expect(partialState.data?.expenses.find((item) => item.id === expenseId)).toMatchObject({
      refundStatus: 'PARTIAL',
      netAmount: { minor: '7500' },
    });

    const removedPartial = await graphql<{ deleteRefund: boolean }>(
      api,
      'mutation DeletePartialRefund($id: ID!) { deleteRefund(id: $id) }',
      { id: partialRefundId },
    );
    expect(removedPartial.data?.deleteRefund).toBe(true);
  } finally {
    await api.dispose();
  }
});
