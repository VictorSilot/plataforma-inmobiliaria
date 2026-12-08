import type { ReactNode } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui';

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <div className="w-full max-w-md">
        <p className="mb-6 text-center text-lg font-bold text-emerald-800">
          Plataforma Inmobiliaria Inteligente
        </p>
        <Card>
          <CardHeader title={title} subtitle={subtitle} />
          <CardBody>{children}</CardBody>
        </Card>
      </div>
    </div>
  );
}
