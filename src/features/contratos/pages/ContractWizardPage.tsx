import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
  useTemplate,
  useTemplates,
} from '../hooks';
import { DocumentPreview } from '../components/DocumentPreview';
import { buildContractData, fillTemplate } from '../services/variables';
import { TEMPLATE_CATEGORY_LABELS } from '../types';
import type { ContractData, TemplateField } from '../types';

const STEPS = [
  'Cliente',
  'Propietario',
  'Inmueble',
  'Plantilla',
  'Datos',
  'Vista previa',
];

/** Campos de contrato que el usuario puede escribir aunque no estén en fields_schema. */
const STANDARD_CONTRACT_FIELDS: TemplateField[] = [
  { key: 'fecha_inicio', label: 'Fecha de inicio', type: 'date', required: true },
  { key: 'fecha_fin', label: 'Fecha de fin', type: 'date', required: false },
  { key: 'plazo_meses', label: 'Plazo (meses)', type: 'number', required: false },
  { key: 'dia_vencimiento', label: 'Día de vencimiento', type: 'number', required: false },
];

/**
 * Generador de contrato paso a paso (Etapa 6).
 *
 * 1–4: se eligen cliente, propietario, inmueble y plantilla (datos reales
 * del sistema). 5: los datos se rellenan solos; el usuario solo escribe
 * o corrige los campos autorizados (los de fields_schema y los
 * estándar de contrato). 6: vista previa completa y generación del PDF,
 * que crea el contrato en borrador con su primera versión.
 *
 * El contrato nace en borrador: nunca se activa desde aquí.
 */
export function ContractWizardPage() {
  const navigate = useNavigate();
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const userId = useCurrentUserId();

  const [step, setStep] = useState(0);
  const [clientId, setClientId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [propertyId, setPropertyId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [brokerId, setBrokerId] = useState('');
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  /** Valores que el usuario escribe o corrige (tienen prioridad sobre lo autocompletado). */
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
  const { data: template } = useTemplate(companyId, templateId || undefined);

  const createMutation = useCreateContract(companyId ?? '');
  const generateMutation = useGenerateContractDocument(companyId ?? '');

  const broker = useMemo(
    () => (brokers ?? []).find((b) => b.id === brokerId) ?? null,
    [brokers, brokerId],
  );

  /** Datos autocompletados con las entidades elegidas + lo que el usuario escribió. */
  const effectiveData = useMemo<ContractData>(() => {
    if (!template) return { ...overrides };
    return buildContractData({
      company: companyData ?? null,
      client: client ?? null,
      owner: owner ?? null,
      property: property ?? null,
      broker,
      extra: overrides,
    });
  }, [template, companyData, client, owner, property, broker, overrides]);

  const suggestedTitle = useMemo(() => {
    if (!template || !property || !client) return '';
    return `Contrato de ${TEMPLATE_CATEGORY_LABELS[template.category].toLowerCase()} — ${property.code} — ${client.full_name}`;
  }, [template, property, client]);

  const displayTitle = titleTouched ? title : suggestedTitle;

  /** Campos editables: fields_schema de la plantilla + estándar no repetidos. */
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

  if (companyLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">No tienes empresa todavía. Crea una empresa para generar contratos.</Alert>;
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
        <h1 className="text-2xl font-bold text-slate-900">Generar contrato</h1>
        <p className="mt-1 text-sm text-slate-500">
          Paso {step + 1} de {STEPS.length}: {STEPS[step]}. Los datos se rellenan con información
          real del sistema; el contrato nace en borrador.
        </p>
      </div>

      <ol className="flex flex-wrap gap-2" aria-label="Progreso del generador">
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
          <CardHeader title="Cliente" subtitle="¿Para quién es el contrato? (comprador o inquilino)." />
          <CardBody>
            <Field label="Cliente">
              <Select value={clientId} onChange={(event) => setClientId(event.target.value)}>
                <option value="">Selecciona un cliente…</option>
                {(parties ?? []).map((party) => (
                  <option key={party.id} value={party.id}>
                    {party.full_name}
                    {party.cpf ? ` — CPF ${party.cpf}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <p className="mt-3 text-sm text-slate-500">
              ¿El cliente no está en la lista?{' '}
              <Link to="/clientes/nuevo" className="text-emerald-700 hover:underline">
                Créalo primero en Clientes
              </Link>
              .
            </p>
          </CardBody>
        </Card>
      )}

      {step === 1 && (
        <Card>
          <CardHeader title="Propietario" subtitle="¿Quién es el propietario del inmueble?" />
          <CardBody>
            <Field label="Propietario">
              <Select value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
                <option value="">Selecciona un propietario…</option>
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
          <CardHeader title="Inmueble" subtitle="¿Sobre qué inmueble es el contrato?" />
          <CardBody>
            <Field label="Inmueble">
              <Select value={propertyId} onChange={(event) => setPropertyId(event.target.value)}>
                <option value="">Selecciona un inmueble…</option>
                {(properties ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code} — {item.title}
                  </option>
                ))}
              </Select>
            </Field>
            {property && property.owner_id && property.owner_id !== ownerId && (
              <p className="mt-3 text-sm text-amber-700">
                Aviso: este inmueble tiene otro propietario registrado. Revisa la selección del
                paso anterior antes de generar.
              </p>
            )}
            {property && (
              <p className="mt-3 text-sm text-slate-500">
                Dirección: {property.address_neighborhood ?? '—'}, {property.address_city ?? '—'}
                {' · '}
                Alquiler: {property.rent_price !== null ? `R$ ${property.rent_price}` : '—'}
                {' · '}
                Venta: {property.sale_price !== null ? `R$ ${property.sale_price}` : '—'}
              </p>
            )}
          </CardBody>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader title="Plantilla" subtitle="El texto legal de la plantilla lo aporta Victor o su asesor jurídico." />
          <CardBody>
            {(templates ?? []).length === 0 ? (
              <Alert variant="warning">
                No hay plantillas activas.{' '}
                <Link to="/plantillas/nueva" className="text-emerald-700 hover:underline">
                  Crea la primera plantilla
                </Link>{' '}
                antes de generar un contrato.
              </Alert>
            ) : (
              <Field label="Plantilla">
                <Select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                  <option value="">Selecciona una plantilla…</option>
                  {(templates ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} (v{item.version} · {TEMPLATE_CATEGORY_LABELS[item.category]} ·{' '}
                      {item.language === 'pt' ? 'portugués' : 'español'})
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {template && (
              <p className="mt-3 text-sm text-slate-500">
                Esta plantilla se generará en {template.language === 'pt' ? 'portugués' : 'español'}.
                Si el idioma no es el correcto, corrígelo en la plantilla antes de generar.
              </p>
            )}
          </CardBody>
        </Card>
      )}

      {step === 4 && template && (
        <Card>
          <CardHeader
            title="Datos del contrato"
            subtitle="Los datos del cliente, propietario e inmueble ya vienen rellenados. Escribe o corrige solo los campos de abajo."
          />
          <CardBody className="space-y-4">
            <Field label="Título del contrato">
              <Input
                value={displayTitle}
                onChange={(event) => {
                  setTitleTouched(true);
                  setTitle(event.target.value);
                }}
              />
            </Field>
            <Field label="Corredor responsable (opcional)">
              <Select value={brokerId} onChange={(event) => setBrokerId(event.target.value)}>
                <option value="">Sin corredor asignado</option>
                {(brokers ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.full_name} — CRECI {item.creci} {item.creci_state}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {editableFields.map((field) => (
                <Field
                  key={field.key}
                  label={`${field.label}${field.required ? ' *' : ''}`}
                  hint={
                    field.key === 'fecha_fin'
                      ? 'Si la dejas vacía, se calcula desde la fecha de inicio y el plazo.'
                      : undefined
                  }
                >
                  {renderFieldInput(field)}
                </Field>
              ))}
            </div>
            {requiredMissing.length > 0 && (
              <Alert variant="warning">
                Faltan campos obligatorios: {requiredMissing.join(', ')}.
              </Alert>
            )}
            <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">
              <p className="font-medium text-slate-800">Datos autocompletados</p>
              <p className="mt-1">
                Cliente: {client?.full_name ?? '—'} · Propietario: {owner?.full_name ?? '—'} ·
                Inmueble: {property ? `${property.code} — ${property.title}` : '—'}
              </p>
            </div>
          </CardBody>
        </Card>
      )}

      {step === 5 && template && preview && (
        <Card>
          <CardHeader
            title="Vista previa"
            subtitle="Revisa el documento completo antes de generar. El contrato se crea en borrador."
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
            Atrás
          </Button>
        )}
        {step < STEPS.length - 1 && (
          <Button disabled={!canContinue() || isBusy} onClick={() => setStep(step + 1)}>
            Continuar
          </Button>
        )}
        {step === STEPS.length - 1 && (
          <Button loading={isBusy} disabled={!canContinue()} onClick={() => void handleGenerate()}>
            Generar contrato (borrador)
          </Button>
        )}
        <Link to="/contratos">
          <Button variant="ghost" disabled={isBusy}>
            Cancelar
          </Button>
        </Link>
      </div>
      <p className="text-xs text-slate-500">
        Usuario: {userId ?? 'sin sesión'} · El contrato generado queda en borrador y solo se activa
        con confirmación explícita desde su ficha.
      </p>
    </div>
  );
}
