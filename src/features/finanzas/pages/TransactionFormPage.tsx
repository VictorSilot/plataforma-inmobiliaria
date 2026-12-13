import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Card, CardBody, CardHeader } from '@/components/ui';
import { RequireRole } from '@/components/guards';
import { createTransaction, listFinanceOptions } from '../services/transactions';
import { TransactionForm } from '../components/TransactionForm';
import type { FinancialTransactionFormValues } from '../validation';

/** Criação de uma movimentação financeira manual (Etapa 12). */
export function TransactionFormPage() {
  const { companyId } = useCurrentCompany();
  const { profile } = useCurrentUser();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'finance-options'],
    queryFn: () => listFinanceOptions(companyId as string),
    enabled: Boolean(companyId),
  });

  const createMutation = useMutation({
    mutationFn: (values: FinancialTransactionFormValues) =>
      createTransaction(companyId as string, values, profile?.id ?? null),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'accounts-with-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'cash-flow'] });
      navigate('/finanzas/movimientos');
    },
    onError: (error: Error) => setSubmitError(error.message),
  });

  const options = optionsQuery.data;

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Nova movimentação</h1>
          <p className="text-slate-600">
            Registre uma receita ou despesa já realizada. Nenhum pagamento é executado a partir daqui.
          </p>
        </div>

        {optionsQuery.isError && (
          <Alert variant="error">Não foi possível carregar as contas e categorias.</Alert>
        )}

        <Card>
          <CardHeader
            title="Movimentação financeira"
            subtitle="Uma movimentação paga precisa da data de pagamento e movimenta o saldo da conta. Uma pendente é uma conta a receber/pagar."
          />
          <CardBody>
            {optionsQuery.isLoading || !options ? (
              <p className="text-sm text-slate-500">Carregando…</p>
            ) : options.accounts.length === 0 ? (
              <Alert variant="warning" title="Sem contas">
                Primeiro cria uma conta no painel financeiro (/finanzas) para poder registrar
                movimentações.
              </Alert>
            ) : (
              <TransactionForm
                options={options}
                onSubmit={(values) => createMutation.mutate(values)}
                submitting={createMutation.isPending}
                submitError={submitError}
              />
            )}
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
