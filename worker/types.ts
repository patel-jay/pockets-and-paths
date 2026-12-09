import type { CategoryIconKey } from '../shared/category-icons';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  AUTH_PEPPER?: string;
  REGISTRATION_INVITE_CODE?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  DEMO_ENABLED?: string;
  REGISTRATION_ENABLED?: string;
}

export interface RequestContext {
  env: Env;
  viewerId: string;
}

export type BudgetType = 'MONTHLY' | 'TEMPORARY';
export type BudgetStatus = 'ACTIVE' | 'ARCHIVED';
export type RefundKind = 'FULL' | 'PARTIAL';

export interface CreateBudgetInput {
  name: string;
  type: BudgetType;
  currency: string;
  amountMinor: string;
  startDate: string;
  endDate?: string | null;
}

export interface UpdateBudgetInput {
  budgetId: string;
  name: string;
  amountMinor: string;
  startDate: string;
  endDate?: string | null;
}

export interface CreateCategoryInput {
  budgetId: string;
  name: string;
  limitMinor?: string | null;
  color: string;
  icon: string;
}

export interface UpdateCategoryInput {
  categoryId: string;
  limitMinor?: string | null;
  color: string;
  icon: string;
}

export interface ExpenseImpactInput {
  budgetId: string;
  categoryId: string;
  amountMinor: string;
  expenseDate: string;
  excludeExpenseId?: string | null;
}

export interface AddExpenseInput extends ExpenseImpactInput {
  title: string;
  expenseDate: string;
  notes?: string | null;
}

export interface UpdateExpenseInput extends AddExpenseInput {
  expenseId: string;
}

export interface CreateRefundInput {
  expenseId: string;
  kind: RefundKind;
  amountMinor?: string | null;
  refundDate: string;
  notes?: string | null;
}

export interface UpdateRefundInput {
  refundId: string;
  amountMinor: string;
  refundDate: string;
  notes?: string | null;
}

export interface ExpenseFilterInput {
  budgetId?: string | null;
  categoryId?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  search?: string | null;
}

export interface UpdateProfileInput {
  displayName: string;
  defaultCurrency: string;
  locale: string;
}

export interface ProfileRow {
  viewer_id: string;
  display_name: string;
  base_currency: string;
  locale: string;
  created_at: string;
}

export interface BudgetRow {
  id: string;
  viewer_id: string;
  name: string;
  type: BudgetType;
  reporting_currency: string;
  amount_minor: number;
  profile_rate_micros: number;
  start_date: string;
  end_date: string | null;
  status: BudgetStatus;
  created_at: string;
  spent_minor?: number;
  allocated_minor?: number;
  period_id?: string | null;
  period_start?: string | null;
  period_amount_minor?: number | null;
  gross_spent_minor?: number;
  refunded_minor?: number;
}

export interface CategoryRow {
  id: string;
  budget_id: string;
  viewer_id: string;
  name: string;
  limit_minor: number;
  limit_minor_optional: number | null;
  color: string;
  icon_key: CategoryIconKey;
  created_at: string;
  period_id: string | null;
  spent_minor?: number;
  refunded_minor?: number;
}

export interface ExpenseRow {
  id: string;
  viewer_id: string;
  budget_id: string;
  category_id: string;
  title: string;
  amount_minor: number;
  currency: string;
  exchange_rate_micros: number;
  converted_amount_minor: number;
  expense_date: string;
  notes: string | null;
  created_at: string;
  budget_name?: string;
  budget_currency?: string;
  budget_status?: BudgetStatus;
  category_name?: string;
  category_color?: string;
  category_icon?: CategoryIconKey;
  period_start?: string | null;
  refunded_minor?: number;
}

export interface RefundRow {
  id: string;
  viewer_id: string;
  expense_id: string;
  amount_minor: number;
  refund_date: string;
  notes: string | null;
  created_at: string;
  expense_date?: string;
  expense_title?: string;
  budget_id?: string;
  budget_status?: BudgetStatus;
  budget_currency?: string;
}

export interface ExpenseImpact {
  budgetCurrency: string;
  budgetProjectedSpentMinor: number;
  budgetOverspentMinor: number;
  categoryName: string;
  categoryHasLimit: boolean;
  categoryProjectedSpentMinor: number;
  categoryOverspentMinor: number;
}

export interface CurrencyBalance {
  currency: string;
  remainingMinor: number;
  overspentMinor: number;
  budgetCount: number;
}

export interface YearCategoryTotal {
  name: string;
  spentMinor: number;
}

export interface YearMonthAnalysis {
  month: number;
  periodStart: string;
  hasRecurringActivity: boolean;
  plannedMinor: number;
  monthlySpentMinor: number;
  tripSpentMinor: number;
  standalonePaidMinor: number;
  standaloneRefundedMinor: number;
  totalSpentMinor: number;
  categories: YearCategoryTotal[];
  recurringCategories: YearCategoryTotal[];
  standaloneCategories: YearCategoryTotal[];
}

export interface YearCurrencyAnalysis {
  currency: string;
  hasRecurringActivity: boolean;
  plannedMinor: number;
  monthlySpentMinor: number;
  tripSpentMinor: number;
  standalonePaidMinor: number;
  standaloneRefundedMinor: number;
  totalSpentMinor: number;
  remainingMinor: number;
  overspentMinor: number;
  months: YearMonthAnalysis[];
  categories: YearCategoryTotal[];
  recurringCategories: YearCategoryTotal[];
  standaloneCategories: YearCategoryTotal[];
}

export interface OneTimeBudgetTotals {
  id: string;
  name: string;
  currency: string;
  startDate: string;
  endDate: string | null;
  status: BudgetStatus;
  plannedMinor: number;
  grossSpentMinor: number;
  refundedMinor: number;
  spentMinor: number;
  remainingMinor: number;
  overspentMinor: number;
}

export interface OneTimeBudgetAnalysis {
  budgets: OneTimeBudgetTotals[];
  currencies: {
    currency: string;
    paidMinor: number;
    refundedMinor: number;
    spentMinor: number;
    categories: YearCategoryTotal[];
  }[];
}

export interface YearTripAnalysis extends OneTimeBudgetTotals {
  cashFlowInYearMinor: number;
}

export interface YearAnalysis {
  year: number;
  isCurrentYear: boolean;
  monthsIncluded: number;
  availableYears: number[];
  currencies: YearCurrencyAnalysis[];
  trips: YearTripAnalysis[];
}
