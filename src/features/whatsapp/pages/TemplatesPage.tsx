import { useState } from 'react';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, Field, Input, Select, Table, TableCell, TableRow, Textarea } from '@/components/ui';
import { useCreateTemplate, useSetTemplateActive, useTemplates } from '../hooks';
import {
  MESSAGE_CHANNEL_LABELS,
  type MessageChannel,
  type MessageTemplate,
} from '../types';
import { TEMPLATE_PREVIEW_VALUES, extractVariables, renderTemplate } from '../services/templates';

export function TemplatesPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const { data: templates, isLoading, isError, error } = useTemplates(companyId);
  const create = useCreateTemplate(companyId as string);
  const setActive = useSetTemplateActive(companyId as string);
  const [name, setName] = useState('');
  const [channel, setChannel] = useState<MessageChannel>('whatsapp');
  const [body, setBody] = useState('');
  const [previewFor, setPreviewFor] = useState<MessageTemplate | null>(null);

  if (companyLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">No tienes empresa todavía. Crea una empresa para gestionar plantillas.</Alert>;
  }

  const variables = extractVariables(body);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    create.mutate(
      { name, channel, body },
      {
        onSuccess: () => {
          setName('');
          setBody('');
        },
      },
    );
  };

  const preview = previewFor
    ? renderTemplate(previewFor.body, TEMPLATE_PREVIEW_VALUES)
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Plantillas de mensajes</h1>
        <p className="mt-1 text-sm text-slate-500">
          Plantillas con variables <code>{'{{nombre}}'}</code>, <code>{'{{inmueble}}'}</code>,{' '}
          <code>{'{{valor}}'}</code>… que se rellenan con datos reales al enviar. Solo las plantillas aprobadas por
          Meta se usan para mensajes iniciados por la empresa; mientras no haya cuenta de WhatsApp Business, las
          plantillas solo se usan en modo simulación.
        </p>
      </div>

      <Card>
        <CardBody>
          <h2 className="mb-3 text-base font-semibold text-slate-900">Nueva plantilla</h2>
          <form onSubmit={submit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre (único por canal)">
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Ej.: recordatorio_vencimiento"
                />
              </Field>
              <Field label="Canal">
                <Select value={channel} onChange={(event) => setChannel(event.target.value as MessageChannel)}>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">Correo</option>
                  <option value="sms">SMS</option>
                </Select>
              </Field>
            </div>
            <Field
              label="Cuerpo del mensaje"
              hint="Usa variables entre llaves dobles, por ejemplo {{nombre}} y {{vencimiento}}. Las variables sin valor bloquean el envío: nunca se inventa un valor."
            >
              <Textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Hola {{nombre}}, te recordamos que tu alquiler de {{valor}} vence el {{vencimiento}}."
              />
            </Field>
            {variables.length > 0 && (
              <p className="text-sm text-slate-600">
                Variables detectadas: {variables.map((v) => `{{${v}}}`).join(', ')}
              </p>
            )}
            {create.isError && <Alert variant="error">{create.error.message}</Alert>}
            <Button type="submit" loading={create.isPending} disabled={!name.trim() || !body.trim()}>
              Crear plantilla
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h2 className="mb-3 text-base font-semibold text-slate-900">Plantillas de la empresa</h2>
          {isLoading && <p className="text-sm text-slate-500">Cargando plantillas…</p>}
          {isError && <Alert variant="error">No se pudieron cargar las plantillas: {error.message}</Alert>}
          {!isLoading && !isError && (!templates || templates.length === 0) && (
            <p className="text-sm text-slate-500">Todavía no hay plantillas. Crea la primera con el formulario.</p>
          )}
          {templates && templates.length > 0 && (
            <Table headers={['Nombre', 'Canal', 'Estado', 'Cuerpo', 'Acciones']}>
              {templates.map((template) => (
                <TableRow key={template.id}>
                  <TableCell>{template.name}</TableCell>
                  <TableCell>{MESSAGE_CHANNEL_LABELS[template.channel]}</TableCell>
                  <TableCell>
                    <Badge variant={template.is_active ? 'success' : 'default'}>
                      {template.is_active ? 'Activa' : 'Inactiva'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className="block max-w-md whitespace-pre-line text-sm text-slate-900">
                      {template.body}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      Variables: {extractVariables(template.body).join(', ') || 'ninguna'}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setPreviewFor(template)}>
                        Vista previa
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={setActive.isPending}
                        onClick={() =>
                          setActive.mutate({ templateId: template.id, isActive: !template.is_active })
                        }
                      >
                        {template.is_active ? 'Desactivar' : 'Activar'}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>

      {previewFor && preview && (
        <Card>
          <CardBody className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              Vista previa de «{previewFor.name}» (valores de ejemplo, no reales)
            </h2>
            <p className="whitespace-pre-line text-sm text-slate-900">{preview.text}</p>
            {preview.missing.length > 0 && (
              <Alert variant="warning">
                Variables sin valor de ejemplo: {preview.missing.map((v) => `{{${v}}}`).join(', ')}.
              </Alert>
            )}
            <Button variant="secondary" size="sm" onClick={() => setPreviewFor(null)}>
              Cerrar vista previa
            </Button>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
