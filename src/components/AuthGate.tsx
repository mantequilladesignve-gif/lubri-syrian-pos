import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import type { AccessRequest } from '../types';
import { sanitizeString } from '../types';
import { LubriSyrianBrand } from './LubriSyrianLogo';

interface AuthGateProps {
  user: User | null;
  authReady: boolean;
  isAuthorized: boolean;
  accessRequest: AccessRequest | null;
  checkingAccess: boolean;
  onEnterLocalMode: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  user,
  authReady,
  isAuthorized,
  accessRequest,
  checkingAccess,
  onEnterLocalMode,
}) => {
  const [authTab, setAuthTab] = useState<'google' | 'email'>('google');
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [requestSending, setRequestSending] = useState(false);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (code === 'auth/popup-closed-by-user') {
        setErrorMsg('Se cerró la ventana de inicio de sesión.');
      } else {
        setErrorMsg(
          'No se pudo iniciar sesión con Google. Puedes usar el Modo Gratuito Local abajo sin conexión ni APIs.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      if (isRegisterMode) {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: sanitizeString(fullName, 100) });
        }
        await sendEmailVerification(cred.user);
        setInfoMsg(
          'Cuenta creada. Te enviamos un correo de verificación: confirma tu email para activar el acceso.'
        );
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'El acceso con correo aún no está activado en Firebase Console. Usa Google o entra en Modo Gratuito Local.'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setErrorMsg('Correo o contraseña incorrectos.');
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg('Este correo ya está registrado. Cambia a "Iniciar sesión".');
      } else if (code === 'auth/weak-password') {
        setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      } else {
        setErrorMsg('Error al autenticar. También puedes entrar en Modo Gratuito Local.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendAccessRequest = async () => {
    if (!user) return;
    setRequestSending(true);
    setErrorMsg(null);
    const path = `accessRequests/${user.uid}`;
    try {
      await setDoc(doc(db, 'accessRequests', user.uid), {
        uid: user.uid,
        displayName: sanitizeString(
          user.displayName || user.email?.split('@')[0] || 'Cajero',
          100
        ),
        email: sanitizeString(user.email || '', 160),
        status: 'pending',
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setRequestSending(false);
    }
  };

  if (!authReady || (user && checkingAccess)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4">
          <LubriSyrianBrand size="lg" />
          <div className="h-1.5 w-44 bg-slate-200 rounded-full overflow-hidden">
            <div className="h-full w-1/2 bg-[#1E3A8A] animate-pulse rounded-full" />
          </div>
          <p className="text-sm text-slate-500">Conectando con LUBRI SYRIAN POS...</p>
        </div>
      </div>
    );
  }

  if (user && !user.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <LubriSyrianBrand size="md" />
          <div className="mt-6 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Mail className="w-4 h-4 shrink-0" />
              <span>Verifica tu correo electrónico</span>
            </div>
            <p className="mt-1.5 text-sm text-amber-800 leading-relaxed">
              Enviamos un enlace de confirmación a <span className="font-semibold">{user.email}</span>. Confírmalo y luego recarga esta página.
            </p>
          </div>
          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                await sendEmailVerification(user);
                setInfoMsg('Correo de verificación reenviado.');
              }}
              className="flex-1 py-2.5 px-4 rounded-lg bg-[#1E3A8A] text-white text-sm font-semibold hover:bg-blue-900 transition-colors cursor-pointer"
            >
              Reenviar correo
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="py-2.5 px-4 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Ya verifiqué
            </button>
          </div>
          {infoMsg && <p className="mt-3 text-xs text-emerald-700 font-medium">{infoMsg}</p>}
          <button
            type="button"
            onClick={onEnterLocalMode}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold transition-colors cursor-pointer"
          >
            <Database className="w-4 h-4" />
            Entrar ahora en Modo Gratuito Local
          </button>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  if (user && !isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <LubriSyrianBrand size="md" />
          <div className="mt-6">
            <h1 className="text-xl font-bold text-slate-900">Acceso restringido al personal</h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Iniciaste sesión como <span className="font-semibold text-slate-900">{user.email}</span>, pero tu cuenta aún no está autorizada para la nube de LUBRI SYRIAN.
            </p>
          </div>

          {accessRequest ? (
            <div className="mt-5 p-4 rounded-xl bg-sky-50 border border-sky-200 text-slate-800">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1E3A8A]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {accessRequest.status === 'rejected'
                    ? 'Solicitud rechazada por el administrador'
                    : 'Solicitud enviada al administrador'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {accessRequest.status === 'rejected'
                  ? 'Contacta al propietario de LUBRI SYRIAN para habilitar tu acceso.'
                  : 'El propietario puede aprobar tu cuenta desde la sección Equipo del sistema.'}
              </p>
            </div>
          ) : (
            <button
              type="button"
              disabled={requestSending}
              onClick={handleSendAccessRequest}
              className="mt-5 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#1E3A8A] text-white text-sm font-bold hover:bg-blue-900 transition-colors cursor-pointer disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              {requestSending ? 'Enviando solicitud...' : 'Solicitar acceso al propietario'}
            </button>
          )}

          <button
            type="button"
            onClick={onEnterLocalMode}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-sm font-bold transition-colors cursor-pointer"
          >
            <Database className="w-4 h-4" />
            Usar Modo Gratuito Local (este equipo)
          </button>

          <button
            type="button"
            onClick={() => signOut(auth)}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Cambiar de cuenta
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
            <div className="inline-flex items-center gap-3 bg-white rounded-xl px-4 py-3">
              <LubriSyrianBrand size="sm" />
            </div>
            <h1 className="mt-8 text-2xl font-bold tracking-tight text-white">
              Punto de Venta e Inventario
            </h1>
            <p className="mt-3 text-sm text-sky-100 leading-relaxed">
              Sistema gratuito y ágil para moto partes y lubricantes. Elige sincronización en la nube gratuita con Firebase o modo local 100% sin APIs externas.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-blue-800 space-y-2 text-xs text-sky-200">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FACC15] shrink-0" />
              <span>Sin suscripciones ni APIs de pago requeridas</span>
            </div>
            <div className="font-mono text-[11px] text-sky-300">
              LUBRI SYRIAN · RIF: J-29768741-6
            </div>
          </div>
        </div>

        {/* Auth Panel */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Elegir Modo de Acceso</h2>
            <p className="mt-1 text-sm text-slate-500">
              Inicia con tu base de datos gratuita local o sincronizada en Firebase
            </p>
          </div>

          {/* 100% Free Local Mode Callout */}
          <div className="mt-5 p-4 rounded-xl bg-amber-50/70 border border-amber-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Modo Gratuito Local (Sin APIs externas)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Funciona al instante con base de datos gratuita en este navegador y respaldo exportable.
                </p>
              </div>
              <button
                type="button"
                onClick={onEnterLocalMode}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Database className="w-4 h-4" />
                Entrar Gratis Ahora
              </button>
            </div>
          </div>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
            <div className="h-px flex-1 bg-slate-200" />
            <span>o sincronizar en la nube gratuita (Firebase)</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          {/* Cloud Auth Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setAuthTab('google');
                setErrorMsg(null);
              }}
              className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                authTab === 'google'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Google (Firebase)
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('email');
                setErrorMsg(null);
              }}
              className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                authTab === 'email'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Correo y Contraseña
            </button>
          </div>

          {errorMsg && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {authTab === 'google' ? (
            <div className="mt-4">
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl bg-[#1E3A8A] hover:bg-blue-900 text-white font-bold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                <svg className="w-5 h-5 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#1E3A8A"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>{loading ? 'Abriendo Google...' : 'Continuar con Google'}</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleEmailAuth} className="mt-4 space-y-3">
              {isRegisterMode && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre completo
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ej. Carlos Mendoza"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tienda@lubrisyrian.com"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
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
                    placeholder="Mínimo 6 caracteres"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsRegisterMode(!isRegisterMode);
                    setErrorMsg(null);
                  }}
                  className="text-xs font-semibold text-[#1E3A8A] hover:underline cursor-pointer"
                >
                  {isRegisterMode ? 'Ya tengo cuenta' : 'Crear cuenta nueva'}
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 text-white font-semibold text-xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{loading ? 'Procesando...' : isRegisterMode ? 'Crear' : 'Ingresar'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
