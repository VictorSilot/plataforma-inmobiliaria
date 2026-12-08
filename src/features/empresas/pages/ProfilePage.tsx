import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { requireSupabase } from '@/lib/supabase';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui';
import { errorMessage, formatDateTime } from '@/lib/utils';

const profileSchema = z.object({
  full_name: z.string().min(2, 'Introduce tu nombre completo.'),
  phone: z.string().optional(),
  job_title: z.string().optional(),
  lgpd_consent: z.boolean(),
});

type ProfileForm = z.infer<typeof profileSchema>;

const LGPD_CONSENT_TEXT =
  'Acepto que la empresa trate mis datos personales (nombre, correo y teléfono) solo para el uso interno de la plataforma, conforme a la LGPD (Ley 13.709/2018).';

/**
 * Perfil del usuario: datos personales mínimos (LGPD), cargo, roles y
 * empresa. El consentimiento LGPD se guarda con fecha en
 * profiles.preferences (jsonb) y puede revocarse desmarcando la casilla.
 */
export function ProfilePage() {
  const { profile, user, roleNames, isLoading } = useCurrentUser();
  const { company } = useCurrentCompany();
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const preferences = (profile?.preferences ?? {}) as Record<string, unknown>;
  const consentAt =
    typeof preferences.lgpd_consent_at === 'string' ? preferences.lgpd_consent_at : null;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    values: profile
      ? {
          full_name: profile.full_name,
          phone: profile.phone ?? '',
          job_title: profile.job_title ?? '',
          lgpd_consent: consentAt !== null,
        }
      : undefined,
  });

  if (isLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!profile) return <Alert variant="warning">No tienes perfil todavía.</Alert>;

  const onSubmit = async (values: ProfileForm) => {
    setMessage(null);
    try {
      const supabase = requireSupabase();
      const nextPreferences: Record<string, unknown> = { ...preferences };
      if (values.lgpd_consent && !consentAt) {
        nextPreferences.lgpd_consent_at = new Date().toISOString();
        nextPreferences.lgpd_consent_text = LGPD_CONSENT_TEXT;
      } else if (!values.lgpd_consent) {
        delete nextPreferences.lgpd_consent_at;
        delete nextPreferences.lgpd_consent_text;
      }
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: values.full_name,
          phone: values.phone || null,
          job_title: values.job_title || null,
          preferences: nextPreferences,
        })
        .eq('id', profile.id);
      if (error) throw new Error(errorMessage(error));
      setMessage({ type: 'success', text: 'Perfil actualizado.' });
    } catch (error) {
      setMessage({ type: 'error', text: errorMessage(error) });
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Mi perfil</h1>

      {message && (
        <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
      )}

      <Card>
        <CardHeader
          title="Datos personales"
          subtitle="Solo se guardan los datos necesarios para trabajar en la plataforma."
        />
        <CardBody>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <Field label="Nombre completo *" error={errors.full_name?.message}>
              <Input {...register('full_name')} />
            </Field>
            <Field label="Correo electrónico">
              <Input readOnly value={profile.email} aria-label="Correo electrónico (no editable)" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Teléfono" error={errors.phone?.message}>
                <Input placeholder="(67) 99999-0000" {...register('phone')} />
              </Field>
              <Field label="Cargo" error={errors.job_title?.message}>
                <Input placeholder="Corretora" {...register('job_title')} />
              </Field>
            </div>
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                {...register('lgpd_consent')}
                className="mt-0.5 h-4 w-4 accent-emerald-700"
              />
              <span>{LGPD_CONSENT_TEXT}</span>
            </label>
            {consentAt && (
              <p className="text-xs text-slate-500">
                Consentimiento registrado el {formatDateTime(consentAt)}.
              </p>
            )}
            <Button type="submit" loading={isSubmitting}>
              Guardar cambios
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Mi empresa y mis roles" />
        <CardBody className="space-y-2 text-sm">
          <p>
            <span className="font-medium text-slate-700">Empresa: </span>
            {company?.trade_name ?? company?.legal_name ?? '—'}
          </p>
          <p>
            <span className="font-medium text-slate-700">Correo de acceso: </span>
            {user?.email}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-700">Roles:</span>
            {roleNames.length === 0 ? (
              <span className="text-slate-500">Sin roles asignados todavía.</span>
            ) : (
              roleNames.map((name) => (
                <Badge key={name} variant="info">
                  {name}
                </Badge>
              ))
            )}
          </div>
          <p className="text-xs text-slate-500">
            Último acceso registrado: {formatDateTime(profile.last_login_at)}
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
