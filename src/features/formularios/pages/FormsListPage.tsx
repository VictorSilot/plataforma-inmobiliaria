import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Select, Table, TableCell, TableRow } from '@/components/ui';
import { FORM_TYPE_LABELS, type FormType } from '../types';
import { usePublicForms, useSetFormActive } from '../hooks';
import { publicFormPath } from '../services/publicForms';

/**
 * Lista de formulários públicos (Etapa 16, com sessão).
 *
 * Cada formulário mostra seu link público (/formularios/<token>),
 * que pode ser copiado para compartilhá-lo com o cliente. Ativar ou
 * desativar retira o formulário do público imediatamente.
 */
export function FormsListPage() {
  const { company, companyId } = useCurrentCompany();
  const [typeFilter, setTypeFilter] = useState<FormType | ''>('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const formsQuery = usePublicForms(companyId, {
    type: typeFilter,
    isActive: activeFilter === 'all' ? '' : activeFilter === 'active',
  });
  const setActiveMutation = useSetFormActive(companyId);
  const forms = formsQuery.data ?? [];

  async function handleToggleActive(formId: string, isActive: boolean) {
    setError(null);
    try {
      await setActiveMutation.mutateAsync({ formId, isActive });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível alterar o estado do formulário.');
    }
  }

  async function handleCopyLink(token: string) {
    const url = `${window.location.origin}${publicFormPath(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken((current) => (current === token ? null : current)), 3000);
    } catch {
      setError('Não foi possível copiar o link. Copie-o da barra de endereços.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Formulários públicos</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · Formulários sem login para
            clientes: o link público é /formularios/&lt;token&gt;.
          </p>
        </div>
        <Link to="/formularios/nuevo">
          <Button>Novo formulário</Button>
        </Link>
      </div>

      <div className="flex flex-wrap gap-3">
        <Select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as FormType | '')}
          aria-label="Filtrar por tipo"
        >
          <option value="">Todos os tipos</option>
          {(Object.keys(FORM_TYPE_LABELS) as FormType[]).map((type) => (
            <option key={type} value={type}>
              {FORM_TYPE_LABELS[type]}
            </option>
          ))}
        </Select>
        <Select
          value={activeFilter}
          onChange={(e) => setActiveFilter(e.target.value as 'all' | 'active' | 'inactive')}
          aria-label="Filtrar por estado"
        >
          <option value="all">Ativos e inativos</option>
          <option value="active">Somente ativos</option>
          <option value="inactive">Somente inativos</option>
        </Select>
        <Link to="/formularios/envios">
          <Button variant="secondary">Ver envios recebidos</Button>
        </Link>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {formsQuery.isError && <Alert variant="error">Não foi possível carregar os formulários.</Alert>}

      <Card>
        <CardHeader
          title="Formulários"
          subtitle="Desativar um formulário o retira do público imediatamente; os envios já recebidos são mantidos."
        />
        <CardBody className="px-0 py-0">
          {formsQuery.isLoading ? (
            <p className="px-5 py-4 text-sm text-slate-500">Carregando…</p>
          ) : (
            <Table
              headers={['Título', 'Tipo', 'Estado', 'Link público', 'Ações']}
              emptyMessage={forms.length === 0 ? 'Ainda não há formulários.' : undefined}
            >
              {forms.map((form) => (
                <TableRow key={form.id}>
                  <TableCell>
                    <Link
                      to={`/formularios/${form.id}`}
                      className="font-medium text-emerald-700 hover:underline"
                    >
                      {form.title}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {form.fields_schema.length} campo(s)
                      {form.expires_at
                        ? ` · expira em ${new Date(form.expires_at).toLocaleDateString()}`
                        : ''}
                    </p>
                  </TableCell>
                  <TableCell>{FORM_TYPE_LABELS[form.type]}</TableCell>
                  <TableCell>
                    <Badge variant={form.is_active ? 'success' : 'default'}>
                      {form.is_active ? 'Ativo' : 'Inativo'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="sm" onClick={() => void handleCopyLink(form.secure_token)}>
                      {copiedToken === form.secure_token ? 'Copiado!' : 'Copiar link'}
                    </Button>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Link to={`/formularios/${form.id}`}>
                        <Button variant="secondary" size="sm">
                          Editar
                        </Button>
                      </Link>
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={setActiveMutation.isPending}
                        onClick={() => void handleToggleActive(form.id, !form.is_active)}
                      >
                        {form.is_active ? 'Desativar' : 'Ativar'}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
