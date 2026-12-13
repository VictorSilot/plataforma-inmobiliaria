import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Card, CardBody, CardHeader } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { PaymentForm } from '../components/PaymentForm';
import type { RegisterPaymentResult } from '../services/payments';
import { getCharge, getRental } from '../services/rentals';

/**
 * Registro de pagamento de uma cobrança (Etapa 7).
 * O pagamento é um registro manual com seu comprovante; nunca é simulado.
 */
export function PaymentFormPage() {
  const { id, chargeId } = useParams<{ id: string; chargeId: string }>();
  const { companyId } = useCurrentCompany();
  const { profile } = useCurrentUser();
  const navigate = useNavigate();
  const [registered, setRegistered] = useState<RegisterPaymentResult | null>(null);

  const rentalQuery = useQuery({
    queryKey: ['company', companyId, 'rental', id],
    queryFn: () => getRental(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const chargeQuery = useQuery({
    queryKey: ['company', companyId, 'charge', chargeId],
    queryFn: () => getCharge(companyId as string, chargeId as string),
    enabled: Boolean(companyId && chargeId),
  });

  const rental = rentalQuery.data;
  const charge = chargeQuery.data;

  function onRegistered(result: RegisterPaymentResult) {
    setRegistered(result);
  }

  if (rentalQuery.isLoading || chargeQuery.isLoading) {
    return <p className="text-slate-600">Carregando…</p>;
  }
  if (rentalQuery.isError || chargeQuery.isError || !rental || !charge) {
    return <Alert variant="error">Não foi possível carregar a locação ou a cobrança.</Alert>;
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Registrar pagamento</h1>
          <p className="text-slate-600">
            {rental.property_title} · {rental.tenant_name} · Mês {charge.reference_month} · Valor
            esperado {formatBRL(charge.expected_value)}
          </p>
        </div>

        {registered ? (
          <Alert variant="success" title="Pagamento registrado">
            Foi registrado o pagamento de {formatBRL(registered.payment.value)} e gerado o recibo{' '}
            {registered.receipt.receipt_number}. Saldo pendente da cobrança:{' '}
            {formatBRL(registered.chargePending)}.
            <span className="mt-2 block">
              <Link to={`/alquileres/recibos/${registered.receipt.id}`} className="font-medium text-emerald-700 hover:underline">
                Ver o recibo →
              </Link>{' '}
              ·{' '}
              <Link to={`/alquileres/${rental.id}`} className="font-medium text-emerald-700 hover:underline">
                Voltar à ficha da locação
              </Link>
            </span>
          </Alert>
        ) : (
          <Card>
            <CardHeader title="Pagamento manual" subtitle="Registre a cobrança com seu comprovante. A plataforma não processa pagamentos bancários." />
            <CardBody>
              <PaymentForm
                companyId={companyId as string}
                charge={charge}
                rental={rental}
                receivedBy={profile?.id ?? null}
                onRegistered={onRegistered}
              />
            </CardBody>
          </Card>
        )}

        <button
          type="button"
          onClick={() => navigate(`/alquileres/${rental.id}`)}
          className="text-sm text-emerald-700 hover:underline"
        >
          ← Voltar à ficha da locação
        </button>
      </div>
    </RequireRole>
  );
}
