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
 * Página pública de un formulario (Etapa 16).
 *
 * Página PÚBLICA: renderiza sin sesión (cliente anónimo) en
 * /formularios/:token. El token es el secure_token del formulario,
 * nunca su id. Un formulario no disponible (inexistente, inactivo,
 * caducado o en otro estado) muestra siempre el mismo mensaje, sin
 * revelar el motivo.
 *
 * Flujo en 3 pasos: rellenar → revisar → enviado. Los campos
 * obligatorios bloquean el avance (Zod, a partir de la definición del
 * formulario); los archivos obligatorios también. La entrada de
 * archivo admite cámara en el móvil (capture="environment").
 * Al enviar, el envío queda con status `received` y se muestra su id
 * como comprobante.
 */

/** Entrada de un campo según su tipo (texto, correo, teléfono, fecha, número, lista, archivo). */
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
            ? `Archivo elegido: ${file.name}`
            : 'Puedes elegir un archivo o tomar una foto con la cámara.'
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
          <option value="">Elige una opción</option>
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
      setFileError(`Falta adjuntar: ${missing.map((f) => f.label).join(', ')}.`);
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
          <Alert variant="success" title="Formulario enviado">
            Recibimos tus datos. El equipo de la inmobiliaria los revisará y te contactará.
          </Alert>
          <p className="text-sm text-slate-600">
            Comprobante de envío: <span className="font-mono text-xs">{sentId}</span>
          </p>
          <p className="text-sm text-slate-600">
            Guarda este código por si necesitas consultar por tu envío.
          </p>
        </CardBody>
      </Card>
    );
  }

  if (step === 'review' && reviewValues) {
    return (
      <Card>
        <CardBody className="space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Revisa tus respuestas</h2>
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
                : 'No se pudo enviar el formulario.'}
            </Alert>
          )}
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setStep('fill')}>
              Volver y corregir
            </Button>
            <Button onClick={() => void onSubmit()} loading={submitMutation.isPending}>
              Enviar formulario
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
        Los campos marcados con * son obligatorios. Tus datos solo se usan para atender tu
        solicitud.
      </p>
      <Button type="submit" size="lg" className="w-full">
        Revisar respuestas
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
          <p className="text-center text-sm text-slate-500">Cargando formulario…</p>
        ) : !form || !token ? (
          <Card>
            <CardBody className="space-y-3 text-center">
              <h1 className="text-xl font-bold text-slate-900">Formulario no disponible</h1>
              <p className="text-sm text-slate-600">
                Este formulario ya no está disponible o el enlace no es válido. Pide un enlace
                nuevo a la inmobiliaria.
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
              Formulario público. Responde solo lo que se pide; no compartas contraseñas.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
