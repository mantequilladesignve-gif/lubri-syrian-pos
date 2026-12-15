import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { AlertCircle, KeyRound, Mail, Shield, Trash2, UserPlus, X } from 'lucide-react';
import { auth, db, getSecondaryAuth, handleFirestoreError, OperationType } from '../firebase';
import {
  createLocalUserAccount,
  deleteLocalUser,
  resetLocalUserPassword,
  updateLocalAdminRecoveryPin,
  updateLocalUserRole,
} from '../services/localStore';
import type { LocalUserAccount, StaffMember, StaffRole, StorageBackendMode } from '../types';
import { sanitizeString } from '../types';

interface StaffModalProps {
  open: boolean;
  onClose: () => void;
  storageMode: StorageBackendMode;
  currentUserId: string;
  staff: StaffMember[];
  localUsers: LocalUserAccount[];
  onLocalUsersChanged: (next: LocalUserAccount[]) => void;
}

export const StaffModal: React.FC<StaffModalProps> = ({
  open,
  onClose,
  storageMode,
  currentUserId,
  staff,
  localUsers,
  onLocalUsersChanged,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRole>('cashier');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<LocalUserAccount | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [recoveryPinInput, setRecoveryPinInput] = useState('');

  if (!open) return null;

  const activeList = storageMode === 'local' ? localUsers : staff;

  const handleRegisterUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);

    try {
      if (storageMode === 'local') {
        const { users } = await createLocalUserAccount({
          displayName,
          email,
          password,
          role,
        });
        onLocalUsersChanged(users);
        setSuccessMsg(`Usuario "${displayName.trim()}" registrado correctamente.`);
        setDisplayName('');
        setEmail('');
        setPassword('');
        setRole('cashier');
      } else {
        const sec = getSecondaryAuth();
        try {
          const cred = await createUserWithEmailAndPassword(
            sec.auth,
            email.trim(),
            password
          );
          await setDoc(doc(db, 'staff', cred.user.uid), {
            uid: cred.user.uid,
            displayName: sanitizeString(displayName, 100),
            email: sanitizeString(email.trim().toLowerCase(), 160),
            role,
            createdAt: serverTimestamp(),
          });
          await sendEmailVerification(cred.user);
          await signOut(sec.auth);
          setSuccessMsg(`Usuario "${displayName.trim()}" registrado correctamente.`);
          setDisplayName('');
          setEmail('');
          setPassword('');
          setRole('cashier');
        } finally {
          await sec.cleanup();
        }
      }
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (code === 'auth/email-already-in-use') {
        setErrorMsg('Ya existe una cuenta registrada con ese correo electrónico.');
      } else if (code === 'auth/weak-password') {
        setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'El registro por correo no está habilitado en la configuración del servidor.'
        );
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'No se pudo registrar el usuario.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRole = async (member: StaffMember) => {
    if (member.uid === currentUserId) return;
    const nextRole: StaffRole = member.role === 'admin' ? 'cashier' : 'admin';
    if (storageMode === 'local') {
      onLocalUsersChanged(updateLocalUserRole(member.uid, nextRole));
      return;
    }
    try {
      await updateDoc(doc(db, 'staff', member.uid), {
        displayName: member.displayName,
        role: nextRole,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `staff/${member.uid}`);
    }
  };

  const handleDeleteUser = async (member: StaffMember) => {
    if (member.uid === currentUserId) return;
    if (storageMode === 'local') {
      onLocalUsersChanged(deleteLocalUser(member.uid));
      return;
    }
    try {
      await deleteDoc(doc(db, 'staff', member.uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `staff/${member.uid}`);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setErrorMsg(null);
    try {
      const next = await resetLocalUserPassword(resetTarget.uid, newPassword);
      onLocalUsersChanged(next);
      setSuccessMsg(`Contraseña actualizada para ${resetTarget.displayName}.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al cambiar contraseña.');
    }
  };

  const handleSendCloudReset = async (member: StaffMember) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await sendPasswordResetEmail(auth, member.email);
      setSuccessMsg(`Enlace de restablecimiento enviado a ${member.email}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo enviar el correo de recuperación.'
      );
    }
  };

  const handleSaveRecoveryPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const next = await updateLocalAdminRecoveryPin(currentUserId, recoveryPinInput);
      onLocalUsersChanged(next);
      setRecoveryPinInput('');
      setSuccessMsg('Código de recuperación de Administrador actualizado.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo guardar el código de recuperación.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden my-auto">
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#1E3A8A] dark:text-[#38BDF8]" />
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Gestión de Usuarios · Solo Administrador
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Usuario: Ventas y Agregar Inventario · Administrador: Control total, editar y eliminar ítems
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto">
          {/* Register New User Form (Admin Only) */}
          <form
            onSubmit={handleRegisterUser}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[#1E3A8A] dark:text-[#38BDF8]">
              <UserPlus className="w-4 h-4" />
              <span>Registrar Nuevo Usuario</span>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold">
                {successMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nombre completo
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ej. Luis Martínez"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="luis@lubrisyrian.com"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Contraseña asignada
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Rol asignado
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as StaffRole)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                >
                  <option value="cashier">Usuario (Ventas y Agregar Inventario)</option>
                  <option value="admin">Administrador (Control Total)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                {busy ? 'Registrando...' : 'Registrar Usuario'}
              </button>
            </div>
          </form>

          {/* Local Admin Recovery PIN setup */}
          {storageMode === 'local' && (
            <form
              onSubmit={handleSaveRecoveryPin}
              className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 space-y-2.5"
            >
              <div className="text-xs font-bold text-[#1E3A8A] dark:text-[#38BDF8]">
                Código de Recuperación del Administrador
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Define un PIN o clave secreta (mín. 4 caracteres) para recuperar tu contraseña de Administrador desde la pantalla de ingreso.
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  minLength={4}
                  maxLength={40}
                  required
                  value={recoveryPinInput}
                  onChange={(e) => setRecoveryPinInput(e.target.value)}
                  placeholder="Nuevo código de recuperación"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-[#1E3A8A] text-[#FACC15] text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Guardar PIN
                </button>
              </div>
            </form>
          )}

          {/* Users List */}
          <div>
            <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2.5">
              Cuentas Registradas ({activeList.length})
            </h4>
            {activeList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No hay otros usuarios registrados todavía.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                {activeList.map((member) => {
                  const isSelf = member.uid === currentUserId;
                  return (
                    <div
                      key={member.uid}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {member.displayName} {isSelf ? '(Sesión actual)' : ''}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {member.email}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleToggleRole(member)}
                          className={`px-2.5 py-1 rounded-md border text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                            member.role === 'admin'
                              ? 'bg-[#1E3A8A] text-[#FACC15] border-[#1E3A8A]'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                          title={isSelf ? 'Tu rol actual' : 'Clic para cambiar rol'}
                        >
                          {member.role === 'admin' ? 'Administrador' : 'Usuario'}
                        </button>

                        {storageMode === 'local' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(member as LocalUserAccount);
                              setNewPassword('');
                            }}
                            className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-[#1E3A8A] dark:hover:text-[#38BDF8] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Cambiar contraseña"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSendCloudReset(member)}
                            className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-[#1E3A8A] dark:hover:text-[#38BDF8] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Enviar correo de recuperación de contraseña"
                          >
                            <Mail className="w-4 h-4" />
                          </button>
                        )}

                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(member)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                            title="Eliminar usuario"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {resetTarget && (
            <form
              onSubmit={handleResetPasswordSubmit}
              className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 space-y-3"
            >
              <div className="text-xs font-bold text-slate-900 dark:text-amber-200">
                Cambiar contraseña para {resetTarget.displayName}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Nueva contraseña (mín. 6 caracteres)"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-lg bg-[#1E3A8A] text-[#FACC15] text-xs font-bold cursor-pointer"
                >
                  Guardar
                </button>
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
