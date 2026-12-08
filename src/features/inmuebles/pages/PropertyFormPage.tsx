import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select, Textarea } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import {
  PROPERTY_CONDITION_LABELS,
  PROPERTY_FEATURE_LABELS,
  PROPERTY_PURPOSE_LABELS,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type Property,
  type PropertyFeatures,
} from '../types';
import { createProperty, getProperty, listOwners, updateProperty } from '../services/properties';
import { propertyFormSchema, type PropertyFormValues } from '../services/schemas';

function formValuesFromProperty(property: Property): PropertyFormValues {
  return {
    code: property.code,
    title: property.title,
    description: property.description ?? '',
    type: property.type,
    purpose: property.purpose,
    status: property.status,
    condition: property.condition,
    owner_id: property.owner_id ?? '',
    address_street: property.address_street ?? '',
    address_number: property.address_number ?? '',
    address_complement: property.address_complement ?? '',
    address_neighborhood: property.address_neighborhood ?? '',
    address_city: property.address_city ?? 'Campo Grande',
    address_state: property.address_state ?? 'MS',
    address_zip_code: property.address_zip_code ?? '',
    registration_number: property.registration_number ?? '',
    iptu_number: property.iptu_number ?? '',
    iptu_value: property.iptu_value,
    total_area_m2: property.total_area_m2,
    built_area_m2: property.built_area_m2,
    bedrooms: property.bedrooms,
    suites: property.suites,
    bathrooms: property.bathrooms,
    garages: property.garages,
    features: property.features ?? {},
    sale_price: property.sale_price,
    rent_price: property.rent_price,
    condo_fee: property.condo_fee,
    acepta_permuta: property.negotiation_terms?.acepta_permuta ?? false,
    acepta_financiacion: property.negotiation_terms?.acepta_financiacion ?? false,
    entrada_minima: property.negotiation_terms?.entrada_minima ?? null,
  };
}

const EMPTY_VALUES: PropertyFormValues = {
  code: '',
  title: '',
  description: '',
  type: 'apartment',
  purpose: 'sale',
  status: 'capture',
  condition: null,
  owner_id: '',
  address_street: '',
  address_number: '',
  address_complement: '',
  address_neighborhood: '',
  address_city: 'Campo Grande',
  address_state: 'MS',
  address_zip_code: '',
  registration_number: '',
  iptu_number: '',
  iptu_value: null,
  total_area_m2: null,
  built_area_m2: null,
  bedrooms: 0,
  suites: 0,
  bathrooms: 0,
  garages: 0,
  features: {},
  sale_price: null,
  rent_price: null,
  condo_fee: null,
  acepta_permuta: false,
  acepta_financiacion: false,
  entrada_minima: null,
};

/** Formulario de alta y edición de inmuebles (React Hook Form + Zod). */
export function PropertyFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { companyId } = useCurrentCompany();
  const { user } = useCurrentUser();
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const ownersQuery = useQuery({
    queryKey: ['contacts', companyId, 'owners'],
    queryFn: () => listOwners(companyId as string),
    enabled: Boolean(companyId),
  });
  const propertyQuery = useQuery({
    queryKey: ['properties', companyId, id],
    queryFn: () => getProperty(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });

  const form = useForm<PropertyFormValues>({
    // z.coerce.number() acepta string en la entrada (lo que da el <input>)
    // y number en la salida: el resolver genérico de zod no infiere esa
    // asimetría, así que se tipa explícitamente con el tipo de salida.
    resolver: zodResolver(propertyFormSchema) as unknown as Resolver<PropertyFormValues>,
    defaultValues: EMPTY_VALUES,
  });

  // Al cargar el inmueble a editar, rellena el formulario.
  useEffect(() => {
    if (propertyQuery.data) form.reset(formValuesFromProperty(propertyQuery.data));
  }, [propertyQuery.data, form]);

  const saveMutation = useMutation({
    mutationFn: async (values: PropertyFormValues) => {
      if (!companyId) throw new Error('Falta la empresa.');
      const input = {
        code: values.code?.trim() || undefined,
        title: values.title,
        description: values.description || null,
        type: values.type,
        purpose: values.purpose,
        status: values.status,
        condition: values.condition ?? null,
        owner_id: values.owner_id || null,
        address_street: values.address_street || null,
        address_number: values.address_number || null,
        address_complement: values.address_complement || null,
        address_neighborhood: values.address_neighborhood || null,
        address_city: values.address_city || null,
        address_state: values.address_state || null,
        address_zip_code: values.address_zip_code || null,
        registration_number: values.registration_number || null,
        iptu_number: values.iptu_number || null,
        iptu_value: values.iptu_value ?? null,
        total_area_m2: values.total_area_m2 ?? null,
        built_area_m2: values.built_area_m2 ?? null,
        bedrooms: values.bedrooms ?? 0,
        suites: values.suites ?? 0,
        bathrooms: values.bathrooms ?? 0,
        garages: values.garages ?? 0,
        features: values.features ?? {},
        sale_price: values.sale_price ?? null,
        rent_price: values.rent_price ?? null,
        condo_fee: values.condo_fee ?? null,
        negotiation_terms: {
          acepta_permuta: values.acepta_permuta ?? false,
          acepta_financiacion: values.acepta_financiacion ?? false,
          entrada_minima: values.entrada_minima ?? null,
        },
      };
      if (isEdit) {
        return updateProperty(companyId, id as string, input, user?.id);
      }
      return createProperty(companyId, input);
    },
    onSuccess: (property) => {
      void queryClient.invalidateQueries({ queryKey: ['properties', companyId] });
      navigate(`/inmuebles/${property.id}`);
    },
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  const errors = form.formState.errors;
  const owners = ownersQuery.data ?? [];

  if (isEdit && propertyQuery.isLoading) {
    return <p className="text-sm text-slate-500">Cargando inmueble…</p>;
  }
  if (isEdit && (propertyQuery.isError || !propertyQuery.data)) {
    return <Alert variant="error">No se pudo cargar el inmueble para editarlo.</Alert>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {isEdit ? 'Editar inmueble' : 'Nuevo inmueble'}
        </h1>
        <p className="text-slate-600">
          {isEdit
            ? 'Los cambios de precio y de propietario quedan en el historial del inmueble.'
            : 'El código se genera automáticamente si lo dejas vacío. El propietario se puede asignar ahora o después.'}
        </p>
      </div>

      {message && <Alert variant="error">{message.text}</Alert>}

      <form onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))} className="space-y-6" noValidate>
        <Card>
          <CardHeader title="Datos básicos" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Título *" error={errors.title?.message}>
              <Input placeholder="Apartamento 2 dormitorios en el centro" {...form.register('title')} />
            </Field>
            <Field label="Código" hint="Vacío = automático (p. ej. APT-0001). Único por empresa." error={errors.code?.message}>
              <Input placeholder="APT-0001" {...form.register('code')} />
            </Field>
            <Field label="Tipo *" error={errors.type?.message}>
              <Select {...form.register('type')}>
                {Object.entries(PROPERTY_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Finalidad *" error={errors.purpose?.message}>
              <Select {...form.register('purpose')}>
                {Object.entries(PROPERTY_PURPOSE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Estado *" error={errors.status?.message}>
              <Select {...form.register('status')}>
                {Object.entries(PROPERTY_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Condición">
              <Select {...form.register('condition')} value={form.watch('condition') ?? ''}>
                <option value="">Sin informar</option>
                {Object.entries(PROPERTY_CONDITION_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Propietario" hint="Contacto del CRM. Sin propietario, el inmueble no se puede registrar como captación activa.">
              <Select {...form.register('owner_id')}>
                <option value="">Sin propietario todavía</option>
                {owners.map((owner) => (
                  <option key={owner.id} value={owner.id}>
                    {owner.full_name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Descripción">
                <Textarea placeholder="Descripción del inmueble…" {...form.register('description')} />
              </Field>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Dirección" />
          <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Calle">
              <Input {...form.register('address_street')} />
            </Field>
            <Field label="Número">
              <Input {...form.register('address_number')} />
            </Field>
            <Field label="Complemento">
              <Input {...form.register('address_complement')} />
            </Field>
            <Field label="Barrio">
              <Input {...form.register('address_neighborhood')} />
            </Field>
            <Field label="Ciudad">
              <Input {...form.register('address_city')} />
            </Field>
            <Field label="UF">
              <Input maxLength={2} {...form.register('address_state')} />
            </Field>
            <Field label="CEP">
              <Input {...form.register('address_zip_code')} />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Valores y medidas" />
          <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Precio de venta (R$)" error={errors.sale_price?.message}>
              <Input type="number" min={0} step="0.01" {...form.register('sale_price')} />
            </Field>
            <Field label="Precio de alquiler mensual (R$)" error={errors.rent_price?.message}>
              <Input type="number" min={0} step="0.01" {...form.register('rent_price')} />
            </Field>
            <Field label="Condomínio (R$)" error={errors.condo_fee?.message}>
              <Input type="number" min={0} step="0.01" {...form.register('condo_fee')} />
            </Field>
            <Field label="Área total (m²)" error={errors.total_area_m2?.message}>
              <Input type="number" min={0} step="0.01" {...form.register('total_area_m2')} />
            </Field>
            <Field label="Área construida (m²)" error={errors.built_area_m2?.message}>
              <Input type="number" min={0} step="0.01" {...form.register('built_area_m2')} />
            </Field>
            <Field label="Valor IPTU (R$)">
              <Input type="number" min={0} step="0.01" {...form.register('iptu_value')} />
            </Field>
            <Field label="Dormitorios">
              <Input type="number" min={0} step={1} {...form.register('bedrooms')} />
            </Field>
            <Field label="Suites">
              <Input type="number" min={0} step={1} {...form.register('suites')} />
            </Field>
            <Field label="Baños">
              <Input type="number" min={0} step={1} {...form.register('bathrooms')} />
            </Field>
            <Field label="Vagas">
              <Input type="number" min={0} step={1} {...form.register('garages')} />
            </Field>
            <Field label="Matrícula">
              <Input {...form.register('registration_number')} />
            </Field>
            <Field label="Inscripción IPTU">
              <Input {...form.register('iptu_number')} />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Características y negociación" />
          <CardBody className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(PROPERTY_FEATURE_LABELS) as Array<keyof PropertyFeatures>).map((key) => (
                <label key={key} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-emerald-700"
                    {...form.register(`features.${key}`)}
                  />
                  {PROPERTY_FEATURE_LABELS[key]}
                </label>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" className="h-4 w-4 accent-emerald-700" {...form.register('acepta_permuta')} />
                Acepta permuta
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" className="h-4 w-4 accent-emerald-700" {...form.register('acepta_financiacion')} />
                Acepta financiación
              </label>
              <Field label="Entrada mínima (R$)">
                <Input type="number" min={0} step="0.01" {...form.register('entrada_minima')} />
              </Field>
            </div>
          </CardBody>
        </Card>

        <div className="flex gap-2">
          <Button type="submit" loading={saveMutation.isPending}>
            {isEdit ? 'Guardar cambios' : 'Crear inmueble'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => navigate(-1)}>
            Cancelar
          </Button>
        </div>
      </form>
    </div>
  );
}
