import { Alert, Card, CardBody, CardHeader } from '@/components/ui';

/**
 * Tela exibida quando o projeto do Supabase ainda não existe ou as
 * variáveis de ambiente não estão configuradas. A aplicação não tenta
 * se conectar nem falha: explica o que falta e como resolver.
 */
export function SupabaseNotConfigured() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <Card className="w-full max-w-xl">
        <CardHeader
          title="Supabase não configurado"
          subtitle="A plataforma precisa de um projeto do Supabase para funcionar."
        />
        <CardBody className="space-y-4">
          <Alert variant="warning" title="Falta o projeto do Supabase">
            Ainda não foi criado o projeto do Supabase nem configuradas suas credenciais neste
            ambiente. Sem ele não é possível entrar nem salvar dados.
          </Alert>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>Criar o projeto no Supabase (quem faz é Victor, decisão pendente da Etapa 1).</li>
            <li>
              Copiar <code className="rounded bg-slate-100 px-1">.env.example</code> para{' '}
              <code className="rounded bg-slate-100 px-1">.env.local</code> e preencher{' '}
              <code className="rounded bg-slate-100 px-1">VITE_SUPABASE_URL</code> e{' '}
              <code className="rounded bg-slate-100 px-1">VITE_SUPABASE_ANON_KEY</code>.
            </li>
            <li>
              Aplicar as migrações{' '}
              <code className="rounded bg-slate-100 px-1">db/migrations/001</code> e{' '}
              <code className="rounded bg-slate-100 px-1">002</code> nesse projeto.
            </li>
            <li>Reiniciar o servidor de desenvolvimento.</li>
          </ol>
          <p className="text-sm text-slate-500">
            Enquanto isso, o banco de dados pode ser verificado sem Supabase com{' '}
            <code className="rounded bg-slate-100 px-1">npm run verify:db</code>.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
