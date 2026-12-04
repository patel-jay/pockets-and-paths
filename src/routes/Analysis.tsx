import { useState, type KeyboardEvent } from 'react';
import { ArrowUpRight, CalendarRange, WalletCards } from 'lucide-react';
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
import { useProfile, useYearAnalysis } from '../lib/queries';
import type { YearCurrencyAnalysis, YearStandaloneBudgetAnalysis } from '../types/app';

const budgetTabs = [
  { id: 'recurring', label: 'Recurring budgets' },
  { id: 'standalone', label: 'Standalone budgets' },
] as const;

type BudgetTab = (typeof budgetTabs)[number]['id'];

const recurringBars = [
  { key: 'planned', label: 'Planned', color: '#a9bbb4' },
  { key: 'monthlySpent', label: 'Net spending', color: '#2e7064' },
] as const;

const standaloneBars = [
  { key: 'standalonePaid', label: 'Payments', color: '#2e7064' },
  { key: 'standaloneRefunded', label: 'Refunds', color: '#e8795d' },
] as const;

const standaloneColumns = [
  ...standaloneBars,
  { key: 'standaloneSpent', label: 'Net spending' },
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
  const query = useYearAnalysis(selectedYear);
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

  if (query.isLoading) return <LoadingState label="Loading yearly analysis…" />;
  if (query.isError)
    return <ErrorState message={query.error.message} retry={() => query.refetch()} />;

  const analysis = query.data?.yearAnalysis;
  if (!analysis) return null;

  const yearLabel = analysis.isCurrentYear ? 'Year to date' : 'Full year';
  const monthLabels = Array.from({ length: analysis.monthsIncluded }, (_, index) =>
    monthLabel(`${selectedYear}-${String(index + 1).padStart(2, '0')}-01`, locale, 'long'),
  );

  return (
    <>
      <PageHeader eyebrow="Patterns over time" title="Yearly analysis" />

      <section className="analysis-toolbar" aria-label="Analysis period">
        <div className="analysis-toolbar__intro">
          <CalendarRange size={20} aria-hidden="true" />
          <strong>
            {selectedYear} · {monthLabels[selectedMonth - 1] ?? yearLabel}
          </strong>
        </div>
        <label>
          <span>Year</span>
          <select
            value={selectedYear}
            onChange={(event) => {
              setSelectedYear(Number(event.target.value));
              setSelectedMonth(0);
            }}
          >
            {analysis.availableYears.map((year) => (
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
      </section>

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
          {activeTab === id && (
            <>
              <PeriodReports
                currencies={analysis.currencies}
                tab={id}
                locale={locale}
                selectedMonth={selectedMonth}
              />
              {id === 'standalone' && (
                <FullBudgetTotals
                  budgets={analysis.standaloneBudgets}
                  year={selectedYear}
                  locale={locale}
                />
              )}
            </>
          )}
        </div>
      ))}
    </>
  );
}

function PeriodReports({
  currencies,
  tab,
  locale,
  selectedMonth,
}: {
  currencies: YearCurrencyAnalysis[];
  tab: BudgetTab;
  locale: string;
  selectedMonth: number;
}) {
  const reports = currencies.filter((currency) => {
    const period = reportPeriod(currency, selectedMonth);
    return tab === 'recurring'
      ? period.hasRecurringActivity
      : Number(period.standalonePaid.minor) > 0 || Number(period.standaloneRefunded.minor) > 0;
  });

  if (reports.length === 0) {
    return tab === 'recurring' ? (
      <EmptyState
        title="No recurring budget activity in this period"
        copy="Choose a different period or add a recurring budget to start tracking your spending."
      />
    ) : (
      <EmptyState
        title="No standalone payments or refunds in this period"
        copy="Choose a different period to see when payments or refunds were recorded."
      />
    );
  }

  return (
    <div className="analysis-currencies">
      {reports.map((currency) => (
        <CurrencyReport
          key={currency.currency}
          currency={currency}
          tab={tab}
          locale={locale}
          selectedMonth={selectedMonth}
        />
      ))}
    </div>
  );
}

function CurrencyReport({
  currency,
  tab,
  locale,
  selectedMonth,
}: {
  currency: YearCurrencyAnalysis;
  tab: BudgetTab;
  locale: string;
  selectedMonth: number;
}) {
  const isRecurring = tab === 'recurring';
  const period = reportPeriod(currency, selectedMonth);
  const format = (minor: string | number) => formatMoney(minor, currency.currency, locale);
  const planned = Number(period.planned.minor);
  const spent = Number(period.monthlySpent.minor);
  const isOverBudget = spent > planned;
  const categories = isRecurring ? period.recurringCategories : period.standaloneCategories;
  const visibleMonths = selectedMonth
    ? currency.months.filter((month) => month.month === selectedMonth)
    : currency.months;
  const bars = isRecurring ? recurringBars : standaloneBars;
  const columns = isRecurring ? recurringBars : standaloneColumns;
  const chartData = visibleMonths.map((month) => ({
    name: monthLabel(month.periodStart, locale),
    planned: Number(month.planned.minor),
    monthlySpent: Number(month.monthlySpent.minor),
    standalonePaid: Number(month.standalonePaid.minor),
    standaloneRefunded: Number(month.standaloneRefunded.minor),
  }));

  return (
    <article className="analysis-report">
      <header className="analysis-report__header">
        <div>
          <span>{currency.currency}</span>
          <h2>{isRecurring ? 'Plan vs. spending' : 'Spending in this period'}</h2>
        </div>
        <p>Net spending is payments made minus refunds received in the selected period.</p>
      </header>

      <div className="analysis-metrics">
        {isRecurring ? (
          <>
            <ReportMetric label="Planned" value={format(planned)} />
            <ReportMetric label="Net spending" value={format(spent)} />
            <ReportMetric
              label={isOverBudget ? 'Over budget' : 'Remaining'}
              value={format(isOverBudget ? spent - planned : planned - Math.max(spent, 0))}
              tone={isOverBudget ? 'danger' : 'positive'}
            />
          </>
        ) : (
          <>
            <ReportMetric label="Payments" value={format(period.standalonePaid.minor)} />
            <ReportMetric label="Refunds" value={format(period.standaloneRefunded.minor)} />
            <ReportMetric label="Net spending" value={format(period.standaloneSpent.minor)} />
          </>
        )}
      </div>

      <div className="analysis-report__body">
        <div className="analysis-chart">
          <ResponsiveContainer width="100%" height={310}>
            <BarChart
              data={chartData}
              title={`${currency.currency} ${isRecurring ? 'recurring budget' : 'standalone budget'} chart`}
              maxBarSize={36}
              margin={{ top: 10, right: 8, bottom: 0, left: 0 }}
            >
              <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#dddcd4" />
              <XAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#687873', fontSize: 12 }}
              />
              <YAxis
                width={64}
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#687873', fontSize: 11 }}
                tickFormatter={(value) => compactMoney(Number(value), currency.currency, locale)}
              />
              <Tooltip
                cursor={{ fill: 'rgba(207, 225, 215, 0.28)' }}
                formatter={(value) => format(String(value))}
              />
              <Legend iconType="circle" iconSize={8} />
              {bars.map(({ key, label, color }) => (
                <Bar key={key} dataKey={key} name={label} fill={color} radius={[5, 5, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="analysis-categories">
          <h3>{isRecurring ? 'Top recurring categories' : 'Top standalone categories'}</h3>
          {categories.length === 0 ? (
            <p className="analysis-muted">
              No categories had net spending above zero in this period.
            </p>
          ) : (
            <ol>
              {categories.slice(0, 6).map((category) => (
                <li key={category.name}>
                  <strong>{category.name}</strong>
                  <b>{format(category.spent.minor)}</b>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <div className="analysis-table-wrap">
        <table
          className="analysis-table"
          aria-label={`${currency.currency} monthly ${tab} budget totals`}
        >
          <thead>
            <tr>
              <th scope="col">Month</th>
              {columns.map(({ key, label }) => (
                <th key={key} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleMonths.map((month) => (
              <tr key={month.month}>
                <th scope="row">{monthLabel(month.periodStart, locale, 'long')}</th>
                {columns.map(({ key }) => (
                  <td key={key}>{format(month[key].minor)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function FullBudgetTotals({
  budgets,
  year,
  locale,
}: {
  budgets: YearStandaloneBudgetAnalysis[];
  year: number;
  locale: string;
}) {
  return (
    <section className="analysis-budgets" aria-labelledby="full-budget-totals">
      <div className="section-heading">
        <h2 id="full-budget-totals">Full budget totals</h2>
      </div>
      <p className="analysis-section-copy">
        Budgets starting in {year}. Totals include all payments and refunds linked to each budget,
        even outside the selected period.
      </p>
      {budgets.length === 0 ? (
        <EmptyState
          title={`No standalone budgets start in ${year}`}
          copy="Payments and refunds for budgets starting in other years can still appear above."
        />
      ) : (
        <div className="analysis-budget-grid">
          {budgets.map((budget) => (
            <article
              className={`analysis-budget${budget.isOverBudget ? ' analysis-budget--over' : ''}`}
              key={budget.id}
            >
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
                  <dt>Budget</dt>
                  <dd>{formatMoney(budget.planned.minor, budget.currency, locale)}</dd>
                </div>
                <div>
                  <dt>Payments</dt>
                  <dd>{formatMoney(budget.grossSpent.minor, budget.currency, locale)}</dd>
                </div>
                <div>
                  <dt>Refunds</dt>
                  <dd>{formatMoney(budget.refunded.minor, budget.currency, locale)}</dd>
                </div>
                <div>
                  <dt>Net spending</dt>
                  <dd>{formatMoney(budget.spent.minor, budget.currency, locale)}</dd>
                </div>
                <div>
                  <dt>{budget.isOverBudget ? 'Over budget' : 'Remaining'}</dt>
                  <dd className={budget.isOverBudget ? 'status-over' : undefined}>
                    {formatMoney(
                      (budget.isOverBudget ? budget.overspent : budget.remaining).minor,
                      budget.currency,
                      locale,
                    )}
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
