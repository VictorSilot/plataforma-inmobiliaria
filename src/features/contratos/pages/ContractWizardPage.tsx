import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import {
  useContractBrokers,
  useContractCompany,
  useContractParties,
  useContractParty,
  useContractProperties,
  useContractProperty,
  useCreateContract,
  useCurrentUserId,
  useGenerateContractDocument,
  useImportCreciTemplates,
  useTemplate,
  useTemplates,
} from '../hooks';
import { DocumentPreview } from '../components/DocumentPreview';
import { buildContractData, fillTemplate } from '../services/variables';
import { TEMPLATE_CATEGORY_LABELS } from '../types';
import type { ContractData, TemplateField } from '../types';

const STEPS = [
  'Cliente',
  'Proprietário',
  'Imóvel',
  'Modelo',
  'Dados',
  'Prévia',
];

/** Campos de contrato que o usuário pode escrever mesmo que não estejam em fields_schema. */
const STANDARD_CONTRACT_FIELDS: TemplateField[] = [
  { key: 'fecha_inicio', label: 'Data de início', type: 'date', required: true },
  { key: 'fecha_fin', label: 'Data de término', type: 'date', required: false },
  { key: 'plazo_meses', label: 'Prazo (meses)', type: 'number', required: false },
  { key: 'dia_vencimiento', label: 'Dia de vencimento', type: 'number', required: false },
];

/**
 * Gerador de contrato passo a passo (Etapa 6).
 *
 * 1–4: escolhem-se cliente, proprietário, imóvel e modelo (dados reais
 * do sistema). 5: os dados são preenchidos automaticamente; o usuário só escreve
 * ou corrige os campos autorizados (os de fields_schema e os
 * padrão de contrato). 6: prévia completa e geração do PDF,
 * que cria o contrato em rascunho com sua primeira versão.
 *
 * O contrato nasce em rascunho: nunca é ativado a partir daqui.
 */
export function ContractWizardPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const userId = useCurrentUserId();

  const [step, setStep] = useState(0);
  const [clientId, setClientId] = useState(searchParams.get('cliente') ?? '');
  const [ownerId, setOwnerId] = useState(searchParams.get('proprietario') ?? '');
  const [propertyId, setPropertyId] = useState(searchParams.get('imovel') ?? '');
  const [templateId, setTemplateId] = useState('');
  const [brokerId, setBrokerId] = useState('');
  const [guarantorId, setGuarantorId] = useState('');
  const [signingDate, setSigningDate] = useState(new Date().toISOString().slice(0, 10));
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  /** Valores que o usuário escreve ou corrige (têm prioridade sobre o preenchido automaticamente). */
  const [overrides, setOverrides] = useState<ContractData>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const { data: parties } = useContractParties(companyId);
  const { data: properties } = useContractProperties(companyId);
  const { data: templates } = useTemplates(companyId, { status: 'active' });
  const { data: brokers } = useContractBrokers(companyId);
  const { data: companyData } = useContractCompany(companyId);
  const { data: client } = useContractParty(companyId, clientId || undefined);
  const { data: owner } = useContractParty(companyId, ownerId || undefined);
  const { data: property } = useContractProperty(companyId, propertyId || undefined);
  const { data: guarantor } = useContractParty(companyId, guarantorId || undefined);
  const importCreciMutation = useImportCreciTemplates(companyId ?? '');
  const { data: template } = useTemplate(companyId, templateId || undefined);

  const createMutation = useCreateContract(companyId ?? '');
  const generateMutation = useGenerateContractDocument(companyId ?? '');

  const broker = useMemo(
    () => (brokers ?? []).find((b) => b.id === brokerId) ?? null,
    [brokers, brokerId],
  );

  /** Dados preenchidos automaticamente com as entidades escolhidas + o que o usuário escreveu. */
  const effectiveData = useMemo<ContractData>(() => {
    if (!template) return { ...overrides };
    return buildContractData({
      company: companyData ?? null,
      client: client ?? null,
      owner: owner ?? null,
      property: property ?? null,
      broker,
      guarantor: guarantor ?? null,
      signingDate,
      extra: overrides,
    });
  }, [template, companyData, client, owner, property, broker, guarantor, signingDate, overrides]);

  const suggestedTitle = useMemo(() => {
    if (!template || !property || !client) return '';
    return `Contrato de ${TEMPLATE_CATEGORY_LABELS[template.category].toLowerCase()} — ${property.code} — ${client.full_name}`;
  }, [template, property, client]);

  const displayTitle = titleTouched ? title : suggestedTitle;

  /** Campos editáveis: fields_schema do modelo + padrão não repetidos. */
  const editableFields = useMemo<TemplateField[]>(() => {
    if (!template) return [];
    const schemaKeys = new Set(template.fields_schema.map((field) => field.key));
    return [
      ...template.fields_schema,
      ...STANDARD_CONTRACT_FIELDS.filter((field) => !schemaKeys.has(field.key)),
    ];
  }, [template]);

  const preview = useMemo(() => {
    if (!template) return null;
    return fillTemplate(template.body, effectiveData, template.fields_schema);
  }, [template, effectiveData]);

  const requiredMissing = useMemo(() => {
    if (!template) return [];
    return editableFields
      .filter((field) => field.required)
      .filter((field) => {
        const value = effectiveData[field.key];
        return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
      })
      .map((field) => field.label);
  }, [template, editableFields, effectiveData]);

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem empresa. Crie uma empresa para gerar contratos.</Alert>;
  }

  const setOverride = (key: string, value: string | number | null) => {
    setOverrides((prev) => ({ ...prev, [key]: value }));
  };

  const canContinue = () => {
    if (step === 0) return clientId !== '';
    if (step === 1) return ownerId !== '';
    if (step === 2) return propertyId !== '';
    if (step === 3) return templateId !== '';
    if (step === 4) return displayTitle.trim().length >= 2 && requiredMissing.length === 0;
    return true;
  };

  const handleGenerate = async () => {
    if (!template || !displayTitle.trim()) return;
    setSubmitError(null);
    try {
      const contract = await createMutation.mutateAsync({
        templateId: template.id,
        templateVersion: template.version,
        propertyId: propertyId || null,
        ownerId: ownerId || null,
        clientId: clientId || null,
        brokerId: brokerId || null,
        guarantorId: guarantorId || null,
        title: displayTitle.trim(),
        data: effectiveData,
      });
      await generateMutation.mutateAsync({ contract, template, data: effectiveData });
      navigate(`/contratos/${contract.id}`);
    } catch (err) {
      setSubmitError(errorMessage(err));
    }
  };

  const renderFieldInput = (field: TemplateField) => {
    const value = effectiveData[field.key];
    const stringValue = value === null || value === undefined ? '' : String(value);
    if (field.type === 'date') {
      return (
        <Input
          type="date"
          value={stringValue}
          onChange={(event) => setOverride(field.key, event.target.value || null)}
        />
      );
    }
    if (field.type === 'number' || field.type === 'money') {
      return (
        <Input
          type="number"
          inputMode="decimal"
          step={field.type === 'money' ? '0.01' : '1'}
          min="0"
          value={stringValue}
          onChange={(event) => {
            const raw = event.target.value;
            setOverride(field.key, raw === '' ? null : Number(raw));
          }}
        />
      );
    }
    return (
      <Input
        value={stringValue}
        onChange={(event) => setOverride(field.key, event.target.value || null)}
      />
    );
  };

  const isBusy = createMutation.isPending || generateMutation.isPending;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Gerar contrato</h1>
        <p className="mt-1 text-sm text-slate-500">
          Passo {step + 1} de {STEPS.length}: {STEPS[step]}. Os dados são preenchidos com informações
          reais do sistema; o contrato nasce em rascunho.
        </p>
      </div>

      <ol className="flex flex-wrap gap-2" aria-label="Progresso do gerador">
        {STEPS.map((label, index) => (
          <li
            key={label}
            className={
              index === step
                ? 'rounded-full bg-emerald-700 px-3 py-1 text-xs font-medium text-white'
                : index < step
                  ? 'rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800'
                  : 'rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600'
            }
          >
            {index + 1}. {label}
          </li>
        ))}
      </ol>

      {submitError && <Alert variant="error">{submitError}</Alert>}

      {step === 0 && (
        <Card>
          <CardHeader title="Cliente" subtitle="Para quem é o contrato? (comprador ou locatário)." />
          <CardBody>
            <Field label="Cliente">
              <Select value={clientId} onChange={(event) => setClientId(event.target.value)}>
                <option value="">Selecione um cliente…</option>
                {(parties ?? []).map((party) => (
                  <option key={party.id} value={party.id}>
                    {party.full_name}
                    {party.cpf ? ` — CPF ${party.cpf}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <p className="mt-3 text-sm text-slate-500">
              O cliente não está na lista?{' '}
              <Link to="/clientes/nuevo" className="text-emerald-700 hover:underline">
                Crie-o primeiro em Clientes
              </Link>
              .
            </p>
          </CardBody>
        </Card>
      )}

      {step === 1 && (
        <Card>
          <CardHeader title="Proprietário" subtitle="Quem é o proprietário do imóvel?" />
          <CardBody>
            <Field label="Proprietário">
              <Select value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
                <option value="">Selecione um proprietário…</option>
                {(parties ?? []).map((party) => (
                  <option key={party.id} value={party.id}>
                    {party.full_name}
                    {party.cpf ? ` — CPF ${party.cpf}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </CardBody>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader title="Imóvel" subtitle="Sobre qual imóvel é o contrato?" />
          <CardBody>
            <Field label="Imóvel">
              <Select
                value={propertyId}
                onChange={(event) => {
                  setPropertyId(event.target.value);
                  const chosen = (properties ?? []).find((item) => item.id === event.target.value);
                  if (chosen?.owner_id) setOwnerId(chosen.owner_id);
                }}
              >
                <option value="">Selecione um imóvel…</option>
                {(properties ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code} — {item.title}
                  </option>
                ))}
              </Select>
            </Field>
            {property && property.owner_id && property.owner_id !== ownerId && (
              <p className="mt-3 text-sm text-amber-700">
                Aviso: este imóvel tem outro proprietário cadastrado. Revise a seleção do
                passo anterior antes de gerar.
              </p>
            )}
            {property && (
              <p className="mt-3 text-sm text-slate-500">
                Endereço: {property.address_neighborhood ?? '—'}, {property.address_city ?? '—'}
                {' · '}
                Aluguel: {property.rent_price !== null ? `R$ ${property.rent_price}` : '—'}
                {' · '}
                Venda: {property.sale_price !== null ? `R$ ${property.sale_price}` : '—'}
              </p>
            )}
          </CardBody>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader title="Modelo" subtitle="O texto legal do modelo é fornecido por Victor ou seu assessor jurídico." />
          <CardBody>
            {(templates ?? []).length === 0 ? (
              <div className="space-y-3">
                <Alert variant="warning">
                  Não há modelos ativos. Importe os 42 modelos de referência do CRECI-MS
                  (editáveis, marcados para revisão) ou crie um modelo próprio.
                </Alert>
                <Button
                  loading={importCreciMutation.isPending}
                  onClick={() => void importCreciMutation.mutateAsync()}
                >
                  Importar modelos CRECI-MS
                </Button>
              </div>
            ) : (
              <Field label="Modelo">
                <Select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                  <option value="">Selecione um modelo…</option>
                  {(templates ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} (v{item.version} · {TEMPLATE_CATEGORY_LABELS[item.category]} ·{' '}
                      {item.language === 'pt' ? 'português' : 'espanhol'})
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {template && (
              <p className="mt-3 text-sm text-slate-500">
                Este modelo será gerado em {template.language === 'pt' ? 'português' : 'espanhol'}.
                Se o idioma não estiver correto, corrija-o no modelo antes de gerar.
              </p>
            )}
          </CardBody>
        </Card>
      )}

      {step === 4 && template && (
        <Card>
          <CardHeader
            title="Dados do contrato"
            subtitle="Os dados do cliente, proprietário e imóvel já vêm preenchidos. Escreva ou corrija apenas os campos abaixo."
          />
          <CardBody className="space-y-4">
            <Field label="Título do contrato">
              <Input
                value={displayTitle}
                onChange={(event) => {
                  setTitleTouched(true);
                  setTitle(event.target.value);
                }}
              />
            </Field>
            <Field label="Corretor responsável (opcional)">
              <Select value={brokerId} onChange={(event) => setBrokerId(event.target.value)}>
                <option value="">Sem corretor atribuído</option>
                {(brokers ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.full_name} — CRECI {item.creci} {item.creci_state}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Fiador (opcional)">
                <Select value={guarantorId} onChange={(event) => setGuarantorId(event.target.value)}>
                  <option value="">Sem fiador</option>
                  {(parties ?? []).map((party) => (
                    <option key={party.id} value={party.id}>
                      {party.full_name}
                      {party.cpf ? ` — CPF ${party.cpf}` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Data de assinatura" hint="Por padrão, hoje. Escolha outro dia se precisar.">
                <Input
                  type="date"
                  value={signingDate}
                  onChange={(event) => setSigningDate(event.target.value)}
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {editableFields.map((field) => (
                <Field
                  key={field.key}
                  label={`${field.label}${field.required ? ' *' : ''}`}
                  hint={
                    field.key === 'fecha_fin'
                      ? 'Se você a deixar vazia, ela é calculada a partir da data de início e do prazo.'
                      : undefined
                  }
                >
                  {renderFieldInput(field)}
                </Field>
              ))}
            </div>
            {requiredMissing.length > 0 && (
              <Alert variant="warning">
                Faltam campos obrigatórios: {requiredMissing.join(', ')}.
              </Alert>
            )}
            <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">
              <p className="font-medium text-slate-800">Dados preenchidos automaticamente</p>
              <p className="mt-1">
                Cliente: {client?.full_name ?? '—'} · Proprietário: {owner?.full_name ?? '—'} ·
                Imóvel: {property ? `${property.code} — ${property.title}` : '—'}
              </p>
            </div>
          </CardBody>
        </Card>
      )}

      {step === 5 && template && preview && (
        <Card>
          <CardHeader
            title="Prévia"
            subtitle="Revise o documento completo antes de gerar. O contrato é criado em rascunho."
          />
          <CardBody>
            <DocumentPreview
              text={preview.text}
              missing={preview.missing}
              templateName={template.name}
              language={template.language}
            />
          </CardBody>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        {step > 0 && (
          <Button variant="secondary" disabled={isBusy} onClick={() => setStep(step - 1)}>
            Voltar
          </Button>
        )}
        {step < STEPS.length - 1 && (
          <Button disabled={!canContinue() || isBusy} onClick={() => setStep(step + 1)}>
            Continuar
          </Button>
        )}
        {step === STEPS.length - 1 && (
          <Button loading={isBusy} disabled={!canContinue()} onClick={() => void handleGenerate()}>
            Gerar contrato (rascunho)
          </Button>
        )}
        <Link to="/contratos">
          <Button variant="ghost" disabled={isBusy}>
            Cancelar
          </Button>
        </Link>
      </div>
      <p className="text-xs text-slate-500">
        Usuário: {userId ?? 'sem sessão'} · O contrato gerado fica em rascunho e só é ativado
        com confirmação explícita a partir da sua ficha.
      </p>
    </div>
  );
}
