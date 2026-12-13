import { Alert } from '@/components/ui';

/**
 * Prévia do documento preenchido (Etapa 6).
 *
 * Mostra o texto como ficará no PDF. Se faltarem variáveis, elas são
 * marcadas em âmbar: o documento pode ser gerado mesmo assim, mas o marcador
 * {{chave}} fica visível e nunca se inventa um valor para ocultá-lo.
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
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-xs font-medium text-slate-500">
          Modelo: {templateName} · Idioma do documento:{' '}
          {language === 'pt' ? 'português' : 'espanhol'}
        </p>
        <pre className="mt-2 overflow-x-auto font-mono text-sm whitespace-pre-wrap text-slate-800">
          {text}
        </pre>
      </div>
    </div>
  );
}
