import { useState, type KeyboardEvent } from 'react';
import { ArrowUpRight, WalletCards } from 'lucide-react';
import { Link } from 'react-router';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncState';
import { PageHeader } from '../components/PageHeader';
import { currencyFractionDigits, formatBudgetPeriod, formatMoney } from '../lib/money';
import { useOneTimeBudgetAnalysis, useProfile, useYearAnalysis } from '../lib/queries';
import type {
  OneTimeBudgetAnalysis,
  OneTimeBudgetTotals,
  YearCategoryTotal,
  YearCurrencyAnalysis,
  YearMonthAnalysis,
} from '../types/app';

const budgetTabs = [
  { id: 'recurring', label: 'Monthly budgets' },
  { id: 'standalone', label: 'One-time budgets' },
] as const;

type BudgetTab = (typeof budgetTabs)[number]['id'];

const recurringColumns = [
  { key: 'planned', label: 'Planned' },
  { key: 'monthlySpent', label: 'Net spending' },
] as const;

function monthLabel(periodStart: string, locale: string, style: 'short' | 'long' = 'short') {
  return new Intl.DateTimeFormat(locale, { month: style, timeZone: 'UTC' }).format(
    new Date(`${periodStart}T00:00:00Z`),
  );
}

function compactMoney(minor: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(minor / 10 ** currencyFractionDigits(currency));
}

function ReportMetric({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className={`analysis-metric${tone ? ` analysis-metric--${tone}` : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function reportPeriod(currency: YearCurrencyAnalysis, selectedMonth: number) {
  return currency.months.find((month) => month.month === selectedMonth) ?? currency;
}

export function AnalysisPage() {
  const currentYear = new Date().getUTCFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedMonth, setSelectedMonth] = useState(0);
  const [activeTab, setActiveTab] = useState<BudgetTab>('recurring');
  const monthlyQuery = useYearAnalysis(selectedYear, activeTab === 'recurring');
  const oneTimeQuery = useOneTimeBudgetAnalysis(activeTab === 'standalone');
  const profileQuery = useProfile();
  const locale = profileQuery.data?.profile.locale ?? 'en-IN';

  function handleTabKey(event: KeyboardEvent<HTMLDivElement>) {
    const tabIndex = budgetTabs.findIndex((tab) => tab.id === activeTab);
    let nextIndex: number;
    switch (event.key) {
      case 'ArrowLeft':
        nextIndex = (tabIndex + budgetTabs.length - 1) % budgetTabs.length;
        break;
      case 'ArrowRight':
        nextIndex = (tabIndex + 1) % budgetTabs.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = budgetTabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setActiveTab(budgetTabs[nextIndex].id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
  }

  const monthly = monthlyQuery.data?.yearAnalysis;
  const oneTime = oneTimeQuery.data?.oneTimeBudgetAnalysis;
  const yearLabel = monthly?.isCurrentYear ? 'Year to date' : 'Full year';
  const monthLabels = monthly?.monthsIncluded
    ? Array.from({ length: monthly.monthsIncluded }, (_, index) =>
        monthLabel(`${selectedYear}-${String(index + 1).padStart(2, '0')}-01`, locale, 'long'),
      )
    : [];

  return (
    <>
      <PageHeader title="Budget analysis" />

      <div
        className="analysis-tabs"
        role="tablist"
        aria-label="Budget type"
        onKeyDown={handleTabKey}
      >
        {budgetTabs.map(({ id, label }) => (
          <button
            key={id}
            id={`analysis-tab-${id}`}
            type="button"
            role="tab"
            aria-controls={`analysis-panel-${id}`}
            aria-selected={activeTab === id}
            tabIndex={activeTab === id ? 0 : -1}
            onClick={() => setActiveTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {budgetTabs.map(({ id }) => (
        <div
          key={id}
          id={`analysis-panel-${id}`}
          role="tabpanel"
          aria-labelledby={`analysis-tab-${id}`}
          tabIndex={0}
          hidden={activeTab !== id}
        >
          {activeTab === id && id === 'recurring' && (
            <>
              {monthlyQuery.isLoading && <LoadingState label="Loading monthly budgets…" />}
              {monthlyQuery.isError && (
                <ErrorState
                  message={monthlyQuery.error.message}
                  retry={() => monthlyQuery.refetch()}
                />
              )}
              {monthly && (
                <>
                  <div className="analysis-filters" role="group" aria-label="Analysis period">
                    <label>
                      <span>Year</span>
                      <select
                        value={selectedYear}
                        onChange={(event) => {
                          setSelectedYear(Number(event.target.value));
                          setSelectedMonth(0);
                        }}
                      >
                        {monthly.availableYears.map((year) => (
                          <option key={year} value={year}>
                            {year}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Period</span>
                      <select
                        value={selectedMonth}
                        onChange={(event) => setSelectedMonth(Number(event.target.value))}
                      >
                        <option value={0}>{yearLabel}</option>
                        {monthLabels.map((label, index) => (
                          <option key={index} value={index + 1}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <MonthlyReports
                    currencies={monthly.currencies}
                    locale={locale}
                    selectedMonth={selectedMonth}
                  />
                </>
              )}
            </>
          )}
          {activeTab === id && id === 'standalone' && (
            <>
              {oneTimeQuery.isLoading && <LoadingState label="Loading one-time budgets…" />}
              {oneTimeQuery.isError && (
                <ErrorState
                  message={oneTimeQuery.error.message}
                  retry={() => oneTimeQuery.refetch()}
                />
              )}
              {oneTime && (
                <>
                  <OneTimeBudgetReport budgets={oneTime.budgets} locale={locale} />
                  <OneTimeSpendingBreakdown currencies={oneTime.currencies} locale={locale} />
                </>
              )}
            </>
          )}
        </div>
      ))}
    </>
  );
}

function MonthlyReports({
  currencies,
  locale,
  selectedMonth,
}: {
  currencies: YearCurrencyAnalysis[];
  locale: string;
  selectedMonth: number;
}) {
  const reports = currencies.filter(
    (currency) => reportPeriod(currency, selectedMonth).hasRecurringActivity,
  );

  if (reports.length === 0) {
    return (
      <EmptyState
        title="No monthly budget activity"
        copy="Choose another period or create a monthly budget to get started."
      />
    );
  }

  return (
    <div className="analysis-currencies">
      {reports.map((currency) => (
        <MonthlyCurrencyReport
          key={currency.currency}
          currency={currency}
          locale={locale}
          selectedMonth={selectedMonth}
        />
      ))}
    </div>
  );
}

function MonthlyCurrencyReport({
  currency,
  locale,
  selectedMonth,
}: {
  currency: YearCurrencyAnalysis;
  locale: string;
  selectedMonth: number;
}) {
  const period = reportPeriod(currency, selectedMonth);
  const format = (minor: string | number) => formatMoney(minor, currency.currency, locale);
  const planned = Number(period.planned.minor);
  const spent = Number(period.monthlySpent.minor);
  const isOverBudget = spent > planned;
  const visibleMonths = selectedMonth
    ? currency.months.filter((month) => month.month === selectedMonth)
    : currency.months;

  return (
    <article className="analysis-report">
      <header className="analysis-report__header">
        <div>
          <span>{currency.currency}</span>
          <h2>Plan vs. spending</h2>
        </div>
        <p>Net spending is what you paid minus the refunds you received in this period.</p>
      </header>

      <div className="analysis-metrics">
        <ReportMetric label="Planned" value={format(planned)} />
        <ReportMetric label="Net spending" value={format(spent)} />
        <ReportMetric
          label={isOverBudget ? 'Over budget' : 'Remaining'}
          value={format(isOverBudget ? spent - planned : planned - Math.max(spent, 0))}
          tone={isOverBudget ? 'danger' : 'positive'}
        />
      </div>

      <div className="analysis-report__body">
        <PlannedSpendingChart
          data={visibleMonths.map((month) => ({
            name: monthLabel(month.periodStart, locale),
            planned: Number(month.planned.minor),
            spent: Number(month.monthlySpent.minor),
          }))}
          currency={currency.currency}
          locale={locale}
          label={`${currency.currency} monthly budget chart`}
          spentLabel="Net spending"
        />
        <TopCategories
          title="Top monthly categories"
          categories={period.recurringCategories}
          format={format}
        />
      </div>

      <MonthTable
        label={`${currency.currency} monthly budgets by month`}
        months={visibleMonths}
        locale={locale}
        format={format}
      />
    </article>
  );
}

function OneTimeSpendingBreakdown({
  currencies,
  locale,
}: {
  currencies: OneTimeBudgetAnalysis['currencies'];
  locale: string;
}) {
  const reports = currencies.filter(({ paid }) => paid.minor !== '0');
  if (reports.length === 0) return null;

  return (
    <div className="analysis-currencies">
      {reports.map(({ currency, paid, refunded, spent, categories }) => {
        const format = (minor: string) => formatMoney(minor, currency, locale);
        return (
          <article className="analysis-report" key={currency}>
            <header className="analysis-report__header">
              <div>
                <span>{currency}</span>
                <h2>Spending breakdown</h2>
              </div>
              <p>All payments and refunds for your one-time budgets in {currency}.</p>
            </header>
            <div className="analysis-metrics">
              <ReportMetric label="Payments" value={format(paid.minor)} />
              <ReportMetric label="Refunds" value={format(refunded.minor)} />
              <ReportMetric label="Net spending" value={format(spent.minor)} />
            </div>
            <div className="analysis-report__body analysis-report__body--breakdown">
              <TopCategories
                title="Top one-time categories"
                categories={categories}
                format={format}
                showBars
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}

type PlannedSpendingPoint = {
  name: string;
  planned: number;
  spent: number;
};

function PlannedSpendingChart({
  data,
  currency,
  locale,
  label,
  spentLabel,
  showBudgetNames = false,
}: {
  data: PlannedSpendingPoint[];
  currency: string;
  locale: string;
  label: string;
  spentLabel: string;
  showBudgetNames?: boolean;
}) {
  return (
    <figure
      className={`analysis-chart${showBudgetNames ? ' analysis-chart--scrollable' : ''}`}
      aria-label={label}
      tabIndex={showBudgetNames && data.length > 1 ? 0 : undefined}
    >
      <div
        className="analysis-chart__plot"
        style={
          showBudgetNames && data.length > 1 ? { minWidth: data.length * 140 + 64 } : undefined
        }
      >
        <ResponsiveContainer width="100%" height={showBudgetNames ? 220 : 310}>
          <BarChart
            data={data}
            title={label}
            maxBarSize={36}
            margin={{ top: 10, right: 8, bottom: 0, left: 0 }}
          >
            <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#dddcd4" />
            <XAxis
              dataKey="name"
              axisLine={false}
              tickLine={false}
              interval={showBudgetNames ? 0 : undefined}
              tickFormatter={
                showBudgetNames
                  ? (name: string) => (name.length > 16 ? name.slice(0, 15) + '…' : name)
                  : undefined
              }
              tick={{ fill: '#687873', fontSize: 12 }}
            />
            <YAxis
              width={64}
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#687873', fontSize: 11 }}
              tickFormatter={(value) => compactMoney(Number(value), currency, locale)}
            />
            <Tooltip
              cursor={{ fill: 'rgba(207, 225, 215, 0.28)' }}
              formatter={(value) => formatMoney(String(value), currency, locale)}
            />
            <Legend iconType="circle" iconSize={8} />
            <Bar dataKey="planned" name="Planned" fill="#a9bbb4" radius={[5, 5, 0, 0]} />
            <Bar dataKey="spent" name={spentLabel} fill="#2e7064" radius={[5, 5, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

function TopCategories({
  title,
  categories,
  format,
  showBars = false,
}: {
  title: string;
  categories: YearCategoryTotal[];
  format: (minor: string) => string;
  showBars?: boolean;
}) {
  const topCategories = categories.slice(0, 6);
  const highestSpending = Number(topCategories[0]?.spent.minor ?? 0);

  return (
    <div className="analysis-categories">
      <h3>{title}</h3>
      {topCategories.length === 0 ? (
        <p className="analysis-muted">No categories had net spending above zero.</p>
      ) : (
        <ol>
          {topCategories.map((category) => (
            <li key={category.name}>
              <div className="analysis-category-row">
                <strong>{category.name}</strong>
                <b>{format(category.spent.minor)}</b>
              </div>
              {showBars && highestSpending > 0 && (
                <div className="analysis-category-bar" aria-hidden="true">
                  <span
                    style={{ width: `${(Number(category.spent.minor) / highestSpending) * 100}%` }}
                  />
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function MonthTable({
  label,
  months,
  locale,
  format,
}: {
  label: string;
  months: YearMonthAnalysis[];
  locale: string;
  format: (minor: string) => string;
}) {
  return (
    <div className="analysis-table-wrap">
      <table className="analysis-table" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Month</th>
            {recurringColumns.map(({ key, label }) => (
              <th key={key} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={month.month}>
              <th scope="row">{monthLabel(month.periodStart, locale, 'long')}</th>
              {recurringColumns.map(({ key }) => (
                <td key={key}>{format(month[key].minor)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OneTimeBudgetReport({
  budgets,
  locale,
}: {
  budgets: OneTimeBudgetTotals[];
  locale: string;
}) {
  const budgetsByCurrency = new Map<string, OneTimeBudgetTotals[]>();
  for (const budget of budgets) {
    const group = budgetsByCurrency.get(budget.currency);
    if (group) group.push(budget);
    else budgetsByCurrency.set(budget.currency, [budget]);
  }

  return (
    <section className="analysis-budgets" aria-labelledby="one-time-plan-vs-spending">
      <div className="section-heading">
        <h2 id="one-time-plan-vs-spending">Plan vs. spending</h2>
      </div>
      <p className="analysis-section-copy">
        Full totals for each budget, including payments made before it starts.
      </p>
      {budgets.length === 0 ? (
        <EmptyState
          title="No one-time budgets yet"
          copy="Create a one-time budget for a trip, event, or other project to get started."
        />
      ) : (
        <div className="analysis-currencies">
          {Array.from(budgetsByCurrency, ([currency, group]) => (
            <div className="analysis-budget-group" key={currency}>
              <div className="analysis-report analysis-budget-chart">
                <header className="analysis-report__header">
                  <div>
                    <span>{currency}</span>
                  </div>
                </header>
                <PlannedSpendingChart
                  data={group.map((budget) => ({
                    name: budget.name,
                    planned: Number(budget.planned.minor),
                    spent: Number(budget.spent.minor),
                  }))}
                  currency={currency}
                  locale={locale}
                  label={`${currency} one-time budget plan vs. spending`}
                  spentLabel="Spent"
                  showBudgetNames
                />
              </div>
              <div className="analysis-budget-list">
                {group.map((budget) => (
                  <OneTimeBudgetComparison key={budget.id} budget={budget} locale={locale} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function OneTimeBudgetComparison({
  budget,
  locale,
}: {
  budget: OneTimeBudgetTotals;
  locale: string;
}) {
  const format = (minor: string) => formatMoney(minor, budget.currency, locale);
  const percentSpent = (Number(budget.spent.minor) / Number(budget.planned.minor)) * 100;
  const meterValue = Math.max(0, Math.min(100, percentSpent));
  const balance = budget.isOverBudget ? budget.overspent : budget.remaining;

  return (
    <article className={`analysis-budget${budget.isOverBudget ? ' analysis-budget--over' : ''}`}>
      <header>
        <span className="analysis-budget__icon">
          <WalletCards size={18} aria-hidden="true" />
        </span>
        <div>
          <h3>{budget.name}</h3>
          <p>
            {formatBudgetPeriod(budget.startDate, budget.endDate, 'TEMPORARY', locale)} ·{' '}
            {budget.currency}
          </p>
        </div>
        <Link to={`/budgets/${budget.id}`} aria-label={`Open ${budget.name}`}>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      </header>
      <dl>
        <div>
          <dt>Planned</dt>
          <dd>{format(budget.planned.minor)}</dd>
        </div>
        <div>
          <dt>Spent</dt>
          <dd>{format(budget.spent.minor)}</dd>
        </div>
        <div>
          <dt>{budget.isOverBudget ? 'Over budget' : 'Remaining'}</dt>
          <dd className={budget.isOverBudget ? 'status-over' : undefined}>
            {format(balance.minor)}
          </dd>
        </div>
      </dl>
      <div
        className={`progress-track${budget.isOverBudget ? ' progress-track--over' : ''}`}
        role="meter"
        aria-label={`${budget.name} spending`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={meterValue}
        aria-valuetext={`${Math.round(percentSpent)}% of the planned budget spent`}
      >
        <span style={{ width: `${meterValue}%` }} />
      </div>
    </article>
  );
}
