import { useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select, Textarea } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import { useContact, useCreateContact, useUpdateContact } from '../hooks';
import type { ContactRole } from '../types';
import {
  ALL_CONTACT_ROLES,
  CONTACT_ORIGIN_LABELS,
  CONTACT_ROLE_LABELS,
  CONTACT_STATUS_LABELS,
  MARITAL_STATUS_LABELS,
} from '../types';
import type { ContactOrigin, ContactStatus, ContactType, MaritalStatus } from '../types';

const contactSchema = z.object({
  type: z.enum(['person', 'company']),
  full_name: z.string().trim().min(2, 'Introduce el nombre o la razón social.'),
  cpf: z.string().optional(),
  cnpj: z.string().optional(),
  rg: z.string().optional(),
  birth_date: z.string().optional(),
  marital_status: z.string().optional(),
  profession: z.string().optional(),
  phone: z.string().optional(),
  whatsapp: z.string().optional(),
  email: z.union([z.literal(''), z.string().email('Introduce un correo válido.')]).optional(),
  address_street: z.string().optional(),
  address_number: z.string().optional(),
  address_complement: z.string().optional(),
  address_neighborhood: z.string().optional(),
  address_city: z.string().optional(),
  address_state: z.string().max(2, 'Usa la sigla del estado (p. ej. MS).').optional(),
  address_zip_code: z.string().optional(),
  origin: z.string().optional(),
  status: z.enum(['active', 'prospect', 'inactive', 'archived', 'blocked']),
  notes: z.string().optional(),
  roles: z.array(
    z.enum(['owner', 'buyer', 'seller', 'tenant', 'future_tenant', 'investor', 'lawyer', 'supplier', 'worker', 'other']),
  ),
});

type ContactForm = z.infer<typeof contactSchema>;

export function ClientFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const { data: contact, isLoading: contactLoading } = useContact(companyId, id);
  const createMutation = useCreateContact(companyId ?? '');
  const updateMutation = useUpdateContact(companyId ?? '', id ?? '');

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ContactForm>({
    resolver: zodResolver(contactSchema),
    values: contact
      ? {
          type: contact.type,
          full_name: contact.full_name,
          cpf: contact.cpf ?? '',
          cnpj: contact.cnpj ?? '',
          rg: contact.rg ?? '',
          birth_date: contact.birth_date ?? '',
          marital_status: contact.marital_status ?? '',
          profession: contact.profession ?? '',
          phone: contact.phone ?? '',
          whatsapp: contact.whatsapp ?? '',
          email: contact.email ?? '',
          address_street: contact.address_street ?? '',
          address_number: contact.address_number ?? '',
          address_complement: contact.address_complement ?? '',
          address_neighborhood: contact.address_neighborhood ?? '',
          address_city: contact.address_city ?? '',
          address_state: contact.address_state ?? '',
          address_zip_code: contact.address_zip_code ?? '',
          origin: contact.origin ?? '',
          status: contact.status,
          notes: contact.notes ?? '',
          roles: (contact.contact_profiles ?? []).map((p) => p.role),
        }
      : {
          type: 'person',
          full_name: '',
          status: 'prospect',
          roles: [],
        },
  });

  const type = watch('type');
  const error = createMutation.error ?? updateMutation.error;

  if (companyLoading || (isEdit && contactLoading)) {
    return <p className="text-sm text-slate-500">Cargando…</p>;
  }
  if (!company || !companyId) {
    return <Alert variant="warning">No tienes empresa todavía. Crea una empresa para gestionar tus clientes.</Alert>;
  }
  if (isEdit && !contact) {
    return <Alert variant="error">Cliente no encontrado o no pertenece a tu empresa.</Alert>;
  }

  const onSubmit = async (values: ContactForm) => {
    const input = {
      type: values.type as ContactType,
      fullName: values.full_name,
      cpf: values.cpf,
      cnpj: values.cnpj,
      rg: values.rg,
      birthDate: values.birth_date,
      maritalStatus: (values.marital_status || undefined) as MaritalStatus | undefined,
      profession: values.profession,
      phone: values.phone,
      whatsapp: values.whatsapp,
      email: values.email,
      addressStreet: values.address_street,
      addressNumber: values.address_number,
      addressComplement: values.address_complement,
      addressNeighborhood: values.address_neighborhood,
      addressCity: values.address_city,
      addressState: values.address_state,
      addressZipCode: values.address_zip_code,
      origin: (values.origin || undefined) as ContactOrigin | undefined,
      status: values.status as ContactStatus,
      notes: values.notes,
      roles: values.roles as ContactRole[],
    };
    try {
      if (isEdit) {
        await updateMutation.mutateAsync(input);
        navigate(`/clientes/${id}`);
      } else {
        const created = await createMutation.mutateAsync(input);
        navigate(`/clientes/${created.id}`);
      }
    } catch {
      // El error queda visible en el Alert inferior.
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">
        {isEdit ? 'Editar cliente' : 'Nuevo cliente'}
      </h1>

      {error && <Alert variant="error">{errorMessage(error)}</Alert>}

      <Card>
        <CardHeader
          title="Datos del cliente"
          subtitle="Solo el nombre es obligatorio. Los datos personales se tratan según la LGPD."
        />
        <CardBody>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tipo *" error={errors.type?.message}>
                <Select {...register('type')}>
                  <option value="person">Persona</option>
                  <option value="company">Empresa</option>
                </Select>
              </Field>
              <Field label="Estado" error={errors.status?.message}>
                <Select {...register('status')}>
                  {(Object.keys(CONTACT_STATUS_LABELS) as ContactStatus[]).map((status) => (
                    <option key={status} value={status}>
                      {CONTACT_STATUS_LABELS[status]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field
              label={type === 'company' ? 'Razón social *' : 'Nombre completo *'}
              error={errors.full_name?.message}
            >
              <Input {...register('full_name')} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              {type === 'person' ? (
                <Field label="CPF" error={errors.cpf?.message}>
                  <Input {...register('cpf')} placeholder="000.000.000-00" />
                </Field>
              ) : (
                <Field label="CNPJ" error={errors.cnpj?.message}>
                  <Input {...register('cnpj')} placeholder="00.000.000/0001-00" />
                </Field>
              )}
              {type === 'person' ? (
                <Field label="RG" error={errors.rg?.message}>
                  <Input {...register('rg')} />
                </Field>
              ) : (
                <Field label="Origen" error={errors.origin?.message}>
                  <Select {...register('origin')}>
                    <option value="">Sin origen</option>
                    {(Object.keys(CONTACT_ORIGIN_LABELS) as ContactOrigin[]).map((origin) => (
                      <option key={origin} value={origin}>
                        {CONTACT_ORIGIN_LABELS[origin]}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>

            {type === 'person' && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Fecha de nacimiento" error={errors.birth_date?.message}>
                    <Input type="date" {...register('birth_date')} />
                  </Field>
                  <Field label="Estado civil" error={errors.marital_status?.message}>
                    <Select {...register('marital_status')}>
                      <option value="">Sin informar</option>
                      {(Object.keys(MARITAL_STATUS_LABELS) as MaritalStatus[]).map((status) => (
                        <option key={status} value={status}>
                          {MARITAL_STATUS_LABELS[status]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Profesión" error={errors.profession?.message}>
                    <Input {...register('profession')} />
                  </Field>
                  <Field label="Origen" error={errors.origin?.message}>
                    <Select {...register('origin')}>
                      <option value="">Sin origen</option>
                      {(Object.keys(CONTACT_ORIGIN_LABELS) as ContactOrigin[]).map((origin) => (
                        <option key={origin} value={origin}>
                          {CONTACT_ORIGIN_LABELS[origin]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              </>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Teléfono" error={errors.phone?.message}>
                <Input {...register('phone')} />
              </Field>
              <Field label="WhatsApp" error={errors.whatsapp?.message}>
                <Input {...register('whatsapp')} />
              </Field>
            </div>
            <Field label="Correo" error={errors.email?.message}>
              <Input type="email" {...register('email')} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Calle" error={errors.address_street?.message}>
                <Input {...register('address_street')} />
              </Field>
              <Field label="Número" error={errors.address_number?.message}>
                <Input {...register('address_number')} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Complemento" error={errors.address_complement?.message}>
                <Input {...register('address_complement')} />
              </Field>
              <Field label="Barrio" error={errors.address_neighborhood?.message}>
                <Input {...register('address_neighborhood')} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Ciudad" error={errors.address_city?.message}>
                <Input {...register('address_city')} />
              </Field>
              <Field label="Estado (sigla)" error={errors.address_state?.message}>
                <Input maxLength={2} {...register('address_state')} />
              </Field>
              <Field label="CEP" error={errors.address_zip_code?.message}>
                <Input {...register('address_zip_code')} />
              </Field>
            </div>

            <Field label="Papeles del cliente" error={errors.roles?.message}>
              <div className="flex flex-wrap gap-2">
                {ALL_CONTACT_ROLES.map((role) => (
                  <label
                    key={role}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1.5 text-sm text-slate-700 has-checked:border-emerald-600 has-checked:bg-emerald-50 has-checked:text-emerald-800"
                  >
                    <input type="checkbox" value={role} {...register('roles')} className="accent-emerald-700" />
                    {CONTACT_ROLE_LABELS[role]}
                  </label>
                ))}
              </div>
            </Field>

            <Field label="Notas" error={errors.notes?.message}>
              <Textarea {...register('notes')} />
            </Field>

            <div className="flex gap-2">
              <Button type="submit" loading={isSubmitting}>
                {isEdit ? 'Guardar cambios' : 'Crear cliente'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigate(isEdit ? `/clientes/${id}` : '/clientes')}
              >
                Cancelar
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
