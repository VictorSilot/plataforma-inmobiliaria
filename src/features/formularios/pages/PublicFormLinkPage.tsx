import { useParams } from 'react-router-dom';
import { PublicFormShell, PublicFormUnavailable } from '../components/publicFormUi';
import { usePublicFormLink } from '../hooks';
import { PUBLIC_FORM_SLUGS } from '../services/publicSubmit';
import { CaptacaoForm } from './CaptacaoPublicPage';
import { PreAnaliseForm } from './PreAnalisePublicPage';

/**
 * Enlace único por cliente: /formularios/link/:token (sem login).
 *
 * O token é opaco e diferente para cada cliente/envio; a consulta
 * rpc('get_public_form_link') devolve só o formulário (slug, nome,
 * descrição), o estado e, quando houver, o nome para pré-preencher.
 * Enlace concluído, expirado ou revogado mostra uma tela clara em
 * pt-BR, sem nenhum dado do cliente. Ao enviar, o p_token vincula a
 * resposta àquele cliente e àquele enlace (rastreabilidade).
 */
export function PublicFormLinkPage() {
  const { token } = useParams<{ token: string }>();
  const linkQuery = usePublicFormLink(token);
  const info = linkQuery.data ?? null;

  if (linkQuery.isLoading) {
    return (
      <PublicFormShell title="Formulário">
        <p className="text-center text-sm text-slate-500">Carregando formulário…</p>
      </PublicFormShell>
    );
  }
  if (linkQuery.isError) {
    return (
      <PublicFormUnavailable
        message="Não foi possível carregar o formulário agora. Verifique sua conexão e tente novamente."
        onRetry={() => void linkQuery.refetch()}
      />
    );
  }
  if (!info || !token) {
    return (
      <PublicFormUnavailable
        title="Link inválido"
        message="Este link não é válido. Confira o endereço recebido ou peça um link novo à Mariel López Imóveis."
      />
    );
  }
  if (!info.is_active) {
    return (
      <PublicFormUnavailable
        message="Este formulário está desativado no momento. Fale com a Mariel López Imóveis pelo WhatsApp."
      />
    );
  }
  if (info.status === 'completed') {
    return (
      <PublicFormUnavailable
        title="Formulário já enviado"
        message="Este link já foi utilizado e o formulário já foi recebido. Se precisar corrigir alguma informação, fale com a Mariel López Imóveis pelo WhatsApp."
      />
    );
  }
  if (info.status === 'expired') {
    return (
      <PublicFormUnavailable
        title="Link expirado"
        message="O prazo deste link terminou. Peça um link novo à Mariel López Imóveis para preencher o formulário."
      />
    );
  }
  if (info.status === 'revoked') {
    return (
      <PublicFormUnavailable
        title="Link cancelado"
        message="Este link foi cancelado pela imobiliária. Peça um link novo à Mariel López Imóveis para preencher o formulário."
      />
    );
  }

  if (info.slug === PUBLIC_FORM_SLUGS.captacao) {
    return (
      <CaptacaoForm
        title={info.name}
        description={info.description}
        linkToken={token}
        prefillName={info.recipient_name}
      />
    );
  }
  if (info.slug === PUBLIC_FORM_SLUGS.preAnalise) {
    return (
      <PreAnaliseForm
        title={info.name}
        description={info.description}
        linkToken={token}
        prefillName={info.recipient_name}
      />
    );
  }
  return <PublicFormUnavailable />;
}
