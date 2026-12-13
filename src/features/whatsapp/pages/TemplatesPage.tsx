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

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem empresa. Crie uma empresa para gerenciar modelos.</Alert>;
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
        <h1 className="text-2xl font-bold text-slate-900">Modelos de mensagens</h1>
        <p className="mt-1 text-sm text-slate-500">
          Modelos com variáveis <code>{'{{nombre}}'}</code>, <code>{'{{inmueble}}'}</code>,{' '}
          <code>{'{{valor}}'}</code>… que são preenchidas com dados reais ao enviar. Somente os modelos aprovados pela
          Meta são usados para mensagens iniciadas pela empresa; enquanto não houver conta do WhatsApp Business, os
          modelos só são usados em modo simulação.
        </p>
      </div>

      <Card>
        <CardBody>
          <h2 className="mb-3 text-base font-semibold text-slate-900">Novo modelo</h2>
          <form onSubmit={submit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome (único por canal)">
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Ex.: lembrete_vencimento"
                />
              </Field>
              <Field label="Canal">
                <Select value={channel} onChange={(event) => setChannel(event.target.value as MessageChannel)}>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">E-mail</option>
                  <option value="sms">SMS</option>
                </Select>
              </Field>
            </div>
            <Field
              label="Corpo da mensagem"
              hint="Use variáveis entre chaves duplas, por exemplo {{nombre}} e {{vencimiento}}. As variáveis sem valor bloqueiam o envio: nunca se inventa um valor."
            >
              <Textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Olá {{nombre}}, lembramos que seu aluguel de {{valor}} vence em {{vencimiento}}."
              />
            </Field>
            {variables.length > 0 && (
              <p className="text-sm text-slate-600">
                Variáveis detectadas: {variables.map((v) => `{{${v}}}`).join(', ')}
              </p>
            )}
            {create.isError && <Alert variant="error">{create.error.message}</Alert>}
            <Button type="submit" loading={create.isPending} disabled={!name.trim() || !body.trim()}>
              Criar modelo
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h2 className="mb-3 text-base font-semibold text-slate-900">Modelos da empresa</h2>
          {isLoading && <p className="text-sm text-slate-500">Carregando modelos…</p>}
          {isError && <Alert variant="error">Não foi possível carregar os modelos: {error.message}</Alert>}
          {!isLoading && !isError && (!templates || templates.length === 0) && (
            <p className="text-sm text-slate-500">Ainda não há modelos. Crie o primeiro com o formulário.</p>
          )}
          {templates && templates.length > 0 && (
            <Table headers={['Nome', 'Canal', 'Estado', 'Corpo', 'Ações']}>
              {templates.map((template) => (
                <TableRow key={template.id}>
                  <TableCell>{template.name}</TableCell>
                  <TableCell>{MESSAGE_CHANNEL_LABELS[template.channel]}</TableCell>
                  <TableCell>
                    <Badge variant={template.is_active ? 'success' : 'default'}>
                      {template.is_active ? 'Ativo' : 'Inativo'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className="block max-w-md whitespace-pre-line text-sm text-slate-900">
                      {template.body}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      Variáveis: {extractVariables(template.body).join(', ') || 'nenhuma'}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setPreviewFor(template)}>
                        Prévia
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={setActive.isPending}
                        onClick={() =>
                          setActive.mutate({ templateId: template.id, isActive: !template.is_active })
                        }
                      >
                        {template.is_active ? 'Desativar' : 'Ativar'}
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
              Prévia de «{previewFor.name}» (valores de exemplo, não reais)
            </h2>
            <p className="whitespace-pre-line text-sm text-slate-900">{preview.text}</p>
            {preview.missing.length > 0 && (
              <Alert variant="warning">
                Variáveis sem valor de exemplo: {preview.missing.map((v) => `{{${v}}}`).join(', ')}.
              </Alert>
            )}
            <Button variant="secondary" size="sm" onClick={() => setPreviewFor(null)}>
              Fechar prévia
            </Button>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
