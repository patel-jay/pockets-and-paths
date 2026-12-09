import { DomainError } from '../errors';
import type {
  BudgetStatus,
  BudgetType,
  OneTimeBudgetAnalysis,
  YearAnalysis,
  YearCategoryTotal,
  YearCurrencyAnalysis,
  YearTripAnalysis,
} from '../types';
import { ensureViewerYearPeriods } from './periods';

interface AmountRow {
  month: string;
  currency: string;
  amount_minor: number;
}

interface CategoryAmountRow extends AmountRow {
  name: string;
  budget_type: BudgetType;
}

interface StandaloneAmountRow extends AmountRow {
  paid_minor: number;
  refunded_minor: number;
}

interface OneTimeBudgetRow {
  id: string;
  name: string;
  reporting_currency: string;
  start_date: string;
  end_date: string | null;
  status: BudgetStatus;
  amount_minor: number;
  gross_spent_minor: number;
  refunded_minor: number;
  spent_minor: number;
}

function requireReportYear(year: number): number {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) {
    throw new DomainError('Choose a year between 1900 and 2200.');
  }
  return year;
}

function addCategory(target: YearCategoryTotal[], name: string, spentMinor: number): void {
  const existing = target.find((category) => category.name === name);
  if (existing) existing.spentMinor += spentMinor;
  else target.push({ name, spentMinor });
}

function rankCategories(categories: YearCategoryTotal[]): YearCategoryTotal[] {
  return categories
    .filter((category) => category.spentMinor > 0)
    .sort((a, b) => b.spentMinor - a.spentMinor || a.name.localeCompare(b.name));
}

function createCurrencyAnalysis(
  currency: string,
  year: number,
  monthsIncluded: number,
): YearCurrencyAnalysis {
  return {
    currency,
    hasRecurringActivity: false,
    plannedMinor: 0,
    monthlySpentMinor: 0,
    tripSpentMinor: 0,
    standalonePaidMinor: 0,
    standaloneRefundedMinor: 0,
    totalSpentMinor: 0,
    remainingMinor: 0,
    overspentMinor: 0,
    months: Array.from({ length: monthsIncluded }, (_, index) => ({
      month: index + 1,
      periodStart: `${year}-${String(index + 1).padStart(2, '0')}-01`,
      hasRecurringActivity: false,
      plannedMinor: 0,
      monthlySpentMinor: 0,
      tripSpentMinor: 0,
      standalonePaidMinor: 0,
      standaloneRefundedMinor: 0,
      totalSpentMinor: 0,
      categories: [],
      recurringCategories: [],
      standaloneCategories: [],
    })),
    categories: [],
    recurringCategories: [],
    standaloneCategories: [],
  };
}

function monthNumber(month: string): number {
  return Number(month.slice(5, 7));
}

function budgetTotals(budget: OneTimeBudgetRow) {
  const plannedMinor = Number(budget.amount_minor);
  const spentMinor = Number(budget.spent_minor);
  return {
    id: budget.id,
    name: budget.name,
    currency: budget.reporting_currency,
    startDate: budget.start_date,
    endDate: budget.end_date,
    status: budget.status,
    plannedMinor,
    grossSpentMinor: Number(budget.gross_spent_minor),
    refundedMinor: Number(budget.refunded_minor),
    spentMinor,
    remainingMinor: Math.max(plannedMinor - spentMinor, 0),
    overspentMinor: Math.max(spentMinor - plannedMinor, 0),
  };
}

export async function getOneTimeBudgetAnalysis(
  db: D1Database,
  viewerId: string,
): Promise<OneTimeBudgetAnalysis> {
  const [budgetRows, categoryRows] = await Promise.all([
    db
      .prepare(
        `WITH spending AS (
           SELECT e.budget_id,
                  SUM(e.converted_amount_minor) AS paid,
                  SUM(COALESCE((
                    SELECT SUM(r.amount_minor) FROM refunds r
                    WHERE r.expense_id = e.id AND r.viewer_id = e.viewer_id
                  ), 0)) AS refunded
           FROM expenses e
           JOIN budgets b ON b.id = e.budget_id AND b.viewer_id = e.viewer_id
           WHERE e.viewer_id = ? AND b.type = 'TEMPORARY'
           GROUP BY e.budget_id
         )
         SELECT b.id, b.name, b.reporting_currency, b.start_date, b.end_date, b.status,
                b.amount_minor, COALESCE(s.paid, 0) AS gross_spent_minor,
                COALESCE(s.refunded, 0) AS refunded_minor,
                COALESCE(s.paid - s.refunded, 0) AS spent_minor
         FROM budgets b
         LEFT JOIN spending s ON s.budget_id = b.id
         WHERE b.viewer_id = ? AND b.type = 'TEMPORARY'
         ORDER BY b.start_date DESC, b.name, b.id`,
      )
      .bind(viewerId, viewerId)
      .all<OneTimeBudgetRow>(),
    db
      .prepare(
        `SELECT b.reporting_currency AS currency, c.name,
                SUM(e.converted_amount_minor - COALESCE((
                  SELECT SUM(r.amount_minor) FROM refunds r
                  WHERE r.expense_id = e.id AND r.viewer_id = e.viewer_id
                ), 0)) AS spent_minor
         FROM expenses e
         JOIN budgets b ON b.id = e.budget_id AND b.viewer_id = e.viewer_id
         JOIN categories c ON c.id = e.category_id AND c.viewer_id = e.viewer_id
         WHERE e.viewer_id = ? AND b.type = 'TEMPORARY'
         GROUP BY b.reporting_currency, c.name`,
      )
      .bind(viewerId)
      .all<{ currency: string; name: string; spent_minor: number }>(),
  ]);

  const budgets = budgetRows.results.map(budgetTotals);
  const currencies = new Map<string, OneTimeBudgetAnalysis['currencies'][number]>();
  for (const budget of budgets) {
    let totals = currencies.get(budget.currency);
    if (!totals) {
      totals = {
        currency: budget.currency,
        paidMinor: 0,
        refundedMinor: 0,
        spentMinor: 0,
        categories: [],
      };
      currencies.set(budget.currency, totals);
    }
    totals.paidMinor += budget.grossSpentMinor;
    totals.refundedMinor += budget.refundedMinor;
    totals.spentMinor += budget.spentMinor;
  }

  for (const category of categoryRows.results) {
    currencies.get(category.currency)?.categories.push({
      name: category.name,
      spentMinor: Number(category.spent_minor),
    });
  }

  return {
    budgets,
    currencies: Array.from(currencies.values())
      .sort((a, b) => a.currency.localeCompare(b.currency))
      .map((totals) => ({ ...totals, categories: rankCategories(totals.categories) })),
  };
}

export async function getYearAnalysis(
  db: D1Database,
  viewerId: string,
  requestedYear: number,
): Promise<YearAnalysis> {
  const year = requireReportYear(requestedYear);
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const isCurrentYear = year === currentYear;
  const monthsIncluded = isCurrentYear ? now.getUTCMonth() + 1 : 12;
  const rangeStart = `${year}-01-01`;
  const rangeEnd = isCurrentYear
    ? new Date(Date.UTC(year, monthsIncluded, 1)).toISOString().slice(0, 10)
    : `${year + 1}-01-01`;

  if (year >= currentYear) {
    await ensureViewerYearPeriods(db, viewerId, year);
  }

  const [yearRows, plannedRows, monthlyRows, standaloneRows, categoryRows, tripBudgetRows] =
    await Promise.all([
      db
        .prepare(
          `WITH report_years(year) AS (
             SELECT substr(period_start, 1, 4) FROM budget_periods WHERE viewer_id = ?
             UNION
             SELECT substr(expense_date, 1, 4) FROM expenses WHERE viewer_id = ?
             UNION
             SELECT substr(refund_date, 1, 4) FROM refunds WHERE viewer_id = ?
             UNION
             SELECT substr(start_date, 1, 4) FROM budgets WHERE viewer_id = ?
             UNION
             SELECT ?
           )
           SELECT CAST(year AS INTEGER) AS year
           FROM report_years
           WHERE year GLOB '[0-9][0-9][0-9][0-9]'
           ORDER BY year DESC`,
        )
        .bind(viewerId, viewerId, viewerId, viewerId, String(currentYear))
        .all<{ year: number }>(),
      db
        .prepare(
          `SELECT substr(p.period_start, 1, 7) AS month,
                  b.reporting_currency AS currency,
                  SUM(p.amount_minor) AS amount_minor
           FROM budget_periods p
           JOIN budgets b ON b.id = p.budget_id AND b.viewer_id = p.viewer_id
           WHERE p.viewer_id = ? AND p.period_start >= ? AND p.period_start < ?
           GROUP BY month, currency`,
        )
        .bind(viewerId, rangeStart, rangeEnd)
        .all<AmountRow>(),
      db
        .prepare(
          `WITH transactions AS (
             SELECT e.expense_date AS transaction_date,
                    b.reporting_currency AS currency,
                    e.converted_amount_minor AS amount_minor
             FROM expenses e
             JOIN budgets b ON b.id = e.budget_id AND b.viewer_id = e.viewer_id
             WHERE e.viewer_id = ? AND b.type = 'MONTHLY'
             UNION ALL
             SELECT r.refund_date, b.reporting_currency, -r.amount_minor
             FROM refunds r
             JOIN expenses e ON e.id = r.expense_id AND e.viewer_id = r.viewer_id
             JOIN budgets b ON b.id = e.budget_id AND b.viewer_id = r.viewer_id
             WHERE r.viewer_id = ? AND b.type = 'MONTHLY'
           )
           SELECT substr(transaction_date, 1, 7) AS month,
                  currency, SUM(amount_minor) AS amount_minor
           FROM transactions
           WHERE transaction_date >= ? AND transaction_date < ?
           GROUP BY month, currency`,
        )
        .bind(viewerId, viewerId, rangeStart, rangeEnd)
        .all<AmountRow>(),
      db
        .prepare(
          `WITH transactions AS (
             SELECT e.expense_date AS transaction_date,
                    b.reporting_currency AS currency,
                    e.converted_amount_minor AS amount_minor
             FROM expenses e
             JOIN budgets b ON b.id = e.budget_id AND b.viewer_id = e.viewer_id
             WHERE e.viewer_id = ? AND b.type = 'TEMPORARY'
             UNION ALL
             SELECT r.refund_date, b.reporting_currency, -r.amount_minor
             FROM refunds r
             JOIN expenses e ON e.id = r.expense_id AND e.viewer_id = r.viewer_id
             JOIN budgets b ON b.id = e.budget_id AND b.viewer_id = r.viewer_id
             WHERE r.viewer_id = ? AND b.type = 'TEMPORARY'
           )
           SELECT substr(transaction_date, 1, 7) AS month,
                  currency, SUM(amount_minor) AS amount_minor,
                  SUM(CASE WHEN amount_minor > 0 THEN amount_minor ELSE 0 END) AS paid_minor,
                  SUM(CASE WHEN amount_minor < 0 THEN -amount_minor ELSE 0 END) AS refunded_minor
           FROM transactions
           WHERE transaction_date >= ? AND transaction_date < ?
           GROUP BY month, currency`,
        )
        .bind(viewerId, viewerId, rangeStart, rangeEnd)
        .all<StandaloneAmountRow>(),
      db
        .prepare(
          `WITH transactions AS (
             SELECT e.expense_date AS transaction_date,
                    b.reporting_currency AS currency,
                    b.type AS budget_type,
                    c.name,
                    e.converted_amount_minor AS amount_minor
             FROM expenses e
             JOIN budgets b ON b.id = e.budget_id AND b.viewer_id = e.viewer_id
             JOIN categories c ON c.id = e.category_id AND c.viewer_id = e.viewer_id
             WHERE e.viewer_id = ?
             UNION ALL
             SELECT r.refund_date, b.reporting_currency, b.type, c.name, -r.amount_minor
             FROM refunds r
             JOIN expenses e ON e.id = r.expense_id AND e.viewer_id = r.viewer_id
             JOIN budgets b ON b.id = e.budget_id AND b.viewer_id = r.viewer_id
             JOIN categories c ON c.id = e.category_id AND c.viewer_id = r.viewer_id
             WHERE r.viewer_id = ?
           )
           SELECT substr(transaction_date, 1, 7) AS month,
                  currency, budget_type, name, SUM(amount_minor) AS amount_minor
           FROM transactions
           WHERE transaction_date >= ? AND transaction_date < ?
           GROUP BY month, currency, budget_type, name`,
        )
        .bind(viewerId, viewerId, rangeStart, rangeEnd)
        .all<CategoryAmountRow>(),
      db
        .prepare(
          `SELECT b.id, b.name, b.reporting_currency, b.start_date, b.end_date,
                  b.status, b.amount_minor,
                  COALESCE((
                    SELECT SUM(e.converted_amount_minor) FROM expenses e
                    WHERE e.budget_id = b.id AND e.viewer_id = b.viewer_id
                  ), 0) AS gross_spent_minor,
                  COALESCE((
                    SELECT SUM(r.amount_minor) FROM refunds r
                    JOIN expenses e ON e.id = r.expense_id AND e.viewer_id = r.viewer_id
                    WHERE e.budget_id = b.id AND r.viewer_id = b.viewer_id
                  ), 0) AS refunded_minor,
                  COALESCE((
                    SELECT SUM(e.converted_amount_minor) FROM expenses e
                    WHERE e.budget_id = b.id AND e.viewer_id = b.viewer_id
                  ), 0) - COALESCE((
                    SELECT SUM(r.amount_minor) FROM refunds r
                    JOIN expenses e ON e.id = r.expense_id AND e.viewer_id = r.viewer_id
                    WHERE e.budget_id = b.id AND r.viewer_id = b.viewer_id
                  ), 0) AS spent_minor,
                  COALESCE((
                    SELECT SUM(e.converted_amount_minor) FROM expenses e
                    WHERE e.budget_id = b.id AND e.viewer_id = b.viewer_id
                      AND e.expense_date >= ? AND e.expense_date < ?
                  ), 0) - COALESCE((
                    SELECT SUM(r.amount_minor) FROM refunds r
                    JOIN expenses e ON e.id = r.expense_id AND e.viewer_id = r.viewer_id
                    WHERE e.budget_id = b.id AND r.viewer_id = b.viewer_id
                      AND r.refund_date >= ? AND r.refund_date < ?
                  ), 0) AS cash_flow_in_year_minor
           FROM budgets b
           WHERE b.viewer_id = ? AND b.type = 'TEMPORARY'
             AND b.start_date >= ? AND b.start_date < ?
           ORDER BY b.start_date ASC, b.name ASC`,
        )
        .bind(rangeStart, rangeEnd, rangeStart, rangeEnd, viewerId, rangeStart, `${year + 1}-01-01`)
        .all<OneTimeBudgetRow & { cash_flow_in_year_minor: number }>(),
    ]);

  const currencies = new Map<string, YearCurrencyAnalysis>();
  const getCurrency = (currency: string) => {
    let analysis = currencies.get(currency);
    if (!analysis) {
      analysis = createCurrencyAnalysis(currency, year, monthsIncluded);
      currencies.set(currency, analysis);
    }
    return analysis;
  };

  for (const row of plannedRows.results) {
    const analysis = getCurrency(row.currency);
    const month = analysis.months[monthNumber(row.month) - 1];
    if (month) {
      month.hasRecurringActivity = true;
      month.plannedMinor += Number(row.amount_minor);
    }
  }
  for (const row of monthlyRows.results) {
    const analysis = getCurrency(row.currency);
    const month = analysis.months[monthNumber(row.month) - 1];
    if (month) {
      month.hasRecurringActivity = true;
      month.monthlySpentMinor += Number(row.amount_minor);
    }
  }
  for (const row of standaloneRows.results) {
    const analysis = getCurrency(row.currency);
    const month = analysis.months[monthNumber(row.month) - 1];
    if (month) {
      month.tripSpentMinor += Number(row.amount_minor);
      month.standalonePaidMinor += Number(row.paid_minor);
      month.standaloneRefundedMinor += Number(row.refunded_minor);
    }
  }
  for (const row of categoryRows.results) {
    const analysis = getCurrency(row.currency);
    const amount = Number(row.amount_minor);
    const scopedCategories =
      row.budget_type === 'MONTHLY' ? 'recurringCategories' : 'standaloneCategories';
    addCategory(analysis.categories, row.name, amount);
    addCategory(analysis[scopedCategories], row.name, amount);
    const month = analysis.months[monthNumber(row.month) - 1];
    if (month) {
      addCategory(month.categories, row.name, amount);
      addCategory(month[scopedCategories], row.name, amount);
    }
  }

  const trips: YearTripAnalysis[] = tripBudgetRows.results.map((trip) => {
    getCurrency(trip.reporting_currency);
    return {
      ...budgetTotals(trip),
      cashFlowInYearMinor: Number(trip.cash_flow_in_year_minor),
    };
  });

  for (const analysis of currencies.values()) {
    for (const month of analysis.months) {
      month.totalSpentMinor = month.monthlySpentMinor + month.tripSpentMinor;
      month.categories = rankCategories(month.categories);
      month.recurringCategories = rankCategories(month.recurringCategories);
      month.standaloneCategories = rankCategories(month.standaloneCategories);
      analysis.hasRecurringActivity ||= month.hasRecurringActivity;
      analysis.plannedMinor += month.plannedMinor;
      analysis.monthlySpentMinor += month.monthlySpentMinor;
      analysis.tripSpentMinor += month.tripSpentMinor;
      analysis.standalonePaidMinor += month.standalonePaidMinor;
      analysis.standaloneRefundedMinor += month.standaloneRefundedMinor;
      analysis.totalSpentMinor += month.totalSpentMinor;
    }
    analysis.remainingMinor = Math.max(
      analysis.plannedMinor - Math.max(analysis.monthlySpentMinor, 0),
      0,
    );
    analysis.overspentMinor = Math.max(analysis.monthlySpentMinor - analysis.plannedMinor, 0);
    analysis.categories = rankCategories(analysis.categories);
    analysis.recurringCategories = rankCategories(analysis.recurringCategories);
    analysis.standaloneCategories = rankCategories(analysis.standaloneCategories);
  }

  const availableYears = new Set(yearRows.results.map((row) => Number(row.year)));
  availableYears.add(year);

  return {
    year,
    isCurrentYear,
    monthsIncluded,
    availableYears: [...availableYears].sort((a, b) => b - a),
    currencies: [...currencies.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    trips,
  };
}
