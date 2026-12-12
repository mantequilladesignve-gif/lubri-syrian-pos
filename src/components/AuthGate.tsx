import React, { useState } from 'react';
import { signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { AlertCircle, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { auth } from '../firebase';
import {
  authenticateLocalUser,
  createLocalUserAccount,
  hasLocalAdmin,
} from '../services/localStore';
import type { LocalUserAccount } from '../types';
import { LubriSyrianBrand } from './LubriSyrianLogo';

interface AuthGateProps {
  firebaseUser: User | null;
  authReady: boolean;
  isFirebaseAuthorized: boolean;
  checkingAccess: boolean;
  onLocalLoginSuccess: (account: LocalUserAccount) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  firebaseUser,
  authReady,
  isFirebaseAuthorized,
  checkingAccess,
  onLocalLoginSuccess,
}) => {
  const [needsInitialAdmin, setNeedsInitialAdmin] = useState<boolean>(() => !hasLocalAdmin());
  const [setupMode, setSetupMode] = useState<boolean>(() => !hasLocalAdmin());
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSetupInitialAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const { created } = await createLocalUserAccount({
        displayName: fullName,
        email,
        password,
        role: 'admin',
      });
      const logged = await authenticateLocalUser(created.email, password);
      if (logged) {
        setNeedsInitialAdmin(false);
        setSetupMode(false);
        onLocalLoginSuccess(logged);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo configurar el administrador.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    try {
      // 1. Check local store accounts first
      const localMatch = await authenticateLocalUser(email, password);
      if (localMatch) {
        onLocalLoginSuccess(localMatch);
        return;
      }

      // 2. Otherwise authenticate via cloud credentials
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found' ||
        code === 'auth/operation-not-allowed'
      ) {
        setErrorMsg(
          'Correo o contraseña inválidos. Si eres usuario nuevo, solicita al Administrador que registre tu cuenta.'
        );
      } else {
        setErrorMsg('No se pudo iniciar sesión. Verifica tu correo y contraseña.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (!authReady || (firebaseUser && checkingAccess)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4">
          <LubriSyrianBrand size="lg" />
          <div className="h-1.5 w-44 bg-slate-200 rounded-full overflow-hidden">
            <div className="h-full w-1/2 bg-[#1E3A8A] animate-pulse rounded-full" />
          </div>
          <p className="text-sm text-slate-500">Iniciando LUBRI SYRIAN POS...</p>
        </div>
      </div>
    );
  }

  // Signed into cloud auth but not in authorized staff list
  if (firebaseUser && !isFirebaseAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <LubriSyrianBrand size="md" />
          <h1 className="mt-6 text-xl font-bold text-slate-900">Acceso pendiente</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            La cuenta <span className="font-semibold text-slate-900">{firebaseUser.email}</span> no tiene permisos activos en el sistema. Solicita al Administrador que habilite tu usuario.
          </p>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#1E3A8A] text-white text-sm font-semibold hover:bg-blue-900 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Volver al inicio de sesión
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        {/* Brand Panel */}
        <div className="lg:col-span-5 bg-[#1E3A8A] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="inline-block bg-white rounded-xl px-3.5 py-2.5">
              <LubriSyrianBrand size="md" showRif />
            </div>
            <h1 className="mt-8 text-2xl font-bold tracking-tight text-white">
              Punto de Venta e Inventario
            </h1>
            <p className="mt-3 text-sm text-sky-100 leading-relaxed">
              Sistema comercial para moto partes y lubricantes. Emisión de facturas, notas de entrega, presupuestos y control de existencias.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-blue-800 space-y-2 text-xs text-sky-200">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FACC15] shrink-0" />
              <span>Acceso protegido por roles de Administrador y Usuario</span>
            </div>
            <div className="font-mono text-[11px] text-sky-300">
              LUBRI SYRIAN · RIF: J-29768741-6
            </div>
          </div>
        </div>

        {/* Auth Form Panel */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
          {setupMode && needsInitialAdmin ? (
            <>
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Configuración Inicial de Administrador
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Registra la cuenta principal del Administrador. Luego solo el Administrador podrá crear nuevos usuarios.
                </p>
              </div>

              {errorMsg && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleSetupInitialAdmin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre del Administrador
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ej. Propietario LUBRI SYRIAN"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@lubrisyrian.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contraseña (mínimo 6 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-slate-900 font-bold text-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loading ? 'Creando...' : 'Guardar Administrador e Ingresar'}</span>
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setSetupMode(false);
                      setErrorMsg(null);
                    }}
                    className="text-xs font-semibold text-[#1E3A8A] hover:underline cursor-pointer"
                  >
                    ¿Ya tienes un usuario registrado? Iniciar sesión
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div>
                <h2 className="text-xl font-bold text-slate-900">Iniciar Sesión</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Ingresa con el correo y contraseña asignados por el Administrador
                </p>
              </div>

              {errorMsg && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="usuario@lubrisyrian.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contraseña
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-slate-900 font-bold text-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loading ? 'Verificando...' : 'Ingresar al Sistema'}</span>
                </button>

                {needsInitialAdmin && (
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSetupMode(true);
                        setErrorMsg(null);
                      }}
                      className="text-xs font-semibold text-[#1E3A8A] hover:underline cursor-pointer"
                    >
                      Configurar Administrador inicial
                    </button>
                  </div>
                )}
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
