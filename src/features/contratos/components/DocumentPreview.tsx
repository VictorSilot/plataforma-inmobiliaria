import { Alert } from '@/components/ui';

/**
 * Vista previa del documento rellenado (Etapa 6).
 *
 * Muestra el texto tal como quedará en el PDF. Si faltan variables, las
 * marca en ámbar: el documento se puede generar igual, pero el marcador
 * {{clave}} queda visible y nunca se inventa un valor para taparlo.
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
        <Alert variant="warning" title="Faltan datos en el documento">
          Las siguientes variables no tienen valor y quedarán visibles como marcadores en el PDF:{' '}
          {missing.map((key) => `{{${key}}}`).join(', ')}. Complétalas antes de enviar el
          documento a las partes.
        </Alert>
      )}
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-xs font-medium text-slate-500">
          Plantilla: {templateName} · Idioma del documento:{' '}
          {language === 'pt' ? 'portugués' : 'español'}
        </p>
        <pre className="mt-2 overflow-x-auto font-mono text-sm whitespace-pre-wrap text-slate-800">
          {text}
        </pre>
      </div>
    </div>
  );
}
