import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { RequireRole } from '@/components/guards/RequireRole';
import { Alert, Button, Card, CardBody, Input, Table, TableCell, TableRow } from '@/components/ui';
import { listContacts } from '@/features/clientes/services/contacts';
import { useAnonymizeContact, useExportContactData } from '../hooks';
import { EXPORT_SCOPE_NOTE } from '../services/lgpd';

/**
 * Herramientas LGPD (Etapa 15): exportar los datos personales de un
 * contacto (derecho de acceso / portabilidad) y anonimizarlo (derecho
 * de anonimización / eliminación).
 *
 * La anonimización pide confirmación en dos pasos y verifica el
 * resultado releyendo el contacto. Los registros vinculados
 * (contratos, visitas, alquileres) se conservan para la trazabilidad
 * del negocio; los archivos ya subidos a Storage no se borran desde
 * aquí (lo hace el administrador en Supabase, ver informe Etapa 3).
 */
export function LgpdPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [confirmAnonymize, setConfirmAnonymize] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const contactsQuery = useQuery({
    queryKey: ['lgpd-contactos', companyId, search],
    queryFn: () => listContacts(companyId as string, { search: search || undefined }),
    enabled: Boolean(companyId),
  });

  const exportMutation = useExportContactData(companyId);
  const anonymizeMutation = useAnonymizeContact(companyId);

  const selected = (contactsQuery.data ?? []).find((c) => c.id === selectedId) ?? null;

  if (companyLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return (
      <Alert variant="warning">
        No tienes empresa todavía. Crea una empresa para usar las herramientas LGPD.
      </Alert>
    );
  }

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Herramientas LGPD</h1>
          <p className="mt-1 text-sm text-slate-500">
            Atender los derechos del titular de los datos (Lei Geral de Proteção de Dados, Ley n.º
            13.709/2018): exportar sus datos personales en JSON y anonimizarlos cuando corresponda.
            La exportación queda registrada en auditoría cuando el sistema lo permite.
          </p>
        </div>

        <Card>
          <CardBody>
            <label className="text-sm">
              <span className="mb-1 block font-medium text-slate-700">
                Buscar contacto por nombre, correo o documento
              </span>
              <Input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSelectedId('');
                  setConfirmAnonymize(false);
                  setExportNotice(null);
                }}
                placeholder="Nombre, correo o CPF…"
              />
            </label>

            {contactsQuery.isLoading && <p className="mt-3 text-sm text-slate-500">Buscando…</p>}
            {contactsQuery.data && contactsQuery.data.length > 0 && (
              <Table headers={['Contacto', 'Estado', 'Correo', 'Acción']}>
                {contactsQuery.data.map((contact) => (
                  <TableRow key={contact.id}>
                    <TableCell>{contact.full_name}</TableCell>
                    <TableCell>{contact.status}</TableCell>
                    <TableCell>{contact.email ?? '—'}</TableCell>
                    <TableCell>
                      <Button
                        variant={selectedId === contact.id ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() => {
                          setSelectedId(contact.id);
                          setConfirmAnonymize(false);
                          setExportNotice(null);
                        }}
                      >
                        {selectedId === contact.id ? 'Seleccionado' : 'Seleccionar'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </Table>
            )}
            {contactsQuery.data && contactsQuery.data.length === 0 && search.trim() !== '' && (
              <p className="mt-3 text-sm text-slate-500">
                No se encontró ningún contacto con esa búsqueda.
              </p>
            )}
          </CardBody>
        </Card>

        {selected && (
          <Card>
            <CardBody>
              <h2 className="text-lg font-semibold text-slate-900">{selected.full_name}</h2>
              <p className="mt-1 text-sm text-slate-500">{EXPORT_SCOPE_NOTE}</p>

              <div className="mt-4 flex flex-wrap gap-3">
                <Button
                  loading={exportMutation.isPending}
                  disabled={exportMutation.isPending || anonymizeMutation.isPending}
                  onClick={() => {
                    setExportNotice(null);
                    exportMutation.mutate(selected.id, {
                      onSuccess: ({ auditLogged }) => {
                        setExportNotice(
                          auditLogged
                            ? 'Datos exportados y descarga iniciada. La exportación quedó registrada en auditoría.'
                            : 'Datos exportados y descarga iniciada. La exportación NO quedó registrada en auditoría: en un proyecto Supabase real el frontend no puede escribir en audit_log (solo service_role); el registro durable depende de la Edge Function. Ver docs/operacion.md.',
                        );
                      },
                    });
                  }}
                >
                  Exportar datos personales (JSON)
                </Button>

                {!confirmAnonymize ? (
                  <Button
                    variant="danger"
                    disabled={exportMutation.isPending || anonymizeMutation.isPending}
                    onClick={() => setConfirmAnonymize(true)}
                  >
                    Anonimizar contacto…
                  </Button>
                ) : (
                  <span className="flex flex-wrap items-center gap-3">
                    <span className="text-sm font-medium text-red-700">
                      ¿Seguro? Se enmascararán el nombre, los documentos, el correo, los teléfonos y
                      la dirección de {selected.full_name}. No se puede deshacer.
                    </span>
                    <Button
                      variant="danger"
                      loading={anonymizeMutation.isPending}
                      disabled={anonymizeMutation.isPending}
                      onClick={() => {
                        anonymizeMutation.mutate(selected.id, {
                          onSuccess: () => {
                            setConfirmAnonymize(false);
                            setSelectedId('');
                          },
                        });
                      }}
                    >
                      Sí, anonimizar
                    </Button>
                    <Button variant="ghost" onClick={() => setConfirmAnonymize(false)}>
                      Cancelar
                    </Button>
                  </span>
                )}
              </div>

              {exportNotice && (
                <Alert variant="info" title="Exportación">
                  {exportNotice}
                </Alert>
              )}
              {exportMutation.isError && (
                <Alert variant="error">
                  No se pudieron exportar los datos: {exportMutation.error.message}
                </Alert>
              )}
              {anonymizeMutation.isError && (
                <Alert variant="error">
                  No se pudo anonimizar el contacto: {anonymizeMutation.error.message}
                </Alert>
              )}
              {anonymizeMutation.isSuccess && (
                <Alert variant="success" title="Contacto anonimizado">
                  Los datos personales quedaron enmascarados y el contacto archivado. La
                  anonimización se verificó releyendo el contacto. Los registros vinculados se
                  conservan; los archivos en Storage debe eliminarlos el administrador en Supabase.
                </Alert>
              )}
            </CardBody>
          </Card>
        )}
      </div>
    </RequireRole>
  );
}
