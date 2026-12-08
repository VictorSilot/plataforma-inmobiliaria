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
 * Registro de pago de un cargo (Etapa 7).
 * El pago es un registro manual con su comprobante; nunca se simula.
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
    return <p className="text-slate-600">Cargando…</p>;
  }
  if (rentalQuery.isError || chargeQuery.isError || !rental || !charge) {
    return <Alert variant="error">No se pudo cargar el alquiler o el cargo.</Alert>;
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Registrar pago</h1>
          <p className="text-slate-600">
            {rental.property_title} · {rental.tenant_name} · Mes {charge.reference_month} · Valor
            esperado {formatBRL(charge.expected_value)}
          </p>
        </div>

        {registered ? (
          <Alert variant="success" title="Pago registrado">
            Se registró el pago de {formatBRL(registered.payment.value)} y se generó el recibo{' '}
            {registered.receipt.receipt_number}. Saldo pendiente del cargo:{' '}
            {formatBRL(registered.chargePending)}.
            <span className="mt-2 block">
              <Link to={`/alquileres/recibos/${registered.receipt.id}`} className="font-medium text-emerald-700 hover:underline">
                Ver el recibo →
              </Link>{' '}
              ·{' '}
              <Link to={`/alquileres/${rental.id}`} className="font-medium text-emerald-700 hover:underline">
                Volver a la ficha del alquiler
              </Link>
            </span>
          </Alert>
        ) : (
          <Card>
            <CardHeader title="Pago manual" subtitle="Registra el cobro con su comprobante. La plataforma no procesa pagos bancarios." />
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
          ← Volver a la ficha del alquiler
        </button>
      </div>
    </RequireRole>
  );
}
