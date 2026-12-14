import { Fragment, useMemo, useState } from 'react';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  Modal,
  Select,
  Table,
  TableCell,
  TableRow,
  Textarea,
} from '@/components/ui';
import { errorMessage, formatBRL } from '@/lib/utils';
import { usePartnerMutations, usePartners, usePropertyOptions } from '../hooks';
import type { PartnerInput } from '../services/operacoes';
import { PARTNER_KIND_LABELS, type PartnerCompany, type PartnerKind } from '../types';
import {
  NoCompanyAlert,
  PageShell,
  numberToInput,
  parseNumberInput,
} from '../components/shared';

interface FormState {
  kind: PartnerKind;
  name: string;
  cnpj: string;
  address: string;
  contactName: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  partnershipTerms: string;
  commissionPercent: string;
  isActive: boolean;
}

const EMPTY_FORM: FormState = {
  kind: 'construtora',
  name: '',
  cnpj: '',
  address: '',
  contactName: '',
  phone: '',
  whatsapp: '',
  email: '',
  website: '',
  partnershipTerms: '',
  commissionPercent: '',
  isActive: true,
};

function formFromPartner(partner: PartnerCompany): FormState {
  return {
    kind: partner.kind,
    name: partner.name,
    cnpj: partner.cnpj ?? '',
    address: partner.address ?? '',
    contactName: partner.contact_name ?? '',
    phone: partner.phone ?? '',
    whatsapp: partner.whatsapp ?? '',
    email: partner.email ?? '',
    website: partner.website ?? '',
    partnershipTerms: partner.partnership_terms ?? '',
    commissionPercent: numberToInput(partner.commission_percent),
    isActive: partner.is_active,
  };
}

export function AssociadasPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const partners = usePartners(companyId);
  const properties = usePropertyOptions(companyId);
  const mutations = usePartnerMutations(companyId);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PartnerCompany | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [propertyToLink, setPropertyToLink] = useState('');

  const propertiesByPartner = useMemo(() => {
    const map = new Map<string, NonNullable<typeof properties.data>>();
    for (const property of properties.data ?? []) {
      if (!property.partner_company_id) continue;
      const list = map.get(property.partner_company_id) ?? [];
      list.push(property);
      map.set(property.partner_company_id, list);
    }
    return map;
  }, [properties.data]);

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) return <NoCompanyAlert />;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (partner: PartnerCompany) => {
    setEditing(partner);
    setForm(formFromPartner(partner));
    setFormError(null);
    setModalOpen(true);
  };

  const submit = async () => {
    setFormError(null);
    if (!form.name.trim()) {
      setFormError('Informe o nome da empresa associada.');
      return;
    }
    const input: PartnerInput = {
      kind: form.kind,
      name: form.name.trim(),
      cnpj: form.cnpj,
      address: form.address,
      contactName: form.contactName,
      phone: form.phone,
      whatsapp: form.whatsapp,
      email: form.email,
      website: form.website,
      partnershipTerms: form.partnershipTerms,
      commissionPercent: parseNumberInput(form.commissionPercent),
      isActive: form.isActive,
    };
    try {
      if (editing) await mutations.update.mutateAsync({ id: editing.id, input });
      else await mutations.create.mutateAsync(input);
      setModalOpen(false);
    } catch (error) {
      setFormError(errorMessage(error));
    }
  };

  const unlinkedProperties = (properties.data ?? []).filter((p) => !p.partner_company_id);

  return (
    <PageShell
      title="Empresas associadas"
      subtitle="Construtoras e imobiliárias parceiras, com os termos da parceria e o catálogo de imóveis de cada uma. O percentual de comissão é o combinado com cada associada — informe o seu."
      actions={<Button onClick={openCreate}>Nova associada</Button>}
    >
      {partners.isError && <Alert variant="error">{errorMessage(partners.error)}</Alert>}

      <Card>
        <CardHeader
          title="Associadas"
          subtitle={`${(partners.data ?? []).length} empresa(s) cadastrada(s)`}
        />
        <CardBody>
          {partners.isLoading ? (
            <p className="text-sm text-slate-500">Carregando associadas…</p>
          ) : (
            <Table
              headers={['Empresa', 'Contato', 'Comissão combinada', 'Catálogo', 'Status', '']}
              emptyMessage={
                (partners.data ?? []).length === 0
                  ? 'Nenhuma empresa associada cadastrada.'
                  : undefined
              }
            >
              {(partners.data ?? []).map((partner) => {
                const catalog = propertiesByPartner.get(partner.id) ?? [];
                const expanded = expandedId === partner.id;
                return (
                  <Fragment key={partner.id}>
                    <TableRow>
                      <TableCell>
                        <span className="block font-medium">{partner.name}</span>
                        <span className="block text-xs text-slate-500">
                          {PARTNER_KIND_LABELS[partner.kind]}
                          {partner.cnpj ? ` · CNPJ ${partner.cnpj}` : ''}
                          {partner.address ? ` · ${partner.address}` : ''}
                        </span>
                        {partner.partnership_terms && (
                          <span className="block text-xs text-slate-500">
                            Termos: {partner.partnership_terms}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="block">{partner.contact_name ?? '—'}</span>
                        <span className="block text-xs text-slate-500">
                          {[partner.phone, partner.whatsapp, partner.email]
                            .filter(Boolean)
                            .join(' · ') || 'Sem contato'}
                        </span>
                        {partner.website && (
                          <span className="block text-xs text-slate-500">{partner.website}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {partner.commission_percent != null
                          ? `${partner.commission_percent}%`
                          : 'Não informado'}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setExpandedId(expanded ? null : partner.id)}
                        >
                          {catalog.length} imóvel(is) {expanded ? '▲' : '▼'}
                        </Button>
                      </TableCell>
                      <TableCell>
                        <Badge variant={partner.is_active ? 'success' : 'default'}>
                          {partner.is_active ? 'Ativa' : 'Inativa'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="sm" onClick={() => openEdit(partner)}>
                            Editar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Excluir ${partner.name}? Os imóveis do catálogo serão desvinculados.`,
                                )
                              ) {
                                mutations.remove.mutate(partner.id);
                              }
                            }}
                          >
                            Excluir
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    {expanded && (
                      <TableRow key={`${partner.id}-catalogo`}>
                        <TableCell className="bg-slate-50" >
                          <div className="space-y-3 py-1">
                            <h3 className="text-sm font-semibold text-slate-800">
                              Catálogo de {partner.name}
                            </h3>
                            {catalog.length === 0 ? (
                              <p className="text-sm text-slate-500">
                                Nenhum imóvel vinculado ainda. Vincule abaixo um imóvel já
                                cadastrado.
                              </p>
                            ) : (
                              <ul className="space-y-1.5">
                                {catalog.map((property) => (
                                  <li
                                    key={property.id}
                                    className="flex flex-wrap items-center justify-between gap-2 text-sm"
                                  >
                                    <span>
                                      <strong>{property.commercial_code ?? property.code}</strong>{' '}
                                      — {property.title}
                                      <span className="text-slate-500">
                                        {property.sale_price != null
                                          ? ` · Venda ${formatBRL(property.sale_price)}`
                                          : ''}
                                        {property.rent_price != null
                                          ? ` · Aluguel ${formatBRL(property.rent_price)}`
                                          : ''}
                                        {` · ${property.status}`}
                                      </span>
                                    </span>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={() =>
                                        mutations.setPropertyPartner.mutate({
                                          propertyId: property.id,
                                          partnerCompanyId: null,
                                        })
                                      }
                                    >
                                      Desvincular
                                    </Button>
                                  </li>
                                ))}
                              </ul>
                            )}
                            <div className="flex flex-wrap items-end gap-2">
                              <Field label="Vincular imóvel ao catálogo">
                                <Select
                                  value={propertyToLink}
                                  onChange={(e) => setPropertyToLink(e.target.value)}
                                >
                                  <option value="">— Selecione um imóvel sem associada —</option>
                                  {unlinkedProperties.map((property) => (
                                    <option key={property.id} value={property.id}>
                                      {property.commercial_code ?? property.code} — {property.title}
                                    </option>
                                  ))}
                                </Select>
                              </Field>
                              <Button
                                size="sm"
                                disabled={!propertyToLink}
                                loading={mutations.setPropertyPartner.isPending}
                                onClick={() => {
                                  mutations.setPropertyPartner.mutate(
                                    {
                                      propertyId: propertyToLink,
                                      partnerCompanyId: partner.id,
                                    },
                                    { onSuccess: () => setPropertyToLink('') },
                                  );
                                }}
                              >
                                Vincular
                              </Button>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="bg-slate-50">{''}</TableCell>
                        <TableCell className="bg-slate-50">{''}</TableCell>
                        <TableCell className="bg-slate-50">{''}</TableCell>
                        <TableCell className="bg-slate-50">{''}</TableCell>
                        <TableCell className="bg-slate-50">{''}</TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </Table>
          )}
        </CardBody>
      </Card>

      <Modal
        open={modalOpen}
        title={editing ? 'Editar associada' : 'Nova associada'}
        onClose={() => setModalOpen(false)}
      >
        <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
          {formError && <Alert variant="error">{formError}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo">
              <Select value={form.kind} onChange={(e) => set('kind', e.target.value as PartnerKind)}>
                {(Object.keys(PARTNER_KIND_LABELS) as PartnerKind[]).map((kind) => (
                  <option key={kind} value={kind}>
                    {PARTNER_KIND_LABELS[kind]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Nome *">
              <Input value={form.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <Field label="CNPJ">
              <Input value={form.cnpj} onChange={(e) => set('cnpj', e.target.value)} />
            </Field>
            <Field label="Comissão combinada (%)" hint="Percentual da parceria, se houver.">
              <Input
                inputMode="decimal"
                value={form.commissionPercent}
                onChange={(e) => set('commissionPercent', e.target.value)}
              />
            </Field>
            <Field label="Pessoa de contato">
              <Input value={form.contactName} onChange={(e) => set('contactName', e.target.value)} />
            </Field>
            <Field label="Telefone">
              <Input value={form.phone} onChange={(e) => set('phone', e.target.value)} />
            </Field>
            <Field label="WhatsApp">
              <Input value={form.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} />
            </Field>
            <Field label="E-mail">
              <Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
            </Field>
            <Field label="Site">
              <Input value={form.website} onChange={(e) => set('website', e.target.value)} />
            </Field>
            <Field label="Endereço">
              <Input value={form.address} onChange={(e) => set('address', e.target.value)} />
            </Field>
          </div>
          <Field label="Termos da parceria">
            <Textarea
              value={form.partnershipTerms}
              onChange={(e) => set('partnershipTerms', e.target.value)}
              placeholder="Ex.: exclusividade, prazo, como a comissão é dividida…"
            />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => set('isActive', e.target.checked)}
            />
            Parceria ativa
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void submit()}
              loading={mutations.create.isPending || mutations.update.isPending}
            >
              {editing ? 'Salvar alterações' : 'Cadastrar associada'}
            </Button>
          </div>
        </div>
      </Modal>
    </PageShell>
  );
}
