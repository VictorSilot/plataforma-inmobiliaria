import { Alert, Card, CardBody, CardHeader } from '@/components/ui';

/**
 * Pantalla que se muestra cuando el proyecto de Supabase todavia no
 * existe o las variables de entorno no estan configuradas. La aplicacion
 * no intenta conectarse ni falla: explica que falta y como resolverlo.
 */
export function SupabaseNotConfigured() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <Card className="w-full max-w-xl">
        <CardHeader
          title="Supabase no configurado"
          subtitle="La plataforma necesita un proyecto de Supabase para funcionar."
        />
        <CardBody className="space-y-4">
          <Alert variant="warning" title="Falta el proyecto de Supabase">
            Todavía no se creó el proyecto de Supabase ni se configuraron sus credenciales en este
            entorno. Sin él no es posible iniciar sesión ni guardar datos.
          </Alert>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>
              Crear el proyecto en Supabase (lo hace Victor, decisión pendiente de la Etapa 1).
            </li>
            <li>
              Copiar <code className="rounded bg-slate-100 px-1">.env.example</code> a{' '}
              <code className="rounded bg-slate-100 px-1">.env.local</code> y completar{' '}
              <code className="rounded bg-slate-100 px-1">VITE_SUPABASE_URL</code> y{' '}
              <code className="rounded bg-slate-100 px-1">VITE_SUPABASE_ANON_KEY</code>.
            </li>
            <li>
              Aplicar las migraciones{' '}
              <code className="rounded bg-slate-100 px-1">db/migrations/001</code> y{' '}
              <code className="rounded bg-slate-100 px-1">002</code> en ese proyecto.
            </li>
            <li>Reiniciar el servidor de desarrollo.</li>
          </ol>
          <p className="text-sm text-slate-500">
            Mientras tanto, la base de datos se puede verificar sin Supabase con{' '}
            <code className="rounded bg-slate-100 px-1">npm run verify:db</code>.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
