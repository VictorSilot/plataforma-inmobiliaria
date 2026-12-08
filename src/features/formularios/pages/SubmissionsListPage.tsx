import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Select, Table, TableCell, TableRow } from '@/components/ui';
import {
  FORM_TYPE_LABELS,
  SUBMISSION_STATUS_BADGE,
  SUBMISSION_STATUS_LABELS,
  extractContactCandidate,
  type SubmissionStatus,
} from '../types';
import { usePublicForms, useSubmissions } from '../hooks';

/**
 * Lista de envíos recibidos (Etapa 16, con sesión).
 *
 * Todos los envíos de los formularios públicos de la empresa, con
 * filtro por estado (pendiente, recibido, en revisión, documentos
 * incompletos, aprobado, rechazado, cancelado) y por formulario.
 * El nombre que se muestra sale de las respuestas del envío.
 */
export function SubmissionsListPage() {
  const { company, companyId } = useCurrentCompany();
  const [statusFilter, setStatusFilter] = useState<SubmissionStatus | ''>('');
  const [formFilter, setFormFilter] = useState('');
  const submissionsQuery = useSubmissions(companyId, {
    status: statusFilter,
    formId: formFilter,
  });
  const formsQuery = usePublicForms(companyId);
  const items = submissionsQuery.data ?? [];
  const forms = formsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Envíos recibidos</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · Envíos de los formularios
            públicos. Ninguna decisión es automática: la revisión la hace una persona.
          </p>
        </div>
        <Link to="/formularios">
          <Button variant="secondary">Formularios</Button>
        </Link>
      </div>

      <div className="flex flex-wrap gap-3">
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as SubmissionStatus | '')}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          {(Object.keys(SUBMISSION_STATUS_LABELS) as SubmissionStatus[]).map((status) => (
            <option key={status} value={status}>
              {SUBMISSION_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
        <Select
          value={formFilter}
          onChange={(e) => setFormFilter(e.target.value)}
          aria-label="Filtrar por formulario"
        >
          <option value="">Todos los formularios</option>
          {forms.map((form) => (
            <option key={form.id} value={form.id}>
              {form.title}
            </option>
          ))}
        </Select>
      </div>

      {submissionsQuery.isError && <Alert variant="error">No se pudieron cargar los envíos.</Alert>}

      <Card>
        <CardHeader
          title="Envíos"
          subtitle="Abre un envío para revisar sus respuestas y documentos y registrar la decisión."
        />
        <CardBody className="px-0 py-0">
          {submissionsQuery.isLoading ? (
            <p className="px-5 py-4 text-sm text-slate-500">Cargando…</p>
          ) : (
            <Table
              headers={['Fecha', 'Formulario', 'Remitente', 'Estado', 'Documentos', 'Acciones']}
              emptyMessage={items.length === 0 ? 'Todavía no hay envíos.' : undefined}
            >
              {items.map((item) => {
                const candidate = extractContactCandidate(item.submission.payload);
                return (
                  <TableRow key={item.submission.id}>
                    <TableCell>
                      {new Date(item.submission.created_at).toLocaleDateString()}{' '}
                      {new Date(item.submission.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </TableCell>
                    <TableCell>
                      <span className="font-medium">{item.form_title}</span>
                      <p className="text-xs text-slate-500">{FORM_TYPE_LABELS[item.form_type]}</p>
                    </TableCell>
                    <TableCell>{candidate?.fullName ?? '—'}</TableCell>
                    <TableCell>
                      <Badge variant={SUBMISSION_STATUS_BADGE[item.submission.status]}>
                        {SUBMISSION_STATUS_LABELS[item.submission.status]}
                      </Badge>
                    </TableCell>
                    <TableCell>{item.documents_count}</TableCell>
                    <TableCell>
                      <Link to={`/formularios/envios/${item.submission.id}`}>
                        <Button variant="secondary" size="sm">
                          Revisar
                        </Button>
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
