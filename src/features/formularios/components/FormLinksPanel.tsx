import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input, Select, Table, TableCell, TableRow } from '@/components/ui';
import { formatDateTime } from '@/lib/utils';
import { useContacts } from '@/features/clientes/hooks';
import { useCreateFormLink, useFormLinks, useRevokeFormLink } from '../hooks';
import { SYSTEM_SLUG_FORMS } from '../services/adminForms';
import {
  formLinkMailtoUrl,
  formLinkWhatsAppUrl,
  type CreatedFormLink,
  type FormLink,
} from '../services/formLinks';
import {
  FORM_LINK_STATUS_LABELS,
  PUBLIC_FORM_SLUGS,
  type FormLinkStatus,
  type PublicFormSlug,
} from '../services/publicSubmit';

/**
 * Administração dos enlaces únicos por cliente (§30–§37).
 *
 * "Gerar link para cliente": escolhe um contato existente do CRM ou
 * informa só nome/WhatsApp/e-mail, com expiração em dias. Cada
 * geração cria um token novo; na DB fica só o hash, então o link em
 * claro é mostrado uma única vez (copiar/compartilhar na hora) e
 * enlaces antigos não são recuperáveis — para reenviar, gera-se um
 * novo (reenvio controlado, revogando o anterior pendente).
 *
 * A lista mostra a rastreabilidade: quem recebeu, formulário,
 * estado (pendente/completado/expirado/revogado), gerado quando,
 * expira quando e concluído quando, com copiar/WhatsApp/e-mail para
 * enlaces gerados nesta sessão, revogar e gerar novo.
 *
 * `GenerateFormLinkButton` é exportado para a ficha do cliente
 * (feature clientes) reutilizar sem duplicar: basta renderizá-lo com
 * companyId, userId e o contato.
 */

const STATUS_BADGE: Record<FormLinkStatus, 'success' | 'warning' | 'default' | 'danger' | 'info'> = {
  pending: 'warning',
  completed: 'success',
  expired: 'default',
  revoked: 'danger',
};

function formNameForSlug(slug: string): string {
  return SYSTEM_SLUG_FORMS.find((f) => f.slug === slug)?.name ?? slug;
}

export function CreatedLinkActions({ created }: { created: CreatedFormLink }) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}${created.path}`;
  const formName = formNameForSlug(created.link.form_slug);
  return (
    <Alert variant="success" title="Link único gerado para o cliente">
      <p className="break-all font-mono text-xs">{url}</p>
      <p className="mt-1 text-xs">
        Copie ou compartilhe agora: por segurança, guardamos só o hash do token e o link não
        poderá ser recuperado depois. Para reenviar, gere um novo.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            void navigator.clipboard.writeText(url).then(() => setCopied(true));
          }}
        >
          {copied ? 'Copiado!' : 'Copiar link'}
        </Button>
        <a
          href={formLinkWhatsAppUrl(
            formName,
            url,
            created.link.recipient_name,
            created.link.recipient_whatsapp,
          )}
          target="_blank"
          rel="noreferrer"
        >
          <Button variant="secondary" size="sm">
            Enviar por WhatsApp
          </Button>
        </a>
        <a
          href={formLinkMailtoUrl(
            formName,
            url,
            created.link.recipient_name,
            created.link.recipient_email,
          )}
        >
          <Button variant="secondary" size="sm">
            Enviar por e-mail
          </Button>
        </a>
      </div>
    </Alert>
  );
}

export interface PresetContact {
  id: string;
  full_name: string;
  email?: string | null;
  whatsapp?: string | null;
}

export function GenerateFormLinkForm({
  companyId,
  userId,
  fixedSlug,
  presetContact,
  onCreated,
}: {
  companyId: string | null;
  userId: string | null;
  fixedSlug?: PublicFormSlug;
  presetContact?: PresetContact;
  onCreated?: (created: CreatedFormLink) => void;
}) {
  const [slug, setSlug] = useState<PublicFormSlug>(fixedSlug ?? PUBLIC_FORM_SLUGS.captacao);
  const [contactId, setContactId] = useState(presetContact?.id ?? '');
  const [name, setName] = useState(presetContact?.full_name ?? '');
  const [email, setEmail] = useState(presetContact?.email ?? '');
  const [whatsapp, setWhatsapp] = useState(presetContact?.whatsapp ?? '');
  const [expiresInDays, setExpiresInDays] = useState('7');
  const [created, setCreated] = useState<CreatedFormLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const contactsQuery = useContacts(companyId, {});
  const createMutation = useCreateFormLink(companyId, userId);
  const contacts = contactsQuery.data ?? [];

  function handleContactChange(id: string) {
    setContactId(id);
    const contact = contacts.find((c) => c.id === id);
    if (contact) {
      setName(contact.full_name);
      setEmail(contact.email ?? '');
      setWhatsapp(contact.whatsapp ?? contact.phone ?? '');
    }
  }

  async function handleGenerate() {
    setError(null);
    try {
      const result = await createMutation.mutateAsync({
        slug: fixedSlug ?? slug,
        contactId: contactId || null,
        recipientName: name || null,
        recipientEmail: email || null,
        recipientWhatsapp: whatsapp || null,
        expiresInDays: Number(expiresInDays) || 7,
      });
      setCreated(result);
      onCreated?.(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível gerar o link.');
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {!fixedSlug && (
          <Field label="Formulário">
            <Select value={slug} onChange={(e) => setSlug(e.target.value as PublicFormSlug)}>
              {SYSTEM_SLUG_FORMS.map((form) => (
                <option key={form.slug} value={form.slug}>
                  {form.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {!presetContact && (
          <Field label="Cliente do CRM (opcional)" hint="Vincula a resposta a este contato.">
            <Select value={contactId} onChange={(e) => handleContactChange(e.target.value)}>
              <option value="">Sem vínculo — só nome/contato abaixo</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.full_name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Nome de quem recebe">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do cliente" />
        </Field>
        <Field label="WhatsApp de quem recebe">
          <Input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="67 99999-9999" />
        </Field>
        <Field label="E-mail de quem recebe">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cliente@email.com" />
        </Field>
        <Field label="Expira em (dias, máx. 90)">
          <Input
            type="number"
            min={1}
            max={90}
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(e.target.value)}
          />
        </Field>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <Button onClick={() => void handleGenerate()} loading={createMutation.isPending}>
        Gerar link para cliente
      </Button>
      {created && <CreatedLinkActions created={created} />}
    </div>
  );
}

/**
 * Botão exportado para a ficha do cliente gerar um enlace único já
 * vinculado àquele contato, sem tocar o feature de clientes.
 */
export function GenerateFormLinkButton({
  companyId,
  userId,
  contact,
}: {
  companyId: string | null;
  userId: string | null;
  contact: PresetContact;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Gerar link de formulário para este cliente
      </Button>
    );
  }
  return (
    <div className="space-y-3">
      <GenerateFormLinkForm companyId={companyId} userId={userId} presetContact={contact} />
      <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
        Fechar
      </Button>
    </div>
  );
}

export function FormLinksPanel({
  companyId,
  userId,
  slug,
}: {
  companyId: string | null;
  userId: string | null;
  /** Restringe a um formulário; sem slug, mostra todos. */
  slug?: PublicFormSlug;
}) {
  const linksQuery = useFormLinks(companyId, slug);
  const revokeMutation = useRevokeFormLink(companyId);
  const createMutation = useCreateFormLink(companyId, userId);
  // Tokens gerados nesta sessão (linkId → token): os únicos copiáveis,
  // porque na DB fica só o hash.
  const [sessionTokens, setSessionTokens] = useState<Record<string, string>>({});
  const [lastCreated, setLastCreated] = useState<CreatedFormLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const links = linksQuery.data ?? [];

  function rememberCreated(created: CreatedFormLink) {
    setSessionTokens((prev) => ({ ...prev, [created.link.id]: created.token }));
    setLastCreated(created);
  }

  async function handleRevoke(link: FormLink) {
    setError(null);
    try {
      await revokeMutation.mutateAsync(link.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível revogar o link.');
    }
  }

  /** Reenvio controlado: gera um token novo e revoga o anterior pendente. */
  async function handleRegenerate(link: FormLink) {
    setError(null);
    try {
      const created = await createMutation.mutateAsync({
        slug: link.form_slug as PublicFormSlug,
        contactId: link.contact_id,
        recipientName: link.recipient_name,
        recipientEmail: link.recipient_email,
        recipientWhatsapp: link.recipient_whatsapp,
        expiresInDays: 7,
      });
      rememberCreated(created);
      if (link.status === 'pending') {
        await revokeMutation.mutateAsync(link.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível gerar um novo link.');
    }
  }

  return (
    <Card>
      <CardHeader
        title="Links únicos por cliente"
        subtitle="Cada cliente recebe um link próprio e rastreável. Ao concluir, a resposta fica vinculada a ele e a este link."
      />
      <CardBody className="space-y-4">
        <GenerateFormLinkForm
          companyId={companyId}
          userId={userId}
          fixedSlug={slug}
          onCreated={rememberCreated}
        />
        {lastCreated && sessionTokens[lastCreated.link.id] && (
          <p className="text-xs text-slate-500">
            Último link gerado nesta sessão continua copiável na lista abaixo.
          </p>
        )}
        {error && <Alert variant="error">{error}</Alert>}
        {linksQuery.isError ? (
          <Alert variant="warning">
            Não foi possível carregar os links gerados. Se a tabela de links ainda não foi
            criada (migração 019), esta lista fica disponível após a migração.
          </Alert>
        ) : linksQuery.isLoading ? (
          <p className="text-sm text-slate-500">Carregando links…</p>
        ) : (
          <div className="overflow-x-auto">
            <Table
              headers={['Cliente', 'Formulário', 'Estado', 'Gerado em', 'Expira em', 'Concluído em', 'Ações']}
              emptyMessage={links.length === 0 ? 'Ainda não há links gerados.' : undefined}
            >
              {links.map((link) => {
                const token = sessionTokens[link.id];
                const url = token ? `${window.location.origin}/formularios/link/${token}` : null;
                return (
                  <TableRow key={link.id}>
                    <TableCell>
                      <span className="font-medium">{link.recipient_name ?? '—'}</span>
                      <p className="text-xs text-slate-500">
                        {link.recipient_whatsapp ?? link.recipient_email ?? ''}
                        {link.contact_id ? ' · vinculado ao CRM' : ''}
                      </p>
                      {link.contact_id && (
                        <Link
                          to={`/clientes/${link.contact_id}`}
                          className="text-xs text-emerald-700 hover:underline"
                        >
                          Ver ficha do cliente
                        </Link>
                      )}
                    </TableCell>
                    <TableCell>{formNameForSlug(link.form_slug)}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_BADGE[link.status]}>
                        {FORM_LINK_STATUS_LABELS[link.status]}
                      </Badge>
                    </TableCell>
                    <TableCell>{formatDateTime(link.created_at)}</TableCell>
                    <TableCell>{formatDateTime(link.expires_at)}</TableCell>
                    <TableCell>{formatDateTime(link.completed_at)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        {url ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                void navigator.clipboard.writeText(url).then(() => setCopiedId(link.id));
                              }}
                            >
                              {copiedId === link.id ? 'Copiado!' : 'Copiar'}
                            </Button>
                            <a
                              href={formLinkWhatsAppUrl(
                                formNameForSlug(link.form_slug),
                                url,
                                link.recipient_name,
                                link.recipient_whatsapp,
                              )}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Button variant="ghost" size="sm">
                                WhatsApp
                              </Button>
                            </a>
                            <a
                              href={formLinkMailtoUrl(
                                formNameForSlug(link.form_slug),
                                url,
                                link.recipient_name,
                                link.recipient_email,
                              )}
                            >
                              <Button variant="ghost" size="sm">
                                E-mail
                              </Button>
                            </a>
                          </>
                        ) : (
                          <span className="text-xs text-slate-400" title="Guardamos só o hash do token">
                            Link não recuperável
                          </span>
                        )}
                        {link.status === 'pending' && (
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={revokeMutation.isPending}
                            onClick={() => void handleRevoke(link)}
                          >
                            Revogar
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={createMutation.isPending}
                          onClick={() => void handleRegenerate(link)}
                        >
                          Gerar novo
                        </Button>
                        {link.submission_id && (
                          <Link to={`/formularios/envios/${link.submission_id}`}>
                            <Button variant="ghost" size="sm">
                              Ver resposta
                            </Button>
                          </Link>
                        )}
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
  );
}
