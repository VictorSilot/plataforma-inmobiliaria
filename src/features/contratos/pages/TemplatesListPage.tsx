import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, Field, Input, Modal, Select, Table, TableCell, TableRow } from '@/components/ui';
import { useArchiveTemplate, useTemplates } from '../hooks';
import type { TemplateCategory, TemplateStatus } from '../types';
import { TEMPLATE_CATEGORY_LABELS, TEMPLATE_LANGUAGE_LABELS, TEMPLATE_STATUS_LABELS } from '../types';
import type { TemplateFilters } from '../services/templates';

const STATUS_BADGE_VARIANT: Record<TemplateStatus, 'success' | 'default'> = {
  active: 'success',
  archived: 'default',
};

export function TemplatesListPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState<TemplateFilters>({});
  const [toArchive, setToArchive] = useState<string | null>(null);

  const { data: templates, isLoading, isError, error } = useTemplates(companyId, filters);
  const archiveMutation = useArchiveTemplate(companyId ?? '');

  if (companyLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">No tienes empresa todavía. Crea una empresa para gestionar tus plantillas de contrato.</Alert>;
  }

  const applySearch = (event: React.FormEvent) => {
    event.preventDefault();
    setFilters((prev) => ({ ...prev, search: searchInput }));
  };

  const setFilter = <K extends keyof TemplateFilters>(key: K, value: TemplateFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const archiveTarget = templates?.find((template) => template.id === toArchive);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Plantillas de contrato</h1>
          <p className="mt-1 text-sm text-slate-500">
            Modelos con marcadores {'{{campo}}'} que la plataforma rellena con datos reales. El
            texto legal lo aporta Victor o su asesor jurídico.
          </p>
        </div>
        <Link to="/plantillas/nueva">
          <Button>Nueva plantilla</Button>
        </Link>
      </div>

      <Alert variant="warning" title="Sin validez legal hasta que la revise un asesor">
        Las plantillas solo estructuran el documento y rellenan datos. La plataforma nunca redacta
        ni inventa cláusulas legales: antes de usar una plantilla con clientes, Victor o su asesor
        jurídico deben revisar y aprobar su texto.
      </Alert>

      <Card>
        <CardBody className="space-y-4">
          <form onSubmit={applySearch} className="flex flex-wrap gap-2">
            <div className="min-w-52 flex-1">
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Buscar por nombre o contenido…"
                aria-label="Buscar plantillas"
              />
            </div>
            <Button type="submit" variant="secondary">
              Buscar
            </Button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Estado">
              <Select
                value={filters.status ?? ''}
                onChange={(event) => setFilter('status', (event.target.value || '') as TemplateStatus | '')}
              >
                <option value="">Todas</option>
                {(Object.keys(TEMPLATE_STATUS_LABELS) as TemplateStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {TEMPLATE_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Categoría">
              <Select
                value={filters.category ?? ''}
                onChange={(event) => setFilter('category', (event.target.value || '') as TemplateCategory | '')}
              >
                <option value="">Todas</option>
                {(Object.keys(TEMPLATE_CATEGORY_LABELS) as TemplateCategory[]).map((category) => (
                  <option key={category} value={category}>
                    {TEMPLATE_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {isError && <Alert variant="error">{error instanceof Error ? error.message : 'No se pudieron cargar las plantillas.'}</Alert>}
          {isLoading ? (
            <p className="text-sm text-slate-500">Cargando plantillas…</p>
          ) : (
            <Table
              headers={['Nombre', 'Categoría', 'Idioma', 'Versión', 'Estado', 'Acciones']}
              emptyMessage={templates?.length ? undefined : 'Todavía no hay plantillas. Crea la primera con el botón de arriba.'}
            >
              {(templates ?? []).map((template) => (
                <TableRow key={template.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">{template.name}</span>
                  </TableCell>
                  <TableCell>{TEMPLATE_CATEGORY_LABELS[template.category]}</TableCell>
                  <TableCell>{TEMPLATE_LANGUAGE_LABELS[template.language]}</TableCell>
                  <TableCell>v{template.version}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGE_VARIANT[template.status]}>
                      {TEMPLATE_STATUS_LABELS[template.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Link to={`/plantillas/${template.id}/editar`}>
                        <Button variant="secondary" size="sm">
                          Editar
                        </Button>
                      </Link>
                      {template.status === 'active' && (
                        <Button variant="ghost" size="sm" onClick={() => setToArchive(template.id)}>
                          Archivar
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>

      <Modal
        open={toArchive !== null}
        title="Archivar plantilla"
        onClose={() => setToArchive(null)}
      >
        <p className="text-sm text-slate-700">
          ¿Archivar «{archiveTarget?.name}»? La plantilla dejará de ofrecerse para contratos
          nuevos. Los contratos ya generados con ella no cambian.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setToArchive(null)}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            loading={archiveMutation.isPending}
            onClick={() => {
              if (!toArchive) return;
              archiveMutation.mutate(toArchive, { onSuccess: () => setToArchive(null) });
            }}
          >
            Archivar plantilla
          </Button>
        </div>
      </Modal>
    </div>
  );
}
