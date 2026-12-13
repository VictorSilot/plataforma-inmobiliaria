import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import {
  FINANCIAL_STATUS_LABELS,
  MONEY_TYPE_LABELS,
  TRANSACTION_TYPE_LABELS,
  type FinanceOptions,
} from '../types';
import { financialTransactionSchema, type FinancialTransactionFormValues } from '../validation';

/**
 * Formulário para registrar uma movimentação financeira manual.
 * A plataforma NUNCA simula nem executa um pagamento ou uma transferência:
 * isto é apenas o registro de um movimentação já realizada. Um
 * movimentação paga precisa seu data de pagamento; um pendente é uma
 * conta a receber/pagar e não move o saldo de caixa até que se
 * marca como pago.
 *
 * O dinheiro de terceiros (p. ex. um recebimento de aluguel) se distingue
 * sempre do dinheiro próprio: a conciliação (ver
 * services/reconciliation.ts) cria essas movimentações com
 * money_type = 'third_party' e nunca como receita própria.
 */
export function TransactionForm({
  options,
  onSubmit,
  submitting,
  submitError,
}: {
  options: FinanceOptions;
  onSubmit: (values: FinancialTransactionFormValues) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<FinancialTransactionFormValues>({
    resolver: zodResolver(financialTransactionSchema),
    defaultValues: {
      account_id: '',
      category_id: null,
      transaction_type: 'expense',
      money_type: 'own',
      description: '',
      value: 0,
      due_date: null,
      paid_at: null,
      status: 'pending',
      contact_id: null,
    },
  });

  const status = watch('status');
  const transactionType = watch('transaction_type');

  return (
    <form onSubmit={handleSubmit((values) => void onSubmit(values))} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Conta" error={errors.account_id?.message}>
          <Select {...register('account_id')}>
            <option value="">Selecione a conta</option>
            {options.accounts
              .filter((account) => account.is_active)
              .map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Categoria" error={errors.category_id?.message}>
          <Select {...register('category_id')}>
            <option value="">Sem categoria</option>
            {options.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tipo de movimentação" error={errors.transaction_type?.message}>
          <Select {...register('transaction_type')}>
            {Object.entries(TRANSACTION_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Dinheiro" error={errors.money_type?.message}>
          <Select {...register('money_type')}>
            {Object.entries(MONEY_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Valor (R$)" error={errors.value?.message}>
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0,00"
            {...register('value', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Status" error={errors.status?.message}>
          <Select {...register('status')}>
            {Object.entries(FINANCIAL_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Vencimento" error={errors.due_date?.message}>
          <Input type="date" {...register('due_date')} />
        </Field>
        <Field
          label="Data de pagamento"
          error={errors.paid_at?.message}
          hint={status === 'paid' ? 'Obrigatória para uma movimentação paga.' : undefined}
        >
          <Input type="date" {...register('paid_at')} />
        </Field>
        <Field label="Contraparte" error={errors.contact_id?.message}>
          <Select {...register('contact_id')}>
            <option value="">Sem contraparte</option>
            {options.contacts.map((contact) => (
              <option key={contact.id} value={contact.id}>
                {contact.full_name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Descrição" error={errors.description?.message}>
        <Textarea {...register('description')} placeholder="O que é esta movimentação" />
      </Field>
      {transactionType === 'receivable' && (
        <p className="text-xs text-slate-500">
          Uma conta a receber de dinheiro de terceiros (por exemplo, um aluguel) não é receita
          própria: é dinheiro do proprietário ou do cliente em trânsito.
        </p>
      )}
      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}
      <Button type="submit" loading={submitting}>
        Registrar movimentação
      </Button>
      <p className="text-xs text-slate-500">
        Isto registra uma movimentação já realizada; não executa nem simula nenhum pagamento ou transferência.
      </p>
    </form>
  );
}
