import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AGENCY_EMAIL, AGENCY_PHONE_DIGITS, AGENCY_PHONE_DISPLAY } from '../content';
import { whatsappLink } from '@/features/portal/services/publicPortal';

/**
 * Páginas legais mínimas (Etapa 17).
 *
 * Nenhum texto jurídico é inventado: estas páginas apenas dizem que o
 * conteúdo está em preparação e como contatar a imobiliária.
 * O texto jurídico definitivo deve ser fornecido por Victor ou seu assessor.
 */
function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  const whatsapp = whatsappLink(
    AGENCY_PHONE_DIGITS,
    'Olá! Tenho uma dúvida sobre a Corretora Mariel López.',
  );
  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0b1f3a] font-serif text-lg font-bold text-[#c9a227]">
              M
            </span>
            <span className="font-serif text-lg font-bold">Mariel López</span>
          </Link>
          <Link to="/" className="text-sm font-medium text-[#8a6d1b] hover:underline">
            ← Voltar à página inicial
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-10">
        <h1 className="font-serif text-3xl font-bold">{title}</h1>
        {children}
        <p className="text-sm text-slate-600">
          Para dúvidas, fale conosco pelo{' '}
          {whatsapp ? (
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[#8a6d1b] hover:underline"
            >
              WhatsApp {AGENCY_PHONE_DISPLAY}
            </a>
          ) : (
            <>WhatsApp {AGENCY_PHONE_DISPLAY}</>
          )}{' '}
          ou pelo e-mail{' '}
          <a
            href={`mailto:${AGENCY_EMAIL}`}
            className="font-medium text-[#8a6d1b] hover:underline"
          >
            {AGENCY_EMAIL}
          </a>
          .
        </p>
      </main>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout title="Privacidade">
      <p className="text-slate-700">
        Estamos preparando a nossa Política de Privacidade. Os dados que você nos envia pelo site
        (por exemplo, ao pedir informações sobre um imóvel) são usados apenas para responder ao seu
        contato e nunca são compartilhados com terceiros sem a sua autorização.
      </p>
    </LegalLayout>
  );
}

export function TermsPage() {
  return (
    <LegalLayout title="Termos de Uso">
      <p className="text-slate-700">
        Estamos preparando os nossos Termos de Uso. As informações e os valores publicados neste
        site podem mudar sem aviso prévio; confirme sempre as condições diretamente com a nossa
        equipe antes de qualquer decisão.
      </p>
    </LegalLayout>
  );
}
