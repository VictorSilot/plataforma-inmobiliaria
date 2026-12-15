import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { ContractsSection } from '@/features/contratos/components/ContractsSection';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Select,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { errorMessage, formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import {
  PROPERTY_CONDITION_LABELS,
  PROPERTY_FEATURE_LABELS,
  PROPERTY_PURPOSE_LABELS,
  PROPERTY_STATUS_BADGE,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyFeatures,
  type PropertyStatus,
} from '../types';
import {
  changePropertyStatus,
  getProperty,
  listPropertyHistory,
} from '../services/properties';
import { listCapturesForProperty } from '../services/captures';
import { PhotoGallery } from '../components/PhotoGallery';
import { downloadPropertyCard, whatsappShareUrl } from '../services/propertyCard';

const HISTORY_EVENT_LABELS: Record<string, string> = {
  price_change: 'Alteração de preço',
  status_change: 'Alteração de status',
  owner_change: 'Alteração de proprietário',
  note: 'Nota',
  other: 'Outro',
};

/** Ficha do imóvel: dados, galeria de fotos, captações e histórico. */
export function PropertyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { companyId } = useCurrentCompany();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const [newStatus, setNewStatus] = useState<PropertyStatus | ''>('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const propertyQuery = useQuery({
    queryKey: ['properties', companyId, id],
    queryFn: () => getProperty(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const historyQuery = useQuery({
    queryKey: ['properties', companyId, id, 'history'],
    queryFn: () => listPropertyHistory(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const capturesQuery = useQuery({
    queryKey: ['properties', companyId, id, 'captures'],
    queryFn: () => listCapturesForProperty(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });

  const property = propertyQuery.data ?? null;
  const history = historyQuery.data ?? [];
  const captures = capturesQuery.data ?? [];

  const statusMutation = useMutation({
    mutationFn: (status: PropertyStatus) =>
      changePropertyStatus(companyId as string, id as string, status, user?.id),
    onSuccess: () => {
      setMessage({ type: 'success', text: 'Status atualizado e registrado no histórico.' });
      setNewStatus('');
      void queryClient.invalidateQueries({ queryKey: ['properties', companyId, id] });
    },
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  if (propertyQuery.isLoading) {
    return <p className="text-sm text-slate-500">Carregando imóvel…</p>;
  }
  if (propertyQuery.isError || !property) {
    return <Alert variant="error">Não foi possível carregar o imóvel.</Alert>;
  }

  const activeFeatures = (Object.entries(property.features ?? {}) as Array<
    [keyof PropertyFeatures, boolean]
  >)
    .filter(([, value]) => value === true)
    .map(([key]) => PROPERTY_FEATURE_LABELS[key]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">{property.code}</p>
          <h1 className="text-2xl font-bold text-slate-900">{property.title}</h1>
          <p className="text-slate-600">
            {PROPERTY_TYPE_LABELS[property.type]} · {PROPERTY_PURPOSE_LABELS[property.purpose]} ·{' '}
            {[property.address_neighborhood, property.address_city, property.address_state]
              .filter(Boolean)
              .join(', ') || 'Sem endereço cadastrado'}
          </p>
        </div>
        <div className="flex gap-2">
          <Link to={`/inmuebles/${property.id}/editar`}>
            <Button variant="secondary">Editar</Button>
          </Link>
          <Button variant="secondary" onClick={() => void downloadPropertyCard(property, '')}>
            Cartão de visita (PDF)
          </Button>
          <a href={whatsappShareUrl(property)} target="_blank" rel="noreferrer">
            <Button variant="secondary">Compartilhar no WhatsApp</Button>
          </a>
          <Link to="/inmuebles">
            <Button variant="secondary">Voltar para a lista</Button>
          </Link>
        </div>
      </div>

      {message && (
        <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Dados do imóvel" />
          <CardBody className="space-y-2 text-sm">
            <p>
              <strong>Status:</strong>{' '}
              <Badge variant={PROPERTY_STATUS_BADGE[property.status]}>
                {PROPERTY_STATUS_LABELS[property.status]}
              </Badge>
            </p>
            <p>
              <strong>Condição:</strong>{' '}
              {property.condition ? PROPERTY_CONDITION_LABELS[property.condition] : '—'}
            </p>
            <p>
              <strong>Venda:</strong> {property.sale_price !== null ? formatBRL(property.sale_price) : '—'}
              {' · '}
              <strong>Aluguel:</strong>{' '}
              {property.rent_price !== null ? formatBRL(property.rent_price) : '—'}
              {' · '}
              <strong>Condomínio:</strong>{' '}
              {property.condo_fee !== null ? formatBRL(property.condo_fee) : '—'}
            </p>
            <p>
              <strong>Área total:</strong>{' '}
              {property.total_area_m2 !== null ? `${property.total_area_m2} m²` : '—'}
              {' · '}
              <strong>Construída:</strong>{' '}
              {property.built_area_m2 !== null ? `${property.built_area_m2} m²` : '—'}
            </p>
            <p>
              <strong>Quartos:</strong> {property.bedrooms} · <strong>Suites:</strong>{' '}
              {property.suites} · <strong>Banheiros:</strong> {property.bathrooms} ·{' '}
              <strong>Vagas:</strong> {property.garages}
            </p>
            <p>
              <strong>Endereço:</strong>{' '}
              {[
                property.address_street,
                property.address_number,
                property.address_complement,
                property.address_neighborhood,
                property.address_city,
                property.address_state,
                property.address_zip_code,
              ]
                .filter(Boolean)
                .join(', ') || '—'}
            </p>
            <p>
              <strong>Matrícula:</strong> {property.registration_number ?? '—'}
              {' · '}
              <strong>IPTU:</strong> {property.iptu_number ?? '—'}
              {property.iptu_value !== null && ` (${formatBRL(property.iptu_value)})`}
            </p>
            {property.description && (
              <p>
                <strong>Descrição:</strong> {property.description}
              </p>
            )}
            <p>
              <strong>Características:</strong>{' '}
              {activeFeatures.length > 0 ? activeFeatures.join(', ') : 'Nenhuma cadastrada'}
            </p>
            <p className="text-xs text-slate-500">
              Criado em {formatDateTime(property.created_at)} · Atualizado em{' '}
              {formatDateTime(property.updated_at)}
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Alterar status" subtitle="A alteração fica registrada no histórico do imóvel." />
          <CardBody className="space-y-3">
            <div className="flex gap-2">
              <Select
                value={newStatus}
                onChange={(event) => setNewStatus(event.target.value as PropertyStatus | '')}
                aria-label="Novo status"
              >
                <option value="">Selecione o novo status…</option>
                {Object.entries(PROPERTY_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value} disabled={value === property.status}>
                    {label}
                  </option>
                ))}
              </Select>
              <Button
                disabled={!newStatus}
                loading={statusMutation.isPending}
                onClick={() => newStatus && statusMutation.mutate(newStatus)}
              >
                Alterar status
              </Button>
            </div>
            <p className="text-xs text-slate-500">
              Arquivar é a exclusão lógica do imóvel: não é apagado fisicamente e pode ser
              recuperado alterando seu status.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Fotos" subtitle="Envie fotos ao Supabase Storage. A primeira foto marcada como capa é a principal." />
        <CardBody>
          <PhotoGallery companyId={companyId as string} propertyId={property.id} canEdit />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Captações deste imóvel" />
        <CardBody className="px-0 py-0">
          <Table
            headers={['Data', 'Status', 'Exclusividade', 'Comissão %']}
            emptyMessage={
              captures.length === 0 ? 'Este imóvel ainda não tem captações.' : undefined
            }
          >
            {captures.map((capture) => (
              <TableRow key={capture.id}>
                <TableCell>{formatDate(capture.capture_date)}</TableCell>
                <TableCell>{capture.status}</TableCell>
                <TableCell>{capture.exclusivity === 'exclusive' ? 'Exclusiva' : 'Não exclusiva'}</TableCell>
                <TableCell>
                  {capture.commission_percent !== null ? `${capture.commission_percent} %` : 'Não combinada'}
                </TableCell>
              </TableRow>
            ))}
          </Table>
        </CardBody>
      </Card>

      <ContractsSection
        companyId={companyId}
        filters={{ propertyId: property.id }}
        newContractQuery={`imovel=${property.id}${property.owner_id ? `&proprietario=${property.owner_id}` : ''}`}
      />

      <Card>
        <CardHeader title="Histórico de alterações" subtitle="Preço, status e proprietário." />
        <CardBody className="px-0 py-0">
          {historyQuery.isLoading ? (
            <p className="px-5 py-6 text-sm text-slate-500">Carregando histórico…</p>
          ) : history.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-500">
              Ainda não há alterações registradas para este imóvel.
            </p>
          ) : (
            <Table headers={['Data', 'Evento', 'Descrição', 'Anterior', 'Novo']}>
              {history.map((event) => (
                <TableRow key={event.id}>
                  <TableCell>{formatDateTime(event.occurred_at)}</TableCell>
                  <TableCell>{HISTORY_EVENT_LABELS[event.event_type] ?? event.event_type}</TableCell>
                  <TableCell>{event.description}</TableCell>
                  <TableCell>{event.old_value ?? '—'}</TableCell>
                  <TableCell>{event.new_value ?? '—'}</TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
