import React, { useState } from 'react';
import { MonitorSmartphone, Share, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1.5 rounded-lg border font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          isInstallable
            ? 'bg-[#FACC15] hover:bg-yellow-300 border-[#FACC15] text-slate-900 font-bold'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
        } ${compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'}`}
        title="Instalar LUBRI SYRIAN POS en PC o Móvil"
      >
        <MonitorSmartphone className="w-4 h-4 shrink-0" />
        <span className={compact ? 'inline' : 'hidden sm:inline'}>Instalar App</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#1E3A8A] dark:text-[#38BDF8]">
                <Smartphone className="w-5 h-5" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Instalar LUBRI SYRIAN POS
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <p>Para instalar la aplicación en iPhone o iPad:</p>
                <ol className="list-decimal pl-5 space-y-1.5">
                  <li>
                    Toca el botón{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                      <Share className="w-3.5 h-3.5" /> Compartir
                    </span>{' '}
                    en la barra de Safari.
                  </li>
                  <li>
                    Desliza hacia abajo y selecciona{' '}
                    <strong className="text-slate-900 dark:text-white">
                      Agregar a pantalla de inicio
                    </strong>
                    .
                  </li>
                  <li>Confirma tocando <strong className="text-slate-900 dark:text-white">Agregar</strong>.</li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                <p>Puedes instalar LUBRI SYRIAN POS como aplicación directa en tu equipo:</p>
                <ul className="list-disc pl-5 space-y-1.5 text-xs">
                  <li>
                    <strong className="text-slate-900 dark:text-white">PC (Chrome / Edge):</strong>{' '}
                    Haz clic en el ícono de instalar en la esquina derecha de la barra de direcciones o en el menú <strong>⋮ → Guardar y compartir → Instalar aplicación</strong>.
                  </li>
                  <li>
                    <strong className="text-slate-900 dark:text-white">Android (Chrome):</strong>{' '}
                    Toca el menú <strong>⋮ → Instalar aplicación</strong> o <strong>Agregar a la pantalla principal</strong>.
                  </li>
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-xl bg-[#1E3A8A] text-[#FACC15] text-xs font-bold hover:bg-blue-900 transition-colors cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-lg no-print">
      <span className="h-2 w-2 rounded-full bg-slate-950 animate-pulse" />
      Sin conexión — Usando datos en caché local
    </div>
  );
};
