import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { requireSupabase } from '@/lib/supabase';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui';
import { errorMessage, formatDateTime } from '@/lib/utils';
import { roleByName } from '@/lib/roles';

const profileSchema = z.object({
  full_name: z.string().min(2, 'Informe seu nome completo.'),
  phone: z.string().optional(),
  job_title: z.string().optional(),
  lgpd_consent: z.boolean(),
});

type ProfileForm = z.infer<typeof profileSchema>;

const LGPD_CONSENT_TEXT =
  'Aceito que a empresa trate meus dados pessoais (nome, e-mail e telefone) apenas para uso interno da plataforma, conforme a LGPD (Lei 13.709/2018).';

/**
 * Perfil do usuário: dados pessoais mínimos (LGPD), cargo, perfis e
 * empresa. O consentimento LGPD é salvo com data em
 * profiles.preferences (jsonb) e pode ser revogado desmarcando a caixa.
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

  if (isLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!profile) return <Alert variant="warning">Você ainda não tem um perfil.</Alert>;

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
      setMessage({ type: 'success', text: 'Perfil atualizado.' });
    } catch (error) {
      setMessage({ type: 'error', text: errorMessage(error) });
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Meu perfil</h1>

      {message && (
        <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
      )}

      <Card>
        <CardHeader
          title="Dados pessoais"
          subtitle="Somente os dados necessários para trabalhar na plataforma são salvos."
        />
        <CardBody>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <Field label="Nome completo *" error={errors.full_name?.message}>
              <Input {...register('full_name')} />
            </Field>
            <Field label="E-mail">
              <Input readOnly value={profile.email} aria-label="E-mail (não editável)" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Telefone" error={errors.phone?.message}>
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
                Consentimento registrado em {formatDateTime(consentAt)}.
              </p>
            )}
            <Button type="submit" loading={isSubmitting}>
              Salvar alterações
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Minha empresa e meus perfis" />
        <CardBody className="space-y-2 text-sm">
          <p>
            <span className="font-medium text-slate-700">Empresa: </span>
            {company?.trade_name ?? company?.legal_name ?? '—'}
          </p>
          <p>
            <span className="font-medium text-slate-700">E-mail de acesso: </span>
            {user?.email}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-700">Perfis:</span>
            {roleNames.length === 0 ? (
              <span className="text-slate-500">Nenhum perfil atribuído ainda.</span>
            ) : (
              roleNames.map((name) => (
                <Badge key={name} variant="info">
                  {roleByName(name)?.label ?? name}
                </Badge>
              ))
            )}
          </div>
          <p className="text-xs text-slate-500">
            Último acesso registrado: {formatDateTime(profile.last_login_at)}
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
