import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Select, Table, TableCell, TableRow } from '@/components/ui';
import {
  SUBMISSION_STATUS_BADGE,
  SUBMISSION_STATUS_LABELS,
  extractContactCandidate,
  formTypeLabel,
  type SubmissionStatus,
} from '../types';
import { usePublicForms, useSubmissions } from '../hooks';
import {
  downloadTextFile,
  exportFileName,
  submissionsToCsv,
  submissionsToJson,
} from '../services/adminForms';

/**
 * Lista de envios recebidos (Etapa 16, com sessão).
 *
 * Todos os envios dos formulários públicos da empresa, com
 * filtro por estado (pendente, recebido, em revisão, documentos
 * incompletos, aprovado, rejeitado, cancelado) e por formulário
 * (aceita ?formulario=<id> vindo da lista de formulários).
 * O nome mostrado vem das respostas do envio. As respostas filtradas
 * podem ser baixadas em CSV/JSON (§30/§35) — só com sessão, via RLS.
 */
export function SubmissionsListPage() {
  const { company, companyId } = useCurrentCompany();
  const [searchParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState<SubmissionStatus | ''>('');
  const [formFilter, setFormFilter] = useState(searchParams.get('formulario') ?? '');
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
          <h1 className="text-2xl font-bold text-slate-900">Envios recebidos</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · Envios dos formulários
            públicos. Nenhuma decisão é automática: a revisão é feita por uma pessoa.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={items.length === 0}
            onClick={() =>
              downloadTextFile(exportFileName('csv'), submissionsToCsv(items), 'text/csv')
            }
          >
            Baixar CSV
          </Button>
          <Button
            variant="secondary"
            disabled={items.length === 0}
            onClick={() =>
              downloadTextFile(
                exportFileName('json'),
                submissionsToJson(items),
                'application/json',
              )
            }
          >
            Baixar JSON
          </Button>
          <Link to="/formularios">
            <Button variant="secondary">Formulários</Button>
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as SubmissionStatus | '')}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos os estados</option>
          {(Object.keys(SUBMISSION_STATUS_LABELS) as SubmissionStatus[]).map((status) => (
            <option key={status} value={status}>
              {SUBMISSION_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
        <Select
          value={formFilter}
          onChange={(e) => setFormFilter(e.target.value)}
          aria-label="Filtrar por formulário"
        >
          <option value="">Todos os formulários</option>
          {forms.map((form) => (
            <option key={form.id} value={form.id}>
              {form.title}
            </option>
          ))}
        </Select>
      </div>

      {submissionsQuery.isError && <Alert variant="error">Não foi possível carregar os envios.</Alert>}

      <Card>
        <CardHeader
          title="Envios"
          subtitle="Abra um envio para revisar suas respostas e documentos e registrar a decisão."
        />
        <CardBody className="px-0 py-0">
          {submissionsQuery.isLoading ? (
            <p className="px-5 py-4 text-sm text-slate-500">Carregando…</p>
          ) : (
            <Table
              headers={['Data', 'Formulário', 'Remetente', 'Estado', 'Documentos', 'Ações']}
              emptyMessage={items.length === 0 ? 'Ainda não há envios.' : undefined}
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
                      <p className="text-xs text-slate-500">{formTypeLabel(item.form_type)}</p>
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
