import React from 'react';
import { AlertTriangle, Database, RefreshCw } from 'lucide-react';
import { setSavedLocalMode } from '../services/localStore';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Ocurrió un error inesperado en la aplicación.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyDetail = this.state.message;
    try {
      const parsed = JSON.parse(this.state.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed.error) {
        friendlyDetail = `${parsed.error} (Operación: ${parsed.operationType || 'desconocida'} · Ruta: ${parsed.path || '-'})`;
      }
    } catch {
      // Not a JSON FirestoreErrorInfo message
    }

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Error de conexión o permisos
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                El sistema encontró un inconveniente al comunicarse con la base de datos en la nube. Puedes recargar o continuar en Modo Mostrador Local.
              </p>
              <div className="mt-4 p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-700 dark:text-slate-200 break-words">
                {friendlyDetail}
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1E3A8A] text-[#FACC15] text-sm font-semibold hover:bg-blue-900 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Recargar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSavedLocalMode(true);
                    window.location.reload();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FACC15] text-slate-900 text-sm font-bold hover:bg-yellow-300 transition-colors cursor-pointer"
                >
                  <Database className="w-4 h-4" />
                  Modo Mostrador Local
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
