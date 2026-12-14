import { Link } from 'react-router-dom';
import { Alert, Badge, Button, Card, CardBody, CardHeader } from '@/components/ui';
import { formatBRL, formatDateTime } from '@/lib/utils';
import { useSubmissionsForContact } from '../hooks';
import { SUBMISSION_STATUS_BADGE, SUBMISSION_STATUS_LABELS, formTypeLabel } from '../types';
import { GenerateFormLinkButton, type PresetContact } from './FormLinksPanel';

/**
 * Seção de pré-análise para a ficha do cliente (§35), exportada para
 * o feature de clientes renderizar sem duplicar lógica:
 *
 *   <PreAnaliseClienteSection companyId={companyId} userId={user?.id}
 *     contact={{ id: contact.id, full_name: contact.full_name,
 *                email: contact.email, whatsapp: contact.whatsapp }} />
 *
 * Mostra os envios vinculados ao contato (pré-análise e demais
 * formulários), com a simulação preliminar quando houver, e o botão
 * para gerar um enlace único já vinculado a este cliente. Só lê dados
 * com sessão (RLS); nada aqui aprova crédito.
 */
export function PreAnaliseClienteSection({
  companyId,
  userId,
  contact,
}: {
  companyId: string | null;
  userId: string | null;
  contact: PresetContact;
}) {
  const submissionsQuery = useSubmissionsForContact(companyId, contact.id);
  const items = submissionsQuery.data ?? [];

  return (
    <Card>
      <CardHeader
        title="Pré-análise e formulários"
        subtitle="Envios de formulários vinculados a este cliente e geração de link único."
      />
      <CardBody className="space-y-4">
        <GenerateFormLinkButton companyId={companyId} userId={userId} contact={contact} />
        {submissionsQuery.isError ? (
          <Alert variant="error">Não foi possível carregar os envios deste cliente.</Alert>
        ) : submissionsQuery.isLoading ? (
          <p className="text-sm text-slate-500">Carregando envios…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-slate-500">
            Este cliente ainda não tem respostas de formulários vinculadas. Gere um link único
            acima e envie por WhatsApp ou e-mail: ao concluir, a resposta aparece aqui.
          </p>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => {
              const sim = item.submission.payload.simulacao_preliminar as
                | Record<string, unknown>
                | undefined;
              const parcela =
                sim && typeof sim.parcela_maxima_estimada === 'number'
                  ? sim.parcela_maxima_estimada
                  : null;
              const renda =
                sim && typeof sim.renda_familiar === 'number' ? sim.renda_familiar : null;
              return (
                <li
                  key={item.submission.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3"
                >
                  <div>
                    <p className="font-medium text-slate-900">{item.form_title}</p>
                    <p className="text-xs text-slate-500">
                      {formTypeLabel(item.form_type)} · recebido em{' '}
                      {formatDateTime(item.submission.created_at)}
                    </p>
                    {parcela !== null && (
                      <p className="text-xs text-slate-600">
                        Simulação preliminar: renda familiar {formatBRL(renda)} · parcela
                        máxima estimada {formatBRL(parcela)} (não é aprovação de crédito)
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={SUBMISSION_STATUS_BADGE[item.submission.status]}>
                      {SUBMISSION_STATUS_LABELS[item.submission.status]}
                    </Badge>
                    <Link to={`/formularios/envios/${item.submission.id}`}>
                      <Button variant="secondary" size="sm">
                        Revisar
                      </Button>
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
