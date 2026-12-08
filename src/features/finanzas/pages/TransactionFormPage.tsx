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

/** Alta de un movimiento financiero manual (Etapa 12). */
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
          <h1 className="text-2xl font-bold text-slate-900">Nuevo movimiento</h1>
          <p className="text-slate-600">
            Registra un ingreso o egreso ya realizado. No se ejecuta ningún pago desde aquí.
          </p>
        </div>

        {optionsQuery.isError && (
          <Alert variant="error">No se pudieron cargar las cuentas y categorías.</Alert>
        )}

        <Card>
          <CardHeader
            title="Movimiento financiero"
            subtitle="Un movimiento pagado necesita su fecha de pago y mueve el saldo de la cuenta. Uno pendiente es una cuenta por cobrar/pagar."
          />
          <CardBody>
            {optionsQuery.isLoading || !options ? (
              <p className="text-sm text-slate-500">Cargando…</p>
            ) : options.accounts.length === 0 ? (
              <Alert variant="warning" title="Sin cuentas">
                Primero crea una cuenta en el panel financiero (/finanzas) para poder registrar
                movimientos.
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
