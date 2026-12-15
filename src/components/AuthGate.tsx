import React, { useState } from 'react';
import {
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  authenticateLocalUser,
  createLocalUserAccount,
  hasLocalAdmin,
  isLocalAdminEmail,
  recoverLocalAdminPassword,
} from '../services/localStore';
import type { LocalUserAccount, ThemeMode } from '../types';
import { APP_VERSION } from '../types';
import { LubriSyrianBrand } from './LubriSyrianLogo';

interface AuthGateProps {
  firebaseUser: User | null;
  authReady: boolean;
  isFirebaseAuthorized: boolean;
  checkingAccess: boolean;
  onLocalLoginSuccess: (account: LocalUserAccount) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

type AuthView = 'login' | 'setup' | 'recovery';

export const AuthGate: React.FC<AuthGateProps> = ({
  firebaseUser,
  authReady,
  isFirebaseAuthorized,
  checkingAccess,
  onLocalLoginSuccess,
  theme,
  onToggleTheme,
}) => {
  const [needsInitialAdmin, setNeedsInitialAdmin] = useState<boolean>(() => !hasLocalAdmin());
  const [view, setView] = useState<AuthView>(() => (hasLocalAdmin() ? 'login' : 'setup'));

  // Login / Setup fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [setupRecoveryPin, setSetupRecoveryPin] = useState('');

  // Recovery fields
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isMatchedLocalAdmin = isLocalAdminEmail(recoveryEmail);

  const handleSetupInitialAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const { created } = await createLocalUserAccount({
        displayName: fullName,
        email,
        password,
        role: 'admin',
        recoveryPin: setupRecoveryPin.trim() || undefined,
      });
      const logged = await authenticateLocalUser(created.email, password);
      if (logged) {
        setNeedsInitialAdmin(false);
        setView('login');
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
    setSuccessMsg(null);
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

  const handleAdminRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      if (isMatchedLocalAdmin) {
        if (newPassword !== confirmNewPassword) {
          throw new Error('Las contraseñas nuevas no coinciden.');
        }
        const updated = await recoverLocalAdminPassword({
          email: recoveryEmail,
          verificationKey: recoveryKey,
          newPassword,
        });
        setEmail(updated.email);
        setPassword('');
        setRecoveryKey('');
        setNewPassword('');
        setConfirmNewPassword('');
        setView('login');
        setSuccessMsg(
          `Contraseña de Administrador restablecida para ${updated.email}. Ya puedes iniciar sesión.`
        );
      } else {
        const cleanEmail = recoveryEmail.trim();
        if (!cleanEmail) {
          throw new Error('Ingresa el correo electrónico del Administrador.');
        }
        await sendPasswordResetEmail(auth, cleanEmail);
        setSuccessMsg(
          'Si la cuenta de Administrador existe en el servidor, enviamos un enlace de recuperación a tu correo electrónico.'
        );
      }
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (code === 'auth/invalid-email') {
        setErrorMsg('El formato del correo electrónico no es válido.');
      } else if (code === 'auth/user-not-found') {
        setSuccessMsg(
          'Si la cuenta de Administrador existe en el servidor, enviamos un enlace de recuperación a tu correo electrónico.'
        );
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'No se pudo procesar la recuperación de contraseña.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  if (!authReady || (firebaseUser && checkingAccess)) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4">
          <LubriSyrianBrand size="lg" />
          <div className="h-1.5 w-44 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full w-1/2 bg-[#1E3A8A] dark:bg-[#38BDF8] animate-pulse rounded-full" />
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Iniciando LUBRI SYRIAN POS v{APP_VERSION}...
          </p>
        </div>
      </div>
    );
  }

  // Signed into cloud auth but not in authorized staff list
  if (firebaseUser && !isFirebaseAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 shadow-sm">
          <LubriSyrianBrand size="md" />
          <h1 className="mt-6 text-xl font-bold text-slate-900 dark:text-white">
            Acceso pendiente
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            La cuenta{' '}
            <span className="font-semibold text-slate-900 dark:text-white">
              {firebaseUser.email}
            </span>{' '}
            no tiene permisos activos en el sistema. Solicita al Administrador que habilite tu usuario.
          </p>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#1E3A8A] text-[#FACC15] text-sm font-bold hover:bg-blue-900 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Volver al inicio de sesión
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center items-center p-6 transition-colors">
      <div className="w-full max-w-4xl mb-3 flex justify-end">
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4 text-[#FACC15]" />
          ) : (
            <Moon className="w-4 h-4 text-[#1E3A8A]" />
          )}
          <span>Aspecto {theme === 'dark' ? 'Claro' : 'Oscuro'}</span>
        </button>
      </div>

      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {/* Brand Panel */}
        <div className="lg:col-span-5 bg-[#1E3A8A] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="inline-block bg-white rounded-xl px-3.5 py-2.5">
              <LubriSyrianBrand size="md" showRif rifTone="dark" />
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
              LUBRI SYRIAN · RIF: J-29768741-6 · Versión {APP_VERSION}
            </div>
          </div>
        </div>

        {/* Auth Form Panel */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
          {view === 'setup' && needsInitialAdmin ? (
            <>
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  Configuración Inicial de Administrador
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Registra la cuenta principal del Administrador. Luego solo el Administrador podrá crear nuevos usuarios.
                </p>
              </div>

              {errorMsg && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleSetupInitialAdmin} className="mt-5 space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nombre del Administrador
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ej. Propietario LUBRI SYRIAN"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@lubrisyrian.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Contraseña (mínimo 6 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Código secreto de recuperación (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={setupRecoveryPin}
                    onChange={(e) => setSetupRecoveryPin(e.target.value)}
                    placeholder="Ej. PIN personal (si se deja vacío, usará el RIF)"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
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
                      setView('login');
                      setErrorMsg(null);
                    }}
                    className="text-xs font-semibold text-[#1E3A8A] dark:text-[#38BDF8] hover:underline cursor-pointer"
                  >
                    ¿Ya tienes un usuario registrado? Iniciar sesión
                  </button>
                </div>
              </form>
            </>
          ) : view === 'recovery' ? (
            <>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setView('login');
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A8A] dark:text-[#38BDF8] hover:underline cursor-pointer mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Volver al inicio de sesión
                </button>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  Recuperar Contraseña de Administrador
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Ingresa el correo del Administrador para restablecer el acceso.
                </p>
              </div>

              {errorMsg && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="mt-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleAdminRecoverySubmit} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Correo del Administrador
                  </label>
                  <input
                    type="email"
                    required
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    placeholder="admin@lubrisyrian.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>

                {isMatchedLocalAdmin && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Código de Recuperación (o RIF del negocio si no configuró código)
                      </label>
                      <input
                        type="text"
                        required
                        value={recoveryKey}
                        onChange={(e) => setRecoveryKey(e.target.value)}
                        placeholder="Ej. J-29768741-6 o tu PIN"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Nueva Contraseña
                        </label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Mínimo 6 caracteres"
                          className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Confirmar Contraseña
                        </label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={confirmNewPassword}
                          onChange={(e) => setConfirmNewPassword(e.target.value)}
                          placeholder="Repite la contraseña"
                          className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                        />
                      </div>
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-slate-900 font-bold text-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>
                    {loading
                      ? 'Procesando...'
                      : isMatchedLocalAdmin
                        ? 'Restablecer Contraseña de Administrador'
                        : 'Enviar Enlace de Recuperación'}
                  </span>
                </button>
              </form>
            </>
          ) : (
            <>
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  Iniciar Sesión
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Ingresa con el correo y contraseña asignados por el Administrador
                </p>
              </div>

              {errorMsg && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="mt-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="usuario@lubrisyrian.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Contraseña
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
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

                <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryEmail(email);
                      setView('recovery');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className="text-xs font-semibold text-[#1E3A8A] dark:text-[#38BDF8] hover:underline cursor-pointer"
                  >
                    ¿Olvidaste tu contraseña de Administrador?
                  </button>

                  {needsInitialAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setView('setup');
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className="text-xs font-semibold text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                    >
                      Configurar Administrador inicial
                    </button>
                  )}
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
