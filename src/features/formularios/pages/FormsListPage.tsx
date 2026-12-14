import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Table, TableCell, TableRow } from '@/components/ui';
import { formatDateTime } from '@/lib/utils';
import { formTypeLabel, type PublicForm } from '../types';
import { usePublicForms, usePublicSlugForm, useSetFormActive, useSubmissions } from '../hooks';
import { FormLinksPanel } from '../components/FormLinksPanel';
import {
  FORM_CATEGORIES,
  SYSTEM_SLUG_FORMS,
  categoryOfForm,
  formMatchesCategory,
  isArchivedForm,
  isFormCategory,
  publicLinkPath,
  systemSlugOf,
  whatsAppShareLinkForForm,
  type FormCategory,
} from '../services/adminForms';
import { PUBLIC_FORM_SLUGS, publicSlugFormPath, type PublicFormSlug } from '../services/publicSubmit';

/**
 * Lista de formulários (§30/§35, com sessão), por categorias:
 * Todos · Captação · Pré-análise · Compra · Locação · Avaliação ·
 * Regularização · Personalizados · Respostas · Arquivados.
 * Categorias sem formulário mostram estado vazio honesto.
 *
 * Os dois formulários fixos por slug (captação e pré-análise) têm
 * cartão próprio com estado público, ativar/desativar (quando a
 * linha semeada existe), copiar enlace genérico e compartilhar por
 * WhatsApp — o enlace genérico só é oferecido quando
 * allow_generic_link o permite; o caminho normal é o enlace único
 * por cliente (FormLinksPanel). A categoria vem da URL
 * (?categoria=captacao) para o menu lateral ligar direto nela.
 */

function SystemFormCard({
  slug,
  name,
  description,
  matchedForm,
  onToggleActive,
  toggling,
}: {
  slug: PublicFormSlug;
  name: string;
  description: string;
  matchedForm: PublicForm | null;
  onToggleActive: (form: PublicForm) => void;
  toggling: boolean;
}) {
  const infoQuery = usePublicSlugForm(slug);
  const info = infoQuery.data ?? null;
  const [copied, setCopied] = useState(false);
  const genericUrl = `${window.location.origin}${publicSlugFormPath(slug)}`;
  const genericAllowed = info !== null && info.is_active && info.allow_generic_link !== false;

  return (
    <Card>
      <CardHeader
        title={name}
        subtitle={description}
        actions={
          infoQuery.isLoading ? (
            <Badge>Verificando…</Badge>
          ) : !info ? (
            <Badge variant="warning">Sem enlace genérico</Badge>
          ) : info.is_active ? (
            <Badge variant="success">Ativo</Badge>
          ) : (
            <Badge>Desativado</Badge>
          )
        }
      />
      <CardBody className="space-y-3">
        {infoQuery.isError && (
          <Alert variant="warning">
            Não foi possível verificar o estado público deste formulário (a migração 019 pode
            ainda não ter sido aplicada).
          </Alert>
        )}
        {!info && !infoQuery.isLoading && !infoQuery.isError && (
          <p className="text-sm text-slate-600">
            O enlace genérico deste formulário não está disponível (formulário não publicado
            ou enlace genérico desativado). Envie o link único de cada cliente, abaixo.
          </p>
        )}
        {matchedForm?.allow_generic_link === false && (
          <p className="text-sm text-slate-600">
            O enlace genérico está desativado para este formulário: envie sempre o link único
            de cada cliente (abaixo).
          </p>
        )}
        {genericAllowed && (
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-slate-100 px-2 py-1 text-xs">{genericUrl}</code>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(genericUrl).then(() => setCopied(true));
              }}
            >
              {copied ? 'Copiado!' : 'Copiar enlace genérico'}
            </Button>
            <a href={whatsAppShareLinkForForm(name, genericUrl)} target="_blank" rel="noreferrer">
              <Button variant="secondary" size="sm">
                Compartilhar por WhatsApp
              </Button>
            </a>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {matchedForm ? (
            <Button
              variant="secondary"
              size="sm"
              loading={toggling}
              onClick={() => onToggleActive(matchedForm)}
            >
              {matchedForm.is_active ? 'Desativar formulário' : 'Ativar formulário'}
            </Button>
          ) : (
            <span className="text-xs text-slate-500">
              Ativar/desativar fica disponível quando a linha semeada do formulário existir.
            </span>
          )}
          <Link to="/formularios/envios">
            <Button variant="ghost" size="sm">
              Ver respostas
            </Button>
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}

export function FormsListPage() {
  const { company, companyId } = useCurrentCompany();
  const { user } = useCurrentUser();
  const [searchParams, setSearchParams] = useSearchParams();
  const categoryParam = searchParams.get('categoria');
  const category: FormCategory = isFormCategory(categoryParam) ? categoryParam : 'todos';
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const formsQuery = usePublicForms(companyId);
  const submissionsQuery = useSubmissions(companyId);
  const setActiveMutation = useSetFormActive(companyId);
  const forms = formsQuery.data ?? [];
  const submissions = submissionsQuery.data ?? [];

  const visibleForms = forms.filter((form) => formMatchesCategory(form, category));
  const showSystemCards =
    category === 'todos' || category === 'captacao' || category === 'pre-analise';
  const systemCards = SYSTEM_SLUG_FORMS.filter(
    (system) => category === 'todos' || system.category === category,
  );
  const linksSlug: PublicFormSlug | undefined =
    category === 'captacao'
      ? PUBLIC_FORM_SLUGS.captacao
      : category === 'pre-analise'
        ? PUBLIC_FORM_SLUGS.preAnalise
        : undefined;

  async function handleToggleActive(form: PublicForm) {
    setError(null);
    try {
      await setActiveMutation.mutateAsync({ formId: form.id, isActive: !form.is_active });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível alterar o estado do formulário.',
      );
    }
  }

  function handleCopyLink(form: PublicForm) {
    const url = `${window.location.origin}${publicLinkPath(form)}`;
    void navigator.clipboard
      .writeText(url)
      .then(() => setCopiedId(form.id))
      .catch(() => setError('Não foi possível copiar o link.'));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Formulários</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · Formulários públicos sem login,
            com link único por cliente e respostas só para a equipe.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/formularios/envios">
            <Button variant="secondary">Respostas recebidas</Button>
          </Link>
          <Link to="/formularios/nuevo">
            <Button>Novo formulário personalizado</Button>
          </Link>
        </div>
      </div>

      <nav aria-label="Categorias de formulários" className="flex flex-wrap gap-2">
        {FORM_CATEGORIES.map((item) => (
          <Button
            key={item.key}
            variant={category === item.key ? 'primary' : 'secondary'}
            size="sm"
            onClick={() =>
              setSearchParams(item.key === 'todos' ? {} : { categoria: item.key })
            }
          >
            {item.label}
            {item.key === 'respostas' && submissions.length > 0 ? ` (${submissions.length})` : ''}
          </Button>
        ))}
      </nav>

      {error && <Alert variant="error">{error}</Alert>}
      {formsQuery.isError && (
        <Alert variant="error">Não foi possível carregar os formulários.</Alert>
      )}

      {category === 'respostas' ? (
        <Card>
          <CardHeader
            title="Respostas recebidas"
            subtitle="Todas as respostas, com data e hora. Baixe em CSV/JSON ou abra uma para revisar e converter em contato do CRM."
            actions={
              <Link to="/formularios/envios">
                <Button size="sm">Abrir respostas</Button>
              </Link>
            }
          />
          <CardBody>
            {submissionsQuery.isLoading ? (
              <p className="text-sm text-slate-500">Carregando respostas…</p>
            ) : submissions.length === 0 ? (
              <p className="text-sm text-slate-500">Ainda não há respostas recebidas.</p>
            ) : (
              <p className="text-sm text-slate-600">
                {submissions.length} resposta(s) recebida(s). A mais recente chegou em{' '}
                {formatDateTime(submissions[0].submission.created_at)} (
                {submissions[0].form_title}).
              </p>
            )}
          </CardBody>
        </Card>
      ) : (
        <>
          {showSystemCards &&
            systemCards.map((system) => (
              <SystemFormCard
                key={system.slug}
                slug={system.slug}
                name={system.name}
                description={system.description}
                matchedForm={forms.find((form) => systemSlugOf(form) === system.slug) ?? null}
                onToggleActive={(form) => void handleToggleActive(form)}
                toggling={setActiveMutation.isPending}
              />
            ))}

          <Card>
            <CardHeader
              title={
                category === 'todos'
                  ? 'Todos os formulários'
                  : (FORM_CATEGORIES.find((c) => c.key === category)?.label ?? 'Formulários')
              }
              subtitle="Desativar retira o formulário do público imediatamente; as respostas já recebidas são mantidas."
            />
            <CardBody className="px-0 py-0">
              {formsQuery.isLoading ? (
                <p className="px-5 py-4 text-sm text-slate-500">Carregando…</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table
                    headers={['Título', 'Categoria', 'Estado', 'Histórico', 'Ações']}
                    emptyMessage={
                      visibleForms.length === 0
                        ? category === 'regularizacao'
                          ? 'Ainda não há formulário de regularização. Quando ele existir, aparece aqui.'
                          : 'Nenhum formulário nesta categoria.'
                        : undefined
                    }
                  >
                    {visibleForms.map((form) => {
                      const url = `${window.location.origin}${publicLinkPath(form)}`;
                      return (
                        <TableRow key={form.id}>
                          <TableCell>
                            <Link
                              to={`/formularios/${form.id}`}
                              className="font-medium text-emerald-700 hover:underline"
                            >
                              {form.title}
                            </Link>
                            <p className="text-xs text-slate-500">
                              {formTypeLabel(form.type)} · {form.fields_schema.length} campo(s)
                              {form.expires_at
                                ? ` · expira em ${formatDateTime(form.expires_at)}`
                                : ''}
                            </p>
                          </TableCell>
                          <TableCell>
                            {FORM_CATEGORIES.find((c) => c.key === categoryOfForm(form))?.label ??
                              'Personalizados'}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                form.is_active && !isArchivedForm(form) ? 'success' : 'default'
                              }
                            >
                              {form.is_active ? 'Ativo' : 'Inativo'}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <p className="text-xs text-slate-500">
                              Criado em {formatDateTime(form.created_at)}
                              <br />
                              Atualizado em {formatDateTime(form.updated_at)}
                            </p>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleCopyLink(form)}
                              >
                                {copiedId === form.id ? 'Copiado!' : 'Copiar enlace'}
                              </Button>
                              <a
                                href={whatsAppShareLinkForForm(form.title, url)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <Button variant="ghost" size="sm">
                                  WhatsApp
                                </Button>
                              </a>
                              <Link to={`/formularios/envios?formulario=${form.id}`}>
                                <Button variant="ghost" size="sm">
                                  Respostas
                                </Button>
                              </Link>
                              <Link to={`/formularios/${form.id}`}>
                                <Button variant="secondary" size="sm">
                                  Editar
                                </Button>
                              </Link>
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={setActiveMutation.isPending}
                                onClick={() => void handleToggleActive(form)}
                              >
                                {form.is_active ? 'Desativar' : 'Ativar'}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </Table>
                </div>
              )}
            </CardBody>
          </Card>

          {(category === 'todos' || category === 'captacao' || category === 'pre-analise') && (
            <FormLinksPanel companyId={companyId} userId={user?.id ?? null} slug={linksSlug} />
          )}
        </>
      )}
    </div>
  );
}
