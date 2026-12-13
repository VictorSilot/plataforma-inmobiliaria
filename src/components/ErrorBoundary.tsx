import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui';

/**
 * Limite de erros raiz (Etapa 17).
 *
 * Sem ele, um único erro de renderização desmonta toda a aplicação e
 * o visitante vê uma tela em branco ou a mensagem genérica do
 * navegador. Com ele, o erro fica contido e a pessoa vê uma
 * tela amigável com uma ação real (tentar novamente).
 *
 * Contexto: em dezembro de 2026 a aplicação falhou no navegador
 * de Victor com «Failed to execute insertBefore on Node» — o sintoma
 * clássico de o Tradutor do Chrome reescrever os nós de texto
 * que o React gerencia. O limite não evita essa falha, mas impede que
 * ela mate toda a aplicação; a prevenção é `translate="no"` no
 * elemento raiz (ver index.html).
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
    // O erro fica no console do navegador para diagnóstico;
    // o detalhe técnico nunca é mostrado ao visitante.
    console.error('Erro não controlado na aplicação:', error, info.componentStack);
  }

  private handleRetry = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-4 text-center">
          <h1 className="text-2xl font-bold text-slate-900">Algo deu errado</h1>
          <p className="max-w-md text-sm text-slate-600">
            A aplicação encontrou um erro inesperado e não conseguiu mostrar esta tela. Tente
            novamente; se o problema continuar, entre em contato com o suporte.
          </p>
          <Button onClick={this.handleRetry}>Tentar novamente</Button>
        </div>
      );
    }
    return this.props.children;
  }
}
