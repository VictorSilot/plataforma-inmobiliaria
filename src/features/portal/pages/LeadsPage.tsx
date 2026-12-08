import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Select } from '@/components/ui';
import {
  INQUIRY_STATUS_BADGE,
  INQUIRY_STATUS_LABELS,
  LISTING_STATUS_LABELS,
  type InquiryStatus,
} from '../types';
import { useInquiries, useSetInquiryStatus } from '../hooks';

/**
 * Leads del portal (Etapa 13, con sesión).
 *
 * Consultas recibidas desde el portal público. Cada consulta ya tiene
 * su lead en el CRM (contacto con origin = 'portal' + interacción en
 * el historial): aquí se gestiona el estado de la consulta y se salta
 * al contacto para atenderla. Cambiar el estado no crea ni borra nada
 * en el CRM.
 */
export function LeadsPage() {
  const { company, companyId } = useCurrentCompany();
  const [statusFilter, setStatusFilter] = useState<InquiryStatus | ''>('');
  const inquiriesQuery = useInquiries(companyId, { status: statusFilter });
  const setStatusMutation = useSetInquiryStatus(companyId);
  const [error, setError] = useState<string | null>(null);

  const inquiries = inquiriesQuery.data ?? [];

  async function handleStatusChange(inquiryId: string, status: InquiryStatus) {
    setError(null);
    try {
      await setStatusMutation.mutateAsync({ inquiryId, status });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la consulta.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Leads del portal</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · Consultas recibidas desde el
            portal público.
          </p>
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as InquiryStatus | '')}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          <option value="new">Nueva</option>
          <option value="contacted">Contactado</option>
          <option value="qualified">Cualificado</option>
          <option value="converted">Convertido</option>
          <option value="discarded">Descartado</option>
        </Select>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {inquiriesQuery.isError && (
        <Alert variant="error">No se pudieron cargar las consultas.</Alert>
      )}

      <Card>
        <CardHeader
          title="Consultas recibidas"
          subtitle="Cada consulta tiene su contacto en el CRM (origen: portal). Atiéndela desde la ficha del cliente."
        />
        <CardBody className="px-0 py-0">
          {inquiriesQuery.isLoading ? (
            <p className="px-5 py-4 text-sm text-slate-500">Cargando…</p>
          ) : inquiries.length === 0 ? (
            <p className="px-5 py-4 text-sm text-slate-500">
              Todavía no hay consultas del portal.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="px-5 py-3 font-medium">Visitante</th>
                    <th className="px-5 py-3 font-medium">Anuncio</th>
                    <th className="px-5 py-3 font-medium">Mensaje</th>
                    <th className="px-5 py-3 font-medium">Recibida</th>
                    <th className="px-5 py-3 font-medium">Estado</th>
                    <th className="px-5 py-3 font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {inquiries.map((inquiry) => (
                    <tr key={inquiry.id} className="border-b border-slate-100 align-top">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{inquiry.visitor_name}</p>
                        <p className="text-xs text-slate-500">{inquiry.visitor_email ?? '—'}</p>
                        <p className="text-xs text-slate-500">{inquiry.visitor_phone ?? '—'}</p>
                      </td>
                      <td className="px-5 py-3 text-slate-700">
                        {inquiry.listing_title ?? 'Anuncio sin título'}
                        {inquiry.listing_status && inquiry.listing_status !== 'published' && (
                          <p className="text-xs text-amber-700">
                            Anuncio{' '}
                            {LISTING_STATUS_LABELS[
                              inquiry.listing_status as keyof typeof LISTING_STATUS_LABELS
                            ] ?? inquiry.listing_status}
                          </p>
                        )}
                      </td>
                      <td className="max-w-xs px-5 py-3 text-slate-700">
                        {inquiry.message ?? '—'}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-slate-700">
                        {new Date(inquiry.created_at).toLocaleDateString('es-ES')}
                      </td>
                      <td className="px-5 py-3">
                        <Badge variant={INQUIRY_STATUS_BADGE[inquiry.status]}>
                          {INQUIRY_STATUS_LABELS[inquiry.status]}
                        </Badge>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-2">
                          {inquiry.contact_id && (
                            <Link to={`/clientes/${inquiry.contact_id}`}>
                              <Button variant="secondary" size="sm">
                                Ver en CRM
                              </Button>
                            </Link>
                          )}
                          {inquiry.status === 'new' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleStatusChange(inquiry.id, 'contacted')}
                              loading={setStatusMutation.isPending}
                            >
                              Marcar contactado
                            </Button>
                          )}
                          {inquiry.status !== 'discarded' && inquiry.status !== 'converted' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleStatusChange(inquiry.id, 'discarded')}
                              loading={setStatusMutation.isPending}
                            >
                              Descartar
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
