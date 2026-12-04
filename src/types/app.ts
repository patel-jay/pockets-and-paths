import type { CategoryIconKey } from '../../shared/category-icons';
import type { BudgetPhase } from '../../shared/budget-phase';

export type Money = {
  minor: string;
  currency: string;
};

export type Profile = {
  id: string;
  displayName: string;
  defaultCurrency: string;
  locale: string;
};

export type Category = {
  id: string;
  name: string;
  hasLimit: boolean;
  limit: Money | null;
  spent: Money;
  refunded: Money;
  remaining: Money | null;
  overspent: Money | null;
  progress: number | null;
  color: string;
  icon: CategoryIconKey;
};

export type Budget = {
  id: string;
  name: string;
  type: 'MONTHLY' | 'TEMPORARY';
  currency: string;
  amount: Money;
  spent: Money;
  grossSpent: Money;
  refunded: Money;
  remaining: Money;
  overspent: Money;
  isOverBudget: boolean;
  progress: number;
  allocated: Money;
  unallocated: Money;
  overallocated: Money;
  startDate: string;
  endDate: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  phase: BudgetPhase;
  periodStart: string | null;
  categories: Category[];
  expenses?: Expense[];
};

export type Expense = {
  id: string;
  title: string;
  amount: Money;
  refundedAmount: Money;
  netAmount: Money;
  refundStatus: 'PARTIAL' | 'FULL' | null;
  refunds: Refund[];
  expenseDate: string;
  notes: string | null;
  budgetId: string;
  budgetName: string;
  budgetStatus: 'ACTIVE' | 'ARCHIVED';
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: CategoryIconKey;
  periodStart: string | null;
};

export type Refund = {
  id: string;
  amount: Money;
  refundDate: string;
  notes: string | null;
};

export type ExpensePage = {
  items: Expense[];
  nextCursor: string | null;
};

export type CurrencyBalance = {
  currency: string;
  remaining: Money;
  overspent: Money;
  budgetCount: number;
};

export type DashboardData = {
  dashboard: {
    profile: Profile;
    balances: CurrencyBalance[];
    openBudgets: Budget[];
    recentExpenses: Expense[];
  };
};

export type ExpenseImpact = {
  budgetProjectedSpent: Money;
  budgetOverspent: Money;
  budgetWillOverspend: boolean;
  categoryName: string;
  categoryHasLimit: boolean;
  categoryProjectedSpent: Money;
  categoryOverspent: Money | null;
  categoryWillOverspend: boolean;
};

export type YearCategoryTotal = {
  name: string;
  spent: Money;
};

type YearSpendingBreakdown = {
  hasRecurringActivity: boolean;
  planned: Money;
  monthlySpent: Money;
  standaloneSpent: Money;
  standalonePaid: Money;
  standaloneRefunded: Money;
  recurringCategories: YearCategoryTotal[];
  standaloneCategories: YearCategoryTotal[];
};

export type YearMonthAnalysis = YearSpendingBreakdown & {
  month: number;
  periodStart: string;
};

export type YearCurrencyAnalysis = YearSpendingBreakdown & {
  currency: string;
  months: YearMonthAnalysis[];
};

export type YearStandaloneBudgetAnalysis = {
  id: string;
  name: string;
  currency: string;
  startDate: string;
  endDate: string | null;
  planned: Money;
  grossSpent: Money;
  refunded: Money;
  spent: Money;
  remaining: Money;
  overspent: Money;
  isOverBudget: boolean;
};

export type YearAnalysis = {
  year: number;
  isCurrentYear: boolean;
  monthsIncluded: number;
  availableYears: number[];
  currencies: YearCurrencyAnalysis[];
  standaloneBudgets: YearStandaloneBudgetAnalysis[];
};
