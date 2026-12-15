import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Button, Card, CardBody, Field, Input, Select, Textarea } from '@/components/ui';
import logoMariel from '@/assets/logo-mariel-dorado.jpg';
import {
  ATTACHMENT_MAX_FILES,
  attachmentError,
  clearDraft,
  loadDraft,
  saveDraft,
} from '../services/publicSubmit';

/**
 * Peças compartilhadas das páginas públicas por slug (§31/§33) e do
 * enlace único por cliente: identidade Mariel López com o logo,
 * progresso por passos, honeypot invisível, rascunho local e campo
 * de anexos opcionais. Páginas leves (§36): sem pdf-lib nem qrcode.
 */

export type PublicFieldType =
  | 'text'
  | 'email'
  | 'tel'
  | 'date'
  | 'number'
  | 'money'
  | 'select'
  | 'textarea'
  | 'checkbox';

export interface PublicFieldDef {
  key: string;
  label: string;
  type: PublicFieldType;
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
  hint?: string;
  /** Ocupa a largura toda no grid de 2 colunas. */
  wide?: boolean;
}

export type PublicFormValues = Record<string, string | boolean>;

export function PublicFormShell({
  title,
  description,
  stepLabel,
  progress,
  children,
}: {
  title: string;
  description?: string | null;
  stepLabel?: string;
  /** 0–1 */
  progress?: number;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <header className="flex items-center gap-3">
          <img
            src={logoMariel}
            alt="Mariel López Imóveis"
            className="h-16 w-auto rounded-xl object-cover shadow-md ring-1 ring-amber-400/70"
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              Mariel López Imóveis
            </p>
            <h1 className="text-xl font-bold text-slate-900">{title}</h1>
            {description && <p className="text-sm text-slate-600">{description}</p>}
          </div>
        </header>
        {stepLabel && (
          <div className="space-y-1" aria-label={stepLabel}>
            <p className="text-xs font-medium text-slate-500">{stepLabel}</p>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{ width: `${Math.round((progress ?? 0) * 100)}%` }}
              />
            </div>
          </div>
        )}
        {children}
        <p className="text-center text-xs text-slate-400">
          Formulário seguro da Mariel López Imóveis. Nunca pedimos senha nem dados bancários
          por aqui.
        </p>
      </div>
    </div>
  );
}

export function PublicFormUnavailable({
  title = 'Formulário indisponível',
  message = 'Este formulário não está mais disponível. Peça um link novo à imobiliária.',
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <PublicFormShell title={title}>
      <Card>
        <CardBody className="space-y-3 text-center">
          <p className="text-sm text-slate-600">{message}</p>
          {onRetry && (
            <Button variant="secondary" onClick={onRetry}>
              Tentar novamente
            </Button>
          )}
        </CardBody>
      </Card>
    </PublicFormShell>
  );
}

export function PublicFormSuccess({ message }: { message: string }) {
  return (
    <Card>
      <CardBody className="space-y-3 text-center">
        <Alert variant="success" title="Recebido com sucesso!">
          {message}
        </Alert>
        <p className="text-sm text-slate-600">
          A equipe da Mariel López Imóveis entrará em contato pelo WhatsApp ou e-mail
          informado.
        </p>
      </CardBody>
    </Card>
  );
}

/** Honeypot invisível: humanos não o veem nem o preenchem; bots, sim. */
export function HoneypotField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div aria-hidden="true" className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden">
      <label>
        Não preencha este campo
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

export function PublicFieldInput({
  def,
  value,
  error,
  onChange,
}: {
  def: PublicFieldDef;
  value: string | boolean | undefined;
  error?: string;
  onChange: (key: string, value: string | boolean) => void;
}) {
  if (def.type === 'checkbox') {
    return (
      <div className={def.wide ? 'sm:col-span-2' : undefined}>
        <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700"
            checked={value === true}
            onChange={(e) => onChange(def.key, e.target.checked)}
          />
          <span>
            {def.label}
            {def.required ? ' *' : ''}
            {def.hint && <span className="mt-0.5 block text-xs text-slate-500">{def.hint}</span>}
          </span>
        </label>
        {error && (
          <span role="alert" className="mt-1 block text-xs font-medium text-red-700">
            {error}
          </span>
        )}
      </div>
    );
  }

  const label = `${def.label}${def.required ? ' *' : ''}`;
  const textValue = typeof value === 'string' ? value : '';
  return (
    <div className={def.wide || def.type === 'textarea' ? 'sm:col-span-2' : undefined}>
      <Field label={label} error={error} hint={def.hint}>
        {def.type === 'select' ? (
          <Select value={textValue} onChange={(e) => onChange(def.key, e.target.value)}>
            <option value="">Escolha uma opção</option>
            {(def.options ?? []).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        ) : def.type === 'textarea' ? (
          <Textarea
            value={textValue}
            placeholder={def.placeholder}
            onChange={(e) => onChange(def.key, e.target.value)}
          />
        ) : (
          <Input
            type={def.type === 'money' || def.type === 'number' ? 'text' : def.type}
            inputMode={
              def.type === 'money' || def.type === 'number'
                ? 'decimal'
                : def.type === 'tel'
                  ? 'tel'
                  : undefined
            }
            autoComplete={
              def.key.endsWith('_email')
                ? 'email'
                : def.key.includes('whatsapp')
                  ? 'tel'
                  : def.key.endsWith('_nome')
                    ? 'name'
                    : undefined
            }
            value={textValue}
            placeholder={def.placeholder}
            onChange={(e) => onChange(def.key, e.target.value)}
          />
        )}
      </Field>
    </div>
  );
}

export function PublicStepFields({
  defs,
  values,
  errors,
  onChange,
}: {
  defs: PublicFieldDef[];
  values: PublicFormValues;
  errors: Record<string, string>;
  onChange: (key: string, value: string | boolean) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {defs.map((def) => (
        <PublicFieldInput
          key={def.key}
          def={def}
          value={values[def.key]}
          error={errors[def.key]}
          onChange={onChange}
        />
      ))}
    </div>
  );
}

export function PublicStepNav({
  onBack,
  onNext,
  nextLabel,
  loading = false,
}: {
  onBack?: () => void;
  onNext: () => void;
  nextLabel: string;
  loading?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-3 pt-2">
      {onBack && (
        <Button variant="secondary" size="lg" onClick={onBack} disabled={loading}>
          Voltar
        </Button>
      )}
      <Button size="lg" className="flex-1" onClick={onNext} loading={loading}>
        {nextLabel}
      </Button>
    </div>
  );
}

/**
 * Anexos opcionais: valida tipo/tamanho no cliente e registra só os
 * metadados no payload (o upload público seguro ainda não está
 * confirmado; nenhum bucket é exposto — ver services/publicSubmit).
 */
export function AttachmentField({
  label,
  files,
  onChange,
}: {
  label: string;
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const [error, setError] = useState<string | null>(null);

  function handleFiles(selected: FileList | null) {
    if (!selected) return;
    const next = [...files];
    for (const file of [...selected]) {
      const problem = attachmentError(file);
      if (problem) {
        setError(problem);
        return;
      }
      if (next.length >= ATTACHMENT_MAX_FILES) {
        setError(`Máximo de ${ATTACHMENT_MAX_FILES} arquivos.`);
        return;
      }
      next.push(file);
    }
    setError(null);
    onChange(next);
  }

  return (
    <div className="space-y-2">
      <Field
        label={label}
        error={error ?? undefined}
        hint="Opcional. Imagem (JPG, PNG, WebP) ou PDF, até 10 MB cada. Por enquanto registramos só o nome do arquivo; a equipe solicitará o envio depois, por canal seguro."
      >
        <Input
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          multiple
          onChange={(e) => handleFiles(e.target.files)}
        />
      </Field>
      {files.length > 0 && (
        <ul className="space-y-1 text-sm text-slate-600">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2">
              <span className="truncate">{file.name}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onChange(files.filter((_, i) => i !== index))}
              >
                Remover
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Estado do formulário público com rascunho local: retoma onde a
 * pessoa parou, guarda o progresso a cada mudança (sem CPF/RG) e só
 * apaga o rascunho após o envio com sucesso (§36/§37). Se o envio
 * falhar, o rascunho fica e dá para tentar de novo.
 */
export function usePublicFormDraft<TValues extends PublicFormValues>({
  draftScope,
  emptyValues,
  sensitiveKeys,
  prefill,
}: {
  draftScope: string;
  emptyValues: () => TValues;
  sensitiveKeys: string[];
  /** Valores pré-preenchidos (ex.: nome vindo do enlace único). */
  prefill?: Partial<TValues>;
}) {
  const [initial] = useState(() => {
    const draft = loadDraft<TValues>(draftScope);
    const values = { ...emptyValues(), ...(draft?.values ?? {}) } as TValues;
    if (prefill) {
      for (const [key, value] of Object.entries(prefill)) {
        if (value && !values[key]) values[key as keyof TValues] = value as TValues[keyof TValues];
      }
    }
    return { values, step: draft?.step ?? 0, resumed: Boolean(draft) };
  });
  const [values, setValues] = useState<TValues>(initial.values);
  const [step, setStep] = useState(initial.step);
  const sentRef = useRef(false);

  useEffect(() => {
    if (sentRef.current) return;
    saveDraft(draftScope, values, step, sensitiveKeys);
    // sensitiveKeys é constante por formulário.
  }, [draftScope, values, step]);

  function setValue(key: string, value: string | boolean) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function markSent() {
    sentRef.current = true;
    clearDraft(draftScope);
  }

  return { values, setValues, setValue, step, setStep, resumed: initial.resumed, markSent };
}
