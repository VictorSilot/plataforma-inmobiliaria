import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui';
import { RequireRole } from '@/components/guards';
import { formatDateTime } from '@/lib/utils';
import {
  confirmInspection,
  findCounterpartInspection,
  getInspectionWithItems,
  setInspectionStatus,
} from '../services/inspections';
import { getItemPhotoSignedUrl, hasPendingPhotos, isPendingPhotoPath } from '../services/photos';
import {
  CONFIRMATION_PARTY_LABELS,
  INSPECTION_STATUS_LABELS,
  INSPECTION_TYPE_LABELS,
  ITEM_CONDITION_LABELS,
  type ConfirmationParty,
  type Inspection,
  type InspectionStatus,
} from '../types';

const statusBadge: Record<InspectionStatus, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  scheduled: 'default',
  in_progress: 'info',
  done: 'success',
  cancelled: 'danger',
};

const conditionBadge: Record<string, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  new: 'success',
  excellent: 'success',
  good: 'default',
  regular: 'warning',
  damaged: 'danger',
  missing: 'danger',
};

function PhotoActions({ paths }: { paths: string[] }) {
  const [error, setError] = useState<string | null>(null);
  if (paths.length === 0) return <span className="text-sm text-slate-500">Sin fotos</span>;
  return (
    <div className="space-y-1">
      {paths.map((path) => (
        <div key={path} className="text-sm">
          {isPendingPhotoPath(path) ? (
            <span className="text-amber-700">
              Pendiente de subir: {path.replace('pendiente/', '')}
            </span>
          ) : (
            <button
              type="button"
              className="text-emerald-700 hover:underline"
              onClick={async () => {
                setError(null);
                try {
                  const url = await getItemPhotoSignedUrl(path);
                  if (url) window.open(url, '_blank', 'noopener');
                  else setError('No se pudo obtener la foto.');
                } catch {
                  setError('No se pudo obtener la foto.');
                }
              }}
            >
              Ver foto
            </button>
          )}
        </div>
      ))}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

function ConfirmationRow({
  inspection,
  party,
  companyId,
  onConfirmed,
}: {
  inspection: Inspection;
  party: ConfirmationParty;
  companyId: string;
  onConfirmed: () => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const confirmed = {
    owner: { name: inspection.confirmed_by_owner_name, at: inspection.confirmed_by_owner_at },
    tenant: { name: inspection.confirmed_by_tenant_name, at: inspection.confirmed_by_tenant_at },
    inspector: { name: inspection.confirmed_by_inspector_name, at: inspection.confirmed_by_inspector_at },
  }[party];
  const confirmedName = confirmed.name;
  const confirmedAt = confirmed.at;
  const canConfirm = inspection.status === 'done';

  if (confirmedName && confirmedAt) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2">
        <span className="text-sm font-medium text-slate-800">
          {CONFIRMATION_PARTY_LABELS[party]}: {confirmedName}
        </span>
        <span className="text-sm text-slate-600">{formatDateTime(confirmedAt)}</span>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2">
      <p className="mb-2 text-sm font-medium text-slate-800">
        {CONFIRMATION_PARTY_LABELS[party]}: pendiente de confirmación
      </p>
      {!canConfirm && (
        <p className="mb-2 text-xs text-slate-500">
          Solo se puede confirmar una vistoria realizada.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <div className="min-w-48 flex-1">
          <Field label="Nombre de quien confirma" error={error ?? undefined}>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nombre completo"
              disabled={!canConfirm || saving}
            />
          </Field>
        </div>
        <div className="flex items-end pb-1">
          <Button
            size="sm"
            disabled={!canConfirm || saving}
            onClick={async () => {
              if (name.trim().length < 2) {
                setError('Escribe el nombre de quien confirma.');
                return;
              }
              setError(null);
              setSaving(true);
              try {
                await confirmInspection(companyId, inspection.id, party, name.trim());
                onConfirmed();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'No se pudo registrar la confirmación.');
              } finally {
                setSaving(false);
              }
            }}
          >
            Registrar confirmación
          </Button>
        </div>
      </div>
    </div>
  );
}

export function InspectionDetailPage() {
  const { company, companyId } = useCurrentCompany();
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const inspectionQuery = useQuery({
    queryKey: ['company', companyId, 'inspection', id],
    queryFn: () => getInspectionWithItems(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const inspection = inspectionQuery.data ?? null;

  const counterpartQuery = useQuery({
    queryKey: ['company', companyId, 'inspection-counterpart', id],
    queryFn: () => findCounterpartInspection(companyId as string, inspection as Inspection),
    enabled: Boolean(companyId && inspection),
  });
  const counterpart = counterpartQuery.data ?? null;

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['company', companyId, 'inspection', id] });
    await queryClient.invalidateQueries({ queryKey: ['company', companyId, 'inspections'] });
  }

  async function changeStatus(status: InspectionStatus) {
    if (!companyId || !inspection) return;
    setActionError(null);
    try {
      await setInspectionStatus(companyId, inspection.id, status);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'No se pudo cambiar el estado.');
    }
  }

  if (inspectionQuery.isLoading) {
    return <p className="text-slate-600">Cargando vistoria…</p>;
  }
  if (!inspection) {
    return <Alert variant="error">La vistoria no existe o no pertenece a esta empresa.</Alert>;
  }

  const rooms = [...new Set(inspection.items.map((item) => item.room))];
  const pendingPhotos = inspection.items.filter((item) => hasPendingPhotos(item)).length;
  const counterpartType = inspection.type === 'entry' ? 'exit' : 'entry';
  const counterpartLabel = INSPECTION_TYPE_LABELS[counterpartType].toLowerCase();

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Vistoria de {INSPECTION_TYPE_LABELS[inspection.type].toLowerCase()}
            </h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {formatDateTime(inspection.inspection_date)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/vistorias/${inspection.id}/informe`}>
              <Button variant="secondary">Informe en PDF</Button>
            </Link>
            <Link to={`/vistorias/${inspection.id}/editar`}>
              <Button variant="secondary">Editar</Button>
            </Link>
            <Link to="/vistorias">
              <Button variant="secondary">Volver a la lista</Button>
            </Link>
          </div>
        </div>

        {actionError && <Alert variant="error">{actionError}</Alert>}

        <Card>
          <CardHeader
            title={`${INSPECTION_TYPE_LABELS[inspection.type]} — ${inspection.items.length} ítem(es)`}
            subtitle={inspection.general_notes ?? 'Sin observaciones generales.'}
          />
          <CardBody>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Badge variant={statusBadge[inspection.status]}>
                {INSPECTION_STATUS_LABELS[inspection.status]}
              </Badge>
              {inspection.status === 'scheduled' && (
                <Button size="sm" onClick={() => changeStatus('in_progress')}>
                  Iniciar vistoria
                </Button>
              )}
              {inspection.status === 'in_progress' && (
                <Button size="sm" onClick={() => changeStatus('done')}>
                  Marcar como realizada
                </Button>
              )}
              {(inspection.status === 'scheduled' || inspection.status === 'in_progress') && (
                <Button size="sm" variant="danger" onClick={() => changeStatus('cancelled')}>
                  Cancelar
                </Button>
              )}
            </div>

            {pendingPhotos > 0 && (
              <Alert variant="warning">
                {pendingPhotos} ítem(es) tienen fotos pendientes de subir: el bucket de fotos no
                estaba disponible cuando se guardaron. Vuelve a subirlas cuando Storage esté configurado.
              </Alert>
            )}

            {counterpart && (
              <div className="mb-4">
                <Link to={`/vistorias/comparar/${inspection.type === 'entry' ? inspection.id : counterpart.id}/${inspection.type === 'entry' ? counterpart.id : inspection.id}`}>
                  <Button variant="secondary">
                    Comparar con la vistoria de {counterpartLabel} ({formatDateTime(counterpart.inspection_date)})
                  </Button>
                </Link>
              </div>
            )}
            {!counterpart && inspection.rental_contract_id && (
              <p className="mb-4 text-sm text-slate-600">
                Todavía no hay vistoria de {counterpartLabel} para este alquiler: la comparación
                entrada/salida estará disponible cuando se registre.
              </p>
            )}

            {rooms.length === 0 && (
              <p className="text-sm text-slate-600">Esta vistoria no tiene ítems todavía.</p>
            )}
            {rooms.map((room) => (
              <div key={room} className="mb-6">
                <h2 className="mb-2 text-base font-semibold text-slate-900">{room}</h2>
                <div className="space-y-3">
                  {inspection.items
                    .filter((item) => item.room === room)
                    .map((item) => (
                      <div key={item.id} className="rounded-lg border border-slate-200 px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-slate-900">{item.element}</span>
                          <Badge variant={conditionBadge[item.condition]}>
                            {ITEM_CONDITION_LABELS[item.condition]}
                          </Badge>
                        </div>
                        {item.description && (
                          <p className="mt-1 text-sm text-slate-600">{item.description}</p>
                        )}
                        {item.comparison_note && (
                          <p className="mt-1 text-sm text-slate-600">
                            Nota de revisión (criterio humano): {item.comparison_note}
                          </p>
                        )}
                        <div className="mt-2">
                          <PhotoActions paths={item.photo_storage_paths} />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Confirmaciones"
            subtitle="Registro de quién confirma y cuándo, por parte. No es una firma electrónica certificada: es un registro interno de aceptación."
          />
          <CardBody>
            <div className="space-y-3">
              {(['owner', 'tenant', 'inspector'] as ConfirmationParty[]).map((party) => (
                <ConfirmationRow
                  key={party}
                  inspection={inspection}
                  party={party}
                  companyId={companyId as string}
                  onConfirmed={refresh}
                />
              ))}
            </div>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
