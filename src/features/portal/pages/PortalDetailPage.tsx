import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Badge, Button, Card, CardBody, Field, Input, Textarea } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import {
  PROPERTY_FEATURE_LABELS,
  PROPERTY_PURPOSE_LABELS,
  PROPERTY_TYPE_LABELS,
} from '@/features/inmuebles/types';
import { publicMainPrice } from '../types';
import { useCompanyPublicContact, usePublicListing, useRequestPortalVisit, useSubmitPortalInquiry } from '../hooks';
import {
  recordListingEvent,
  recordListingViewBestEffort,
  whatsappLink,
} from '../services/publicPortal';
import {
  portalInquirySchema,
  portalVisitSchema,
  type PortalInquiryFormValues,
  type PortalVisitFormValues,
} from '../services/schemas';
import { PublicPhoto } from '../components/PublicPhoto';

/**
 * Ficha pública de un inmueble (Etapa 13).
 *
 * Página PÚBLICA: renderiza sin sesión (cliente anónimo). Muestra solo
 * los datos de la lista blanca (services/publicPortal.ts): nunca el
 * propietario, la dirección exacta ni valores internos. Incluye el
 * formulario de contacto (crea el lead en el CRM), la solicitud de
 * visita (crea la visita con estado 'scheduled') y el botón de
 * WhatsApp (solo enlace wa.me; el envío es de la Etapa 14).
 */
export function PortalDetailPage() {
  const { listingId } = useParams<{ listingId: string }>();
  const detailQuery = usePublicListing(listingId);
  const detail = detailQuery.data ?? null;
  const companyId = detail?.listing.company_id ?? null;
  const companyQuery = useCompanyPublicContact(companyId);
  const companyPhone = companyQuery.data?.phone ?? null;
  const companyName = companyQuery.data?.trade_name ?? 'Portal inmobiliario';

  const [inquirySent, setInquirySent] = useState(false);
  const [visitSent, setVisitSent] = useState<string | null>(null);
  const [visitPendingConfirmation, setVisitPendingConfirmation] = useState(false);

  const inquiryMutation = useSubmitPortalInquiry();
  const visitMutation = useRequestPortalVisit();

  // Registra la vista cuando la ficha se muestra (best effort: si
  // falla, la página sigue funcionando).
  const loadedListingId = detail?.listing.id;
  useEffect(() => {
    if (loadedListingId) void recordListingViewBestEffort(loadedListingId);
  }, [loadedListingId]);

  const inquiryForm = useForm<PortalInquiryFormValues>({
    resolver: zodResolver(portalInquirySchema),
    defaultValues: { visitorName: '', visitorEmail: '', visitorPhone: '', message: '' },
  });

  const visitForm = useForm<PortalVisitFormValues>({
    resolver: zodResolver(portalVisitSchema),
    defaultValues: {
      visitorName: '',
      visitorEmail: '',
      visitorPhone: '',
      date: '',
      time: '',
      message: '',
    },
  });

  async function onSubmitInquiry(values: PortalInquiryFormValues) {
    if (!listingId) return;
    await inquiryMutation.mutateAsync({ listingId, input: values });
    setInquirySent(true);
  }

  async function onSubmitVisit(values: PortalVisitFormValues) {
    if (!listingId) return;
    const result = await visitMutation.mutateAsync({ listingId, input: values });
    if (result.visitId) {
      setVisitSent(`Visita solicitada para el ${values.date} a las ${values.time}.`);
      setVisitPendingConfirmation(false);
    } else {
      setVisitSent(
        'Recibimos tu solicitud. El equipo te contactará para confirmar la visita.',
      );
      setVisitPendingConfirmation(true);
    }
  }

  function handleWhatsAppClick() {
    // La estadística de clics es best effort y nunca se presenta sola
    // como indicador de calidad (ver panel de publicación).
    if (listingId) void recordListingEvent(listingId, 'click').catch(() => {});
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Cargando inmueble…</p>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-4 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Anuncio no disponible</h1>
        <p className="text-slate-600">
          Este anuncio ya no está publicado o no existe.
        </p>
        <Link to="/portal" className="text-emerald-700 hover:underline">
          Ver inmuebles publicados
        </Link>
      </div>
    );
  }

  const { listing, property, photos } = detail;
  const salePrice = publicMainPrice(property, 'sale');
  const rentPrice = publicMainPrice(property, 'rent');
  const title = listing.public_title ?? property.title;
  const waLink = whatsappLink(companyPhone, `Hola, me interesa el inmueble "${title}".`);
  const activeFeatures = (Object.keys(property.features) as Array<keyof typeof property.features>)
    .filter((key) => property.features[key])
    .map((key) => PROPERTY_FEATURE_LABELS[key]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <Link to="/portal" className="text-xl font-bold text-slate-900">
            {companyName}
          </Link>
          <Link to="/portal" className="text-sm text-emerald-700 hover:underline">
            ← Volver a los inmuebles
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <div>
          <div className="mb-1 flex flex-wrap gap-1">
            <Badge variant="success">{PROPERTY_TYPE_LABELS[property.type]}</Badge>
            <Badge variant="info">{PROPERTY_PURPOSE_LABELS[property.purpose]}</Badge>
            {listing.is_featured && <Badge variant="warning">Destacado</Badge>}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          <p className="text-slate-600">
            {[property.address_neighborhood, property.address_city, property.address_state]
              .filter(Boolean)
              .join(' · ')}
            {property.code ? ` · Ref. ${property.code}` : ''}
          </p>
        </div>

        {photos.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {photos.map((photo, index) => (
              <PublicPhoto
                key={photo.id}
                storagePath={photo.storage_path}
                alt={photo.caption ?? `${title} — foto ${index + 1}`}
                className="h-64 w-full rounded-xl object-cover"
              />
            ))}
          </div>
        ) : (
          <Alert variant="info">Este anuncio aún no tiene fotos publicadas.</Alert>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card>
              <CardBody>
                <div className="mb-4 flex flex-wrap gap-6">
                  {salePrice !== null && (
                    <div>
                      <p className="text-xs text-slate-500">Venta</p>
                      <p className="text-xl font-bold text-emerald-700">{formatBRL(salePrice)}</p>
                    </div>
                  )}
                  {rentPrice !== null && (
                    <div>
                      <p className="text-xs text-slate-500">Alquiler mensual</p>
                      <p className="text-xl font-bold text-emerald-700">{formatBRL(rentPrice)}</p>
                    </div>
                  )}
                  {property.condo_fee !== null && (
                    <div>
                      <p className="text-xs text-slate-500">Condominio</p>
                      <p className="text-lg font-semibold text-slate-900">
                        {formatBRL(property.condo_fee)}
                      </p>
                    </div>
                  )}
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-slate-500">Dormitorios</dt>
                    <dd className="font-medium text-slate-900">{property.bedrooms}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Suites</dt>
                    <dd className="font-medium text-slate-900">{property.suites}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Baños</dt>
                    <dd className="font-medium text-slate-900">{property.bathrooms}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Vagas</dt>
                    <dd className="font-medium text-slate-900">{property.garages}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Área total</dt>
                    <dd className="font-medium text-slate-900">
                      {property.total_area_m2 ? `${property.total_area_m2} m²` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Área construida</dt>
                    <dd className="font-medium text-slate-900">
                      {property.built_area_m2 ? `${property.built_area_m2} m²` : '—'}
                    </dd>
                  </div>
                </dl>
                {activeFeatures.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-1">
                    {activeFeatures.map((feature) => (
                      <Badge key={feature} variant="default">
                        {feature}
                      </Badge>
                    ))}
                  </div>
                )}
                {(listing.public_description ?? property.description) && (
                  <p className="mt-4 whitespace-pre-line text-slate-700">
                    {listing.public_description ?? property.description}
                  </p>
                )}
              </CardBody>
            </Card>
          </div>

          <div className="space-y-6">
            {waLink && (
              <a
                href={waLink}
                target="_blank"
                rel="noreferrer"
                onClick={handleWhatsAppClick}
                className="block rounded-lg bg-emerald-600 px-4 py-3 text-center font-medium text-white hover:bg-emerald-700"
              >
                Hablar por WhatsApp
              </a>
            )}

            <Card>
              <CardBody>
                <h2 className="mb-3 font-semibold text-slate-900">Me interesa este inmueble</h2>
                {inquirySent ? (
                  <Alert variant="success">
                    ¡Gracias! Recibimos tu mensaje y el equipo te contactará.
                  </Alert>
                ) : (
                  <form
                    onSubmit={inquiryForm.handleSubmit(onSubmitInquiry)}
                    className="space-y-3"
                  >
                    <Field
                      label="Tu nombre"
                      error={inquiryForm.formState.errors.visitorName?.message}
                    >
                      <Input {...inquiryForm.register('visitorName')} placeholder="Nombre completo" />
                    </Field>
                    <Field
                      label="Correo"
                      error={inquiryForm.formState.errors.visitorEmail?.message}
                    >
                      <Input
                        {...inquiryForm.register('visitorEmail')}
                        type="email"
                        placeholder="tu@correo.com"
                      />
                    </Field>
                    <Field
                      label="Teléfono / WhatsApp"
                      error={inquiryForm.formState.errors.visitorPhone?.message}
                    >
                      <Input {...inquiryForm.register('visitorPhone')} placeholder="(67) 99999-0000" />
                    </Field>
                    <Field label="Mensaje" error={inquiryForm.formState.errors.message?.message}>
                      <Textarea
                        {...inquiryForm.register('message')}
                        placeholder="Quiero más información sobre este inmueble…"
                      />
                    </Field>
                    {inquiryMutation.isError && (
                      <Alert variant="error">
                        No se pudo enviar tu mensaje. Inténtalo de nuevo.
                      </Alert>
                    )}
                    <Button type="submit" loading={inquiryMutation.isPending} className="w-full">
                      Enviar mensaje
                    </Button>
                  </form>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <h2 className="mb-3 font-semibold text-slate-900">Solicitar una visita</h2>
                {visitSent ? (
                  <Alert variant={visitPendingConfirmation ? 'warning' : 'success'}>
                    {visitSent}
                  </Alert>
                ) : (
                  <form onSubmit={visitForm.handleSubmit(onSubmitVisit)} className="space-y-3">
                    <Field
                      label="Tu nombre"
                      error={visitForm.formState.errors.visitorName?.message}
                    >
                      <Input {...visitForm.register('visitorName')} placeholder="Nombre completo" />
                    </Field>
                    <Field
                      label="Correo"
                      error={visitForm.formState.errors.visitorEmail?.message}
                    >
                      <Input
                        {...visitForm.register('visitorEmail')}
                        type="email"
                        placeholder="tu@correo.com"
                      />
                    </Field>
                    <Field
                      label="Teléfono / WhatsApp"
                      error={visitForm.formState.errors.visitorPhone?.message}
                    >
                      <Input {...visitForm.register('visitorPhone')} placeholder="(67) 99999-0000" />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Fecha" error={visitForm.formState.errors.date?.message}>
                        <Input {...visitForm.register('date')} type="date" />
                      </Field>
                      <Field label="Hora" error={visitForm.formState.errors.time?.message}>
                        <Input {...visitForm.register('time')} type="time" />
                      </Field>
                    </div>
                    <Field label="Mensaje (opcional)" error={visitForm.formState.errors.message?.message}>
                      <Textarea
                        {...visitForm.register('message')}
                        placeholder="¿Algo que debamos saber antes de la visita?"
                      />
                    </Field>
                    {visitMutation.isError && (
                      <Alert variant="error">
                        No se pudo registrar tu solicitud. Inténtalo de nuevo.
                      </Alert>
                    )}
                    <Button type="submit" loading={visitMutation.isPending} className="w-full">
                      Solicitar visita
                    </Button>
                  </form>
                )}
              </CardBody>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
