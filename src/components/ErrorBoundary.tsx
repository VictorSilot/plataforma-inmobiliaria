import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui';

/**
 * Límite de errores raíz (Etapa 17).
 *
 * Sin él, un solo error de renderizado desmonta toda la aplicación y
 * el visitante ve una pantalla en blanco o el mensaje genérico del
 * navegador. Con él, el error queda contenido y la persona ve una
 * pantalla amable con una acción real (reintentar).
 *
 * Contexto: en diciembre de 2026 la aplicación falló en el navegador
 * de Victor con «Failed to execute insertBefore on Node» — el síntoma
 * clásico de que el Traductor de Chrome reescribe los nodos de texto
 * que React gestiona. El límite no evita ese fallo, pero impide que
 * mate toda la aplicación; la prevención es `translate="no"` en el
 * elemento raíz (ver index.html).
 */
interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // El error queda en la consola del navegador para el diagnóstico;
    // nunca se muestra el detalle técnico al visitante.
    console.error('Error no controlado en la aplicación:', error, info.componentStack);
  }

  private handleRetry = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-4 text-center">
          <h1 className="text-2xl font-bold text-slate-900">Algo salió mal</h1>
          <p className="max-w-md text-sm text-slate-600">
            La aplicación encontró un error inesperado y no pudo mostrar esta pantalla. Inténtalo
            de nuevo; si el problema continúa, contacta con soporte.
          </p>
          <Button onClick={this.handleRetry}>Reintentar</Button>
        </div>
      );
    }
    return this.props.children;
  }
}
