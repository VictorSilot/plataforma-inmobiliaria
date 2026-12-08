import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Button, Field, Input, Select } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import { useUploadDocument } from '../hooks';
import { canUploadDocuments } from '../services/documents';
import { DOCUMENT_TYPE_LABELS } from '../types';
import type { DocumentType } from '../types';

const documentSchema = z.object({
  document_type: z.enum(['rg', 'cpf', 'cnpj', 'proof_of_address', 'proof_of_income', 'other']),
});

type DocumentFormValues = z.infer<typeof documentSchema>;

/**
 * Subida de documento de contacto.
 *
 * Si Supabase no está configurado, la subida se desactiva con un aviso
 * claro (degradación graceful): el resto del CRM sigue funcionando.
 */
export function DocumentUploadForm({
  companyId,
  contactId,
}: {
  companyId: string;
  contactId: string;
}) {
  const uploadMutation = useUploadDocument(companyId, contactId);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DocumentFormValues>({
    resolver: zodResolver(documentSchema),
    defaultValues: { document_type: 'other' },
  });

  if (!canUploadDocuments()) {
    return (
      <Alert variant="info">
        La subida de documentos requiere Supabase configurado. Cuando el proyecto de Supabase esté
        conectado y exista el bucket «contact-documents», podrás adjuntar documentos aquí.
      </Alert>
    );
  }

  const onSubmit = async (values: DocumentFormValues) => {
    if (!file) {
      setFileError('Elige un archivo para subir.');
      return;
    }
    setFileError(null);
    try {
      await uploadMutation.mutateAsync({
        file,
        documentType: values.document_type as DocumentType,
      });
      setFile(null);
    } catch {
      // El error queda visible en el Alert inferior.
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      {uploadMutation.error && <Alert variant="error">{errorMessage(uploadMutation.error)}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tipo de documento" error={errors.document_type?.message}>
          <Select {...register('document_type')}>
            {(Object.keys(DOCUMENT_TYPE_LABELS) as DocumentType[]).map((type) => (
              <option key={type} value={type}>
                {DOCUMENT_TYPE_LABELS[type]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Archivo *" error={fileError ?? undefined}>
          <Input
            type="file"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setFileError(null);
            }}
          />
        </Field>
      </div>
      <Button type="submit" loading={isSubmitting} size="sm">
        Subir documento
      </Button>
    </form>
  );
}
