import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import {
  addExpenseMutation,
  graphqlRequest,
  previewExpenseMutation,
  updateExpenseMutation,
} from '../lib/graphql';
import { formatMoney, minorToMajorInput, parseMajorToMinor, todayIso } from '../lib/money';
import { useBudgets } from '../lib/queries';
import type { Expense, ExpenseImpact } from '../types/app';
import type { AddExpenseInput, ExpenseImpactInput } from '../types/inputs';
import { EmptyState, ErrorState, LoadingState } from './AsyncState';
import { Modal } from './Modal';

type Props = {
  open: boolean;
  onClose: () => void;
  preferredBudgetId?: string;
  expense?: Expense;
};

export function AddExpenseModal({ open, onClose, preferredBudgetId, expense }: Props) {
  const queryClient = useQueryClient();
  const budgetsQuery = useBudgets();
  const budgets = useMemo(() => budgetsQuery.data?.budgets ?? [], [budgetsQuery.data]);
  const [budgetId, setBudgetId] = useState(expense?.budgetId ?? preferredBudgetId ?? '');
  const [expenseDate, setExpenseDate] = useState(expense?.expenseDate ?? todayIso());
  const [error, setError] = useState('');
  const [warning, setWarning] = useState<{ fingerprint: string; impact: ExpenseImpact } | null>(
    null,
  );
  const selectedBudget = budgets.find((budget) => budget.id === budgetId) ?? budgets[0];
  const selectedBudgetId = selectedBudget?.id ?? '';
  const selectedCurrency = selectedBudget?.currency || 'INR';

  const mutation = useMutation({
    mutationFn: async (input: AddExpenseInput) => {
      if (expense) {
        await graphqlRequest(updateExpenseMutation, {
          input: { ...input, expenseId: expense.id },
        });
      } else {
        await graphqlRequest(addExpenseMutation, { input });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      onClose();
    },
  });
  const previewMutation = useMutation({
    mutationFn: (input: ExpenseImpactInput) => graphqlRequest(previewExpenseMutation, { input }),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      const input = {
        budgetId: selectedBudgetId,
        categoryId: String(form.get('categoryId')),
        title: String(form.get('title')).trim(),
        amountMinor: parseMajorToMinor(String(form.get('amount')), selectedCurrency),
        expenseDate: String(form.get('expenseDate')),
        notes: String(form.get('notes') || '').trim() || null,
      };
      if (expense && BigInt(input.amountMinor) < BigInt(expense.refundedAmount.minor)) {
        throw new Error(
          `The amount cannot be lower than the ${formatMoney(
            expense.refundedAmount.minor,
            expense.refundedAmount.currency,
          )} already refunded.`,
        );
      }
      if (expense?.refunds.some((refund) => input.expenseDate > refund.refundDate)) {
        throw new Error('Choose an expense date on or before its earliest refund.');
      }
      const fingerprint = JSON.stringify(input);
      if (warning?.fingerprint === fingerprint) {
        mutation.mutate(input);
        return;
      }

      previewMutation.mutate(
        {
          budgetId: input.budgetId,
          categoryId: input.categoryId,
          amountMinor: input.amountMinor,
          expenseDate: input.expenseDate,
          excludeExpenseId: expense?.id,
        },
        {
          onSuccess: ({ previewExpense }) => {
            if (previewExpense.budgetWillOverspend || previewExpense.categoryWillOverspend) {
              setWarning({ fingerprint, impact: previewExpense });
            } else {
              mutation.mutate(input);
            }
          },
          onError: (caught) => {
            setError(
              caught instanceof Error ? caught.message : 'Couldn’t check the budget. Try again.',
            );
          },
        },
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Check the expense details.');
    }
  };

  const mutationError = mutation.error instanceof Error ? mutation.error.message : '';

  return (
    <Modal open={open} onClose={onClose} title={expense ? 'Edit expense' : 'Add an expense'}>
      {budgetsQuery.isLoading && <LoadingState label="Loading budgets…" />}
      {budgetsQuery.isError && (
        <ErrorState message={budgetsQuery.error.message} retry={() => budgetsQuery.refetch()} />
      )}
      {budgetsQuery.isSuccess && budgets.length === 0 && (
        <EmptyState title="No open budgets" copy="Create a budget before adding an expense." />
      )}
      {budgets.length > 0 && (
        <form className="form-stack" onSubmit={submit}>
          <label className="form-field">
            <span>Budget</span>
            <select
              name="budgetId"
              value={selectedBudgetId}
              disabled={Boolean(expense)}
              onChange={(event) => {
                setBudgetId(event.target.value);
              }}
            >
              {budgets.map((budget) => (
                <option value={budget.id} key={budget.id}>
                  {budget.name} · {budget.currency}
                </option>
              ))}
            </select>
            {expense && <small>Expenses stay in the budget where you added them.</small>}
          </label>

          <div className="form-row">
            <label className="form-field form-field--grow">
              <span>Description</span>
              <input
                name="title"
                required
                maxLength={80}
                placeholder="Train tickets"
                defaultValue={expense?.title}
              />
            </label>
            <label className="form-field">
              <span>Category</span>
              <select
                name="categoryId"
                required
                key={selectedBudgetId}
                defaultValue={
                  expense?.budgetId === selectedBudgetId ? expense.categoryId : undefined
                }
              >
                {selectedBudget?.categories.map((category) => (
                  <option value={category.id} key={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="form-field">
            <span>Amount in {selectedCurrency}</span>
            <input
              name="amount"
              required
              inputMode="decimal"
              placeholder={selectedCurrency === 'JPY' ? '28400' : '42.50'}
              defaultValue={
                expense ? minorToMajorInput(expense.amount.minor, expense.amount.currency) : ''
              }
            />
            {expense?.refundStatus && (
              <small>
                Keep the amount at or above the{' '}
                {formatMoney(expense.refundedAmount.minor, expense.refundedAmount.currency)} already
                refunded.
              </small>
            )}
          </label>

          <label className="form-field">
            <span>Date</span>
            <span className="input-with-icon">
              <CalendarDays size={17} />
              <input
                name="expenseDate"
                type="date"
                required
                value={expenseDate}
                onChange={(event) => setExpenseDate(event.target.value)}
              />
            </span>
            {selectedBudget?.type === 'MONTHLY' && expenseDate && (
              <small>
                This will count toward{' '}
                {new Intl.DateTimeFormat(undefined, {
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'UTC',
                }).format(new Date(`${expenseDate.slice(0, 7)}-01T00:00:00Z`))}
                .
              </small>
            )}
            {selectedBudget?.type === 'TEMPORARY' && (
              <small>Use the date you paid, even if it falls outside the budget dates.</small>
            )}
          </label>
          <label className="form-field">
            <span>
              Notes <small>Optional</small>
            </span>
            <textarea
              name="notes"
              maxLength={300}
              rows={3}
              placeholder="e.g. Booking reference"
              defaultValue={expense?.notes ?? ''}
            />
          </label>

          {warning && (
            <div className="overspend-warning" role="alert">
              <strong>This expense would put you over a limit.</strong>
              {warning.impact.categoryWillOverspend && warning.impact.categoryOverspent && (
                <p>
                  {warning.impact.categoryName} will be{' '}
                  {formatMoney(
                    warning.impact.categoryOverspent.minor,
                    warning.impact.categoryOverspent.currency,
                  )}{' '}
                  over its category limit.
                </p>
              )}
              {warning.impact.budgetWillOverspend && (
                <p>
                  You’ll be{' '}
                  {formatMoney(
                    warning.impact.budgetOverspent.minor,
                    warning.impact.budgetOverspent.currency,
                  )}{' '}
                  over the total budget.
                </p>
              )}
              <small>You can still save this expense.</small>
            </div>
          )}

          {(error || mutationError || previewMutation.error) && (
            <p className="form-error" role="alert">
              {error || mutationError || (previewMutation.error as Error).message}
            </p>
          )}
          <div className="form-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button
              className="primary-button"
              type="submit"
              disabled={mutation.isPending || previewMutation.isPending || !selectedBudget}
            >
              {mutation.isPending
                ? 'Saving…'
                : previewMutation.isPending
                  ? 'Checking…'
                  : warning
                    ? expense
                      ? 'Save anyway'
                      : 'Add anyway'
                    : expense
                      ? 'Save changes'
                      : 'Save expense'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
