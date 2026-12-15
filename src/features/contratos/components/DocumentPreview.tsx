import { Alert } from '@/components/ui';
import logoMarielDorado from '@/assets/logo-mariel-dorado.jpg';

/**
 * Prévia premium do documento preenchido (Etapa 21).
 * Folha branca com cabeçalho azul-marinho e logo dourado, como o PDF.
 * Variáveis faltantes ficam listadas em âmbar e visíveis no texto.
 */
export function DocumentPreview({
  text,
  missing,
  templateName,
  language,
}: {
  text: string;
  missing: string[];
  templateName: string;
  language: string;
}) {
  return (
    <div className="space-y-3">
      {missing.length > 0 && (
        <Alert variant="warning" title="Faltam dados no documento">
          As seguintes variáveis não têm valor e ficarão visíveis como marcadores no PDF:{' '}
          {missing.map((key) => `{{${key}}}`).join(', ')}. Preencha-as antes de enviar o
          documento às partes.
        </Alert>
      )}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-md">
        <div className="flex items-center justify-between gap-4 bg-[#141f38] px-5 py-3">
          <img
            src={logoMarielDorado}
            alt="Mariel López – Corretora de Imóveis"
            className="h-14 w-auto rounded-lg object-cover ring-1 ring-amber-400/70"
          />
          <div className="text-right">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-400">Contrato</p>
            <p className="mt-1 text-xs text-slate-300">
              Modelo: {templateName} · {language === 'pt' ? 'português' : 'espanhol'}
            </p>
          </div>
        </div>
        <div className="h-1 bg-gradient-to-r from-amber-500 to-yellow-400" />
        <pre className="max-h-[36rem] overflow-auto whitespace-pre-wrap px-6 py-5 font-serif text-sm leading-relaxed text-slate-800">
          {text}
        </pre>
      </div>
    </div>
  );
}
