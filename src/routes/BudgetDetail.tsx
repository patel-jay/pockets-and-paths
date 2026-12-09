import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil, Plus, Shuffle } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Link, useParams, useSearchParams } from 'react-router';
import { AddExpenseModal } from '../components/AddExpenseModal';
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncState';
import { CategoryIcon } from '../components/CategoryIcon';
import { CategoryIconPicker } from '../components/CategoryIconPicker';
import { ExpenseList } from '../components/ExpenseList';
import { CategoryLimitModal } from '../components/CategoryLimitModal';
import { EditBudgetModal } from '../components/EditBudgetModal';
import { useAppActions } from '../lib/app-actions';
import {
  createCategoryMutation,
  graphqlRequest,
  splitCategoryLimitsMutation,
} from '../lib/graphql';
import { formatBudgetPeriod, formatMoney, parseMajorToMinor, todayIso } from '../lib/money';
import { queryKeys, useBudget, useProfile } from '../lib/queries';
import type { Category, Expense } from '../types/app';
import type { CreateCategoryInput } from '../types/inputs';
import {
  defaultCategoryIcon,
  suggestCategoryIcon,
  type CategoryIconKey,
} from '../../shared/category-icons';

const defaultCategoryColor = '#2e7064';

export function BudgetDetailPage() {
  const { budgetId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedMonth = searchParams.get('month');
  const query = useBudget(budgetId, selectedMonth ? `${selectedMonth}-01` : undefined);
  const profile = useProfile();
  const queryClient = useQueryClient();
  const { openExpense } = useAppActions();
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [categoryColor, setCategoryColor] = useState(defaultCategoryColor);
  const [categoryIcon, setCategoryIcon] = useState<CategoryIconKey>(defaultCategoryIcon);
  const [iconSelectedManually, setIconSelectedManually] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editingBudget, setEditingBudget] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [formError, setFormError] = useState('');
  const mutation = useMutation({
    mutationFn: (input: CreateCategoryInput) => graphqlRequest(createCategoryMutation, { input }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.budget(budgetId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.budgets });
      setCategoryColor(defaultCategoryColor);
      setCategoryIcon(defaultCategoryIcon);
      setIconSelectedManually(false);
      setShowCategoryForm(false);
    },
  });
  const splitMutation = useMutation({
    mutationFn: () => graphqlRequest(splitCategoryLimitsMutation, { budgetId }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.budget(budgetId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.budgets }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
      ]);
    },
  });

  if (query.isLoading) return <LoadingState label="Loading budget…" />;
  if (query.isError)
    return <ErrorState message={query.error.message} retry={() => query.refetch()} />;
  const budget = query.data?.budget;
  if (!budget) {
    return <EmptyState title="Budget not found" copy="Open Budgets to pick another one." />;
  }
  const locale = profile.data?.profile.locale ?? 'en-IN';
  const isArchived = budget.status === 'ARCHIVED';
  const canEditCategories =
    !isArchived &&
    (budget.type === 'TEMPORARY' || budget.periodStart?.slice(0, 7) === todayIso().slice(0, 7));

  const submitCategory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    const form = new FormData(event.currentTarget);
    try {
      const limit = String(form.get('limit')).trim();
      mutation.mutate({
        budgetId,
        name: String(form.get('name')).trim(),
        limitMinor: limit ? parseMajorToMinor(limit, budget.currency) : null,
        color: String(form.get('color')),
        icon: categoryIcon,
      });
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Check the category details.');
    }
  };

  const toggleCategoryForm = () => {
    if (showCategoryForm) {
      setCategoryColor(defaultCategoryColor);
      setCategoryIcon(defaultCategoryIcon);
      setIconSelectedManually(false);
      setFormError('');
    }
    setShowCategoryForm(!showCategoryForm);
  };

  const splitEvenly = () => {
    if (
      !window.confirm(
        'Split this budget evenly between categories? This replaces their current limits.',
      )
    )
      return;
    splitMutation.mutate();
  };

  return (
    <>
      <Link className="back-link" to="/budgets">
        <ArrowLeft size={16} />
        All budgets
      </Link>
      <header className="detail-header">
        <div>
          <div className="detail-header__eyebrow">
            <p className="eyebrow">
              {budget.type === 'MONTHLY' ? 'Monthly budget' : 'One-time budget'}
            </p>
            {isArchived && <span className="archived-label">Archived</span>}
          </div>
          <h1>{budget.name}</h1>
          <p>
            {formatBudgetPeriod(
              budget.type === 'MONTHLY'
                ? (budget.periodStart ?? budget.startDate)
                : budget.startDate,
              budget.endDate,
              budget.type,
              locale,
            )}{' '}
            · {budget.currency}
          </p>
          {budget.type === 'MONTHLY' && (
            <label className="period-picker">
              <span>View month</span>
              <input
                type="month"
                min={budget.startDate.slice(0, 7)}
                value={(budget.periodStart ?? budget.startDate).slice(0, 7)}
                onChange={(event) => {
                  const next = new URLSearchParams(searchParams);
                  if (event.target.value) next.set('month', event.target.value);
                  else next.delete('month');
                  setSearchParams(next);
                }}
              />
            </label>
          )}
        </div>
        <div className="detail-header__actions">
          <button className="secondary-button" type="button" onClick={() => setEditingBudget(true)}>
            <Pencil size={17} />
            Edit budget
          </button>
          {!isArchived && (
            <button className="primary-button" type="button" onClick={() => openExpense(budget.id)}>
              <Plus size={18} />
              Add expense
            </button>
          )}
        </div>
      </header>

      {isArchived && (
        <div className="archived-budget-notice" role="status">
          This budget is archived. You can still view its expenses and categories. Restore it to
          make changes.
        </div>
      )}
      {!isArchived && budget.type === 'MONTHLY' && !canEditCategories && (
        <div className="archived-budget-notice" role="status">
          You can still edit expenses for this month. Switch to the current month to change category
          limits.
        </div>
      )}

      <section className="detail-summary">
        <div>
          <span>Budget</span>
          <strong>{formatMoney(budget.amount.minor, budget.amount.currency, locale)}</strong>
        </div>
        <div>
          <span>{Number(budget.refunded.minor) > 0 ? 'Net spent' : 'Spent'}</span>
          <strong>{formatMoney(budget.spent.minor, budget.spent.currency, locale)}</strong>
          {Number(budget.refunded.minor) > 0 && (
            <small>
              {formatMoney(budget.refunded.minor, budget.refunded.currency, locale)} refunded
            </small>
          )}
        </div>
        <div className={budget.isOverBudget ? 'status-over' : ''}>
          <span>{budget.isOverBudget ? 'Over budget' : 'Remaining'}</span>
          <strong>
            {formatMoney(
              budget.isOverBudget ? budget.overspent.minor : budget.remaining.minor,
              budget.currency,
              locale,
            )}
          </strong>
        </div>
        <div>
          <span>Used</span>
          <strong className={budget.isOverBudget ? 'status-over' : ''}>
            {Math.round(budget.progress)}%
          </strong>
        </div>
      </section>

      <div className="detail-grid">
        <section className="panel-card" aria-labelledby="categories-title">
          <div className="section-heading section-heading--compact">
            <div>
              <p className="eyebrow">Allocation</p>
              <h2 id="categories-title">Categories</h2>
            </div>
            {canEditCategories && (
              <div className="category-actions">
                <button
                  className="text-button"
                  type="button"
                  disabled={splitMutation.isPending}
                  onClick={splitEvenly}
                >
                  <Shuffle size={15} />
                  {splitMutation.isPending ? 'Splitting…' : 'Split evenly'}
                </button>
                <button className="text-button" type="button" onClick={toggleCategoryForm}>
                  <Plus size={16} />
                  Add
                </button>
              </div>
            )}
          </div>
          {splitMutation.error && (
            <p className="panel-error" role="alert">
              {(splitMutation.error as Error).message}
            </p>
          )}
          {showCategoryForm && canEditCategories && (
            <form className="inline-form" onSubmit={submitCategory}>
              <input
                name="name"
                required
                maxLength={40}
                placeholder="Category name"
                aria-label="Category name"
                onChange={(event) => {
                  if (!iconSelectedManually) {
                    setCategoryIcon(suggestCategoryIcon(event.target.value));
                  }
                }}
              />
              <input
                name="limit"
                inputMode="decimal"
                placeholder={`Optional limit in ${budget.currency}`}
                aria-label={`Optional limit in ${budget.currency}`}
              />
              <label className="color-picker">
                <input
                  type="color"
                  name="color"
                  value={categoryColor}
                  onChange={(event) => setCategoryColor(event.target.value)}
                  aria-label="Category color"
                />
                <span aria-hidden="true">{categoryColor.toUpperCase()}</span>
              </label>
              <button className="secondary-button" type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? 'Adding…' : 'Add'}
              </button>
              <CategoryIconPicker
                name="new-category-icon"
                value={categoryIcon}
                onChange={(icon) => {
                  setCategoryIcon(icon);
                  setIconSelectedManually(true);
                }}
              />
              {(formError || mutation.error) && (
                <p className="form-error">{formError || (mutation.error as Error).message}</p>
              )}
            </form>
          )}
          <div
            className={`allocation-summary${Number(budget.overallocated.minor) > 0 ? ' allocation-summary--over' : ''}`}
          >
            <span>
              <strong>
                {formatMoney(budget.allocated.minor, budget.allocated.currency, locale)}
              </strong>{' '}
              of {formatMoney(budget.amount.minor, budget.amount.currency, locale)} assigned to
              category limits
            </span>
            <small>
              {Number(budget.overallocated.minor) > 0
                ? `${formatMoney(budget.overallocated.minor, budget.overallocated.currency, locale)} over the total budget`
                : `${formatMoney(budget.unallocated.minor, budget.unallocated.currency, locale)} left to assign`}
            </small>
          </div>
          <div className="category-layout">
            <div className="category-chart" aria-label="Category spending chart">
              <ResponsiveContainer width="100%" height={210}>
                <PieChart>
                  <Pie
                    data={budget.categories}
                    dataKey={(item) => Number(item.spent.minor)}
                    nameKey="name"
                    innerRadius={58}
                    outerRadius={84}
                    paddingAngle={3}
                  >
                    {budget.categories.map((category) => (
                      <Cell key={category.id} fill={category.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => formatMoney(String(value), budget.currency, locale)}
                  />
                </PieChart>
              </ResponsiveContainer>
              <span>
                <strong>{Math.round(budget.progress)}%</strong>
                <small>used</small>
              </span>
            </div>
            <div className="category-list">
              {budget.categories.map((category) => {
                const categoryOver = category.overspent && Number(category.overspent.minor) > 0;
                return (
                  <article key={category.id} className={categoryOver ? 'category-row--over' : ''}>
                    <span
                      className="category-symbol"
                      style={{
                        color: category.color,
                        backgroundColor: `${category.color}1f`,
                      }}
                    >
                      <CategoryIcon icon={category.icon} size={17} />
                    </span>
                    <div>
                      <strong>{category.name}</strong>
                      <small>
                        {formatMoney(category.spent.minor, category.spent.currency, locale)}{' '}
                        {Number(category.refunded.minor) > 0 ? 'net spent' : 'spent'}
                        {category.limit &&
                          ` of ${formatMoney(category.limit.minor, category.limit.currency, locale)}`}
                        {Number(category.refunded.minor) > 0 &&
                          ` · ${formatMoney(category.refunded.minor, category.refunded.currency, locale)} refunded`}
                      </small>
                      {category.hasLimit && category.progress !== null && (
                        <span
                          className={`category-meter${categoryOver ? ' category-meter--over' : ''}`}
                          aria-hidden="true"
                        >
                          <i style={{ width: `${Math.min(100, category.progress)}%` }} />
                        </span>
                      )}
                    </div>
                    <span className="category-status">
                      {!category.hasLimit && 'No category limit'}
                      {category.hasLimit &&
                        !categoryOver &&
                        category.remaining &&
                        `${formatMoney(category.remaining.minor, category.remaining.currency, locale)} left · ${Math.max(0, 100 - Math.round(category.progress ?? 0))}%`}
                      {categoryOver &&
                        category.overspent &&
                        `${formatMoney(category.overspent.minor, category.overspent.currency, locale)} over · ${Math.max(0, Math.round(category.progress ?? 100) - 100)}%`}
                    </span>
                    {canEditCategories && (
                      <button
                        className="category-edit"
                        type="button"
                        aria-label={`Edit ${category.name} category`}
                        onClick={() => setEditingCategory(category)}
                      >
                        <Pencil size={14} />
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      <section className="activity-card" aria-labelledby="budget-expenses-title">
        <div className="section-heading section-heading--compact">
          <div>
            <p className="eyebrow">Ledger</p>
            <h2 id="budget-expenses-title">Expenses</h2>
          </div>
        </div>
        {budget.expenses?.length ? (
          <ExpenseList
            expenses={budget.expenses}
            locale={locale}
            editable={!isArchived}
            onEdit={setEditingExpense}
          />
        ) : (
          <EmptyState
            title="No expenses in this budget"
            copy={
              isArchived
                ? 'No expenses were recorded before this budget was archived.'
                : 'Choose Add expense to record your first purchase.'
            }
          />
        )}
      </section>
      {editingCategory && (
        <CategoryLimitModal
          category={editingCategory}
          budgetId={budget.id}
          currency={budget.currency}
          open
          onClose={() => setEditingCategory(null)}
        />
      )}
      {editingBudget && (
        <EditBudgetModal budget={budget} open onClose={() => setEditingBudget(false)} />
      )}
      {editingExpense && (
        <AddExpenseModal open expense={editingExpense} onClose={() => setEditingExpense(null)} />
      )}
    </>
  );
}
