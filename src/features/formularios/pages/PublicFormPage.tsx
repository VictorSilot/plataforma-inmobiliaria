import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Card, CardBody, Field, Input, Select, Textarea } from '@/components/ui';
import type { FormFieldDefinition, PublicForm } from '../types';
import { FORM_TYPE_LABELS } from '../types';
import { usePublicForm, useSubmitPublicForm } from '../hooks';
import {
  buildPayloadSchema,
  emptyPayloadDefaults,
  requiredFileFieldsMissing,
} from '../services/schemas';
import type { PublicFormFileInput } from '../services/publicForms';

/**
 * Página pública de um formulário (Etapa 16).
 *
 * Página PÚBLICA: renderiza sem sessão (cliente anônimo) em
 * /formularios/:token. O token é o secure_token do formulário,
 * nunca seu id. Um formulário indisponível (inexistente, inativo,
 * expirado ou em outro estado) mostra sempre a mesma mensagem, sem
 * revelar o motivo.
 *
 * Fluxo em 3 passos: preencher → revisar → enviado. Os campos
 * obrigatórios bloqueiam o avanço (Zod, a partir da definição do
 * formulário); os arquivos obrigatórios também. A entrada de
 * arquivo admite câmera no celular (capture="environment").
 * Ao enviar, o envio fica com status `received` e seu id é mostrado
 * como comprovante.
 */

/** Entrada de um campo conforme seu tipo (texto, e-mail, telefone, data, número, lista, arquivo). */
function FormFieldInput({
  field,
  register,
  error,
  file,
  onFileChange,
}: {
  field: FormFieldDefinition;
  register: ReturnType<typeof useForm<Record<string, string>>>['register'];
  error?: string;
  file?: File;
  onFileChange: (file: File | undefined) => void;
}) {
  if (field.type === 'file') {
    return (
      <Field
        label={`${field.label}${field.required ? ' *' : ''}`}
        error={error}
        hint={
          file
            ? `Arquivo escolhido: ${file.name}`
            : 'Você pode escolher um arquivo ou tirar uma foto com a câmera.'
        }
      >
        <Input
          type="file"
          accept="image/*,application/pdf"
          capture="environment"
          onChange={(e) => onFileChange(e.target.files?.[0])}
        />
      </Field>
    );
  }
  if (field.type === 'select') {
    return (
      <Field label={`${field.label}${field.required ? ' *' : ''}`} error={error}>
        <Select {...register(field.key)}>
          <option value="">Escolha uma opção</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
      </Field>
    );
  }
  const inputType =
    field.type === 'email' ? 'email' : field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text';
  if (field.type === 'text' && field.key.includes('message')) {
    return (
      <Field label={`${field.label}${field.required ? ' *' : ''}`} error={error}>
        <Textarea {...register(field.key)} placeholder={field.placeholder} />
      </Field>
    );
  }
  return (
    <Field label={`${field.label}${field.required ? ' *' : ''}`} error={error}>
      <Input type={inputType} {...register(field.key)} placeholder={field.placeholder} />
    </Field>
  );
}

function PublicFormFill({ form, token }: { form: PublicForm; token: string }) {
  const schema = useMemo(() => buildPayloadSchema(form.fields_schema), [form]);
  const rhf = useForm<Record<string, string>>({
    resolver: zodResolver(schema),
    defaultValues: emptyPayloadDefaults(form.fields_schema),
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = rhf;

  const [files, setFiles] = useState<Record<string, File>>({});
  const [step, setStep] = useState<'fill' | 'review'>('fill');
  const [reviewValues, setReviewValues] = useState<Record<string, string> | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [sentId, setSentId] = useState<string | null>(null);
  const submitMutation = useSubmitPublicForm();

  function onGoToReview(values: Record<string, string>) {
    const missing = requiredFileFieldsMissing(form.fields_schema, files);
    if (missing.length > 0) {
      setFileError(`Falta anexar: ${missing.map((f) => f.label).join(', ')}.`);
      return;
    }
    setFileError(null);
    setReviewValues(values);
    setStep('review');
  }

  async function onSubmit() {
    if (!reviewValues) return;
    const fileInputs: PublicFormFileInput[] = Object.entries(files).map(([fieldKey, file]) => ({
      fieldKey,
      fileName: file.name,
      mimeType: file.type,
    }));
    const result = await submitMutation.mutateAsync({ token, values: reviewValues, files: fileInputs });
    setSentId(result.submissionId);
  }

  if (sentId) {
    return (
      <Card>
        <CardBody className="space-y-3">
          <Alert variant="success" title="Formulário enviado">
            Recebemos seus dados. A equipe da imobiliária irá revisá-los e entrará em contato com você.
          </Alert>
          <p className="text-sm text-slate-600">
            Comprovante de envio: <span className="font-mono text-xs">{sentId}</span>
          </p>
          <p className="text-sm text-slate-600">
            Guarde este código caso precise consultar seu envio.
          </p>
        </CardBody>
      </Card>
    );
  }

  if (step === 'review' && reviewValues) {
    return (
      <Card>
        <CardBody className="space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Revise suas respostas</h2>
          <dl className="space-y-2 text-sm">
            {form.fields_schema
              .filter((f) => f.type !== 'file')
              .map((field) => (
                <div key={field.key} className="flex flex-col gap-0.5 border-b border-slate-100 pb-2">
                  <dt className="font-medium text-slate-700">{field.label}</dt>
                  <dd className="text-slate-900">{reviewValues[field.key]?.trim() || '—'}</dd>
                </div>
              ))}
            {form.fields_schema
              .filter((f) => f.type === 'file')
              .map((field) => (
                <div key={field.key} className="flex flex-col gap-0.5 border-b border-slate-100 pb-2">
                  <dt className="font-medium text-slate-700">{field.label}</dt>
                  <dd className="text-slate-900">{files[field.key]?.name ?? '—'}</dd>
                </div>
              ))}
          </dl>
          {submitMutation.isError && (
            <Alert variant="error">
              {submitMutation.error instanceof Error
                ? submitMutation.error.message
                : 'Não foi possível enviar o formulário.'}
            </Alert>
          )}
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setStep('fill')}>
              Voltar e corrigir
            </Button>
            <Button onClick={() => void onSubmit()} loading={submitMutation.isPending}>
              Enviar formulário
            </Button>
          </div>
        </CardBody>
      </Card>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(onGoToReview)}
      className="space-y-4"
      noValidate
    >
      {form.fields_schema.map((field) => (
        <FormFieldInput
          key={field.key}
          field={field}
          register={register}
          error={errors[field.key]?.message as string | undefined}
          file={files[field.key]}
          onFileChange={(file) =>
            setFiles((prev) => {
              const next = { ...prev };
              if (file) next[field.key] = file;
              else delete next[field.key];
              return next;
            })
          }
        />
      ))}
      {fileError && <Alert variant="error">{fileError}</Alert>}
      <p className="text-xs text-slate-500">
        Os campos marcados com * são obrigatórios. Seus dados são usados somente para atender à sua
        solicitação.
      </p>
      <Button type="submit" size="lg" className="w-full">
        Revisar respostas
      </Button>
    </form>
  );
}

export function PublicFormPage() {
  const { token } = useParams<{ token: string }>();
  const formQuery = usePublicForm(token);
  const form = formQuery.data ?? null;

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto w-full max-w-xl space-y-4">
        {formQuery.isLoading ? (
          <p className="text-center text-sm text-slate-500">Carregando formulário…</p>
        ) : !form || !token ? (
          <Card>
            <CardBody className="space-y-3 text-center">
              <h1 className="text-xl font-bold text-slate-900">Formulário indisponível</h1>
              <p className="text-sm text-slate-600">
                Este formulário não está mais disponível ou o link não é válido. Peça um link
                novo à imobiliária.
              </p>
            </CardBody>
          </Card>
        ) : (
          <>
            <Card>
              <CardBody className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  {FORM_TYPE_LABELS[form.type]}
                </p>
                <h1 className="text-xl font-bold text-slate-900">{form.title}</h1>
                {form.description && <p className="text-sm text-slate-600">{form.description}</p>}
              </CardBody>
            </Card>
            <PublicFormFill form={form} token={token} />
            <p className="text-center text-xs text-slate-400">
              Formulário público. Responda somente o que é pedido; não compartilhe senhas.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
