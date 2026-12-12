import React, { useState } from 'react';
import {
  deleteDoc,
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { Check, Shield, Trash2, UserCheck, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { AccessRequest, StaffMember, StaffRole } from '../types';
import { BOOTSTRAPPED_ADMIN_EMAIL, sanitizeString } from '../types';

interface StaffModalProps {
  open: boolean;
  onClose: () => void;
  staff: StaffMember[];
  accessRequests: AccessRequest[];
}

export const StaffModal: React.FC<StaffModalProps> = ({
  open,
  onClose,
  staff,
  accessRequests,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!open) return null;

  const pendingRequests = accessRequests.filter((r) => r.status === 'pending');

  const handleApproveRequest = async (req: AccessRequest, role: StaffRole) => {
    setBusyId(req.uid);
    try {
      await runTransaction(db, async (tx) => {
        tx.set(doc(db, 'staff', req.uid), {
          uid: req.uid,
          displayName: sanitizeString(req.displayName, 100),
          email: sanitizeString(req.email, 160),
          role,
          createdAt: serverTimestamp(),
        });
        tx.update(doc(db, 'accessRequests', req.uid), {
          status: 'approved',
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `staff/${req.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectRequest = async (req: AccessRequest) => {
    setBusyId(req.uid);
    try {
      await updateDoc(doc(db, 'accessRequests', req.uid), {
        status: 'rejected',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `accessRequests/${req.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRole = async (member: StaffMember) => {
    setBusyId(member.uid);
    const nextRole: StaffRole = member.role === 'admin' ? 'cashier' : 'admin';
    try {
      await updateDoc(doc(db, 'staff', member.uid), {
        displayName: member.displayName,
        role: nextRole,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `staff/${member.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveStaff = async (member: StaffMember) => {
    setBusyId(member.uid);
    try {
      await deleteDoc(doc(db, 'staff', member.uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `staff/${member.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden my-auto">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#1E3A8A]" />
            <h3 className="text-base font-bold text-slate-900">
              Personal Autorizado · LUBRI SYRIAN
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Owner Info */}
          <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#1E3A8A]">Propietario Principal</div>
              <div className="text-sm font-semibold text-slate-900">
                {BOOTSTRAPPED_ADMIN_EMAIL}
              </div>
            </div>
            <span className="text-xs font-bold text-[#1E3A8A]">Admin Total</span>
          </div>

          {/* Pending Requests */}
          <div>
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2.5">
              Solicitudes Pendientes ({pendingRequests.length})
            </h4>
            {pendingRequests.length === 0 ? (
              <p className="text-xs text-slate-500">
                No hay solicitudes pendientes. Cuando un cajero inicie sesión por primera vez, podrá solicitar acceso aquí.
              </p>
            ) : (
              <div className="space-y-2">
                {pendingRequests.map((req) => (
                  <div
                    key={req.uid}
                    className="p-3 rounded-xl border border-amber-200 bg-amber-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900">{req.displayName}</div>
                      <div className="text-xs text-slate-600">{req.email}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === req.uid}
                        onClick={() => handleApproveRequest(req, 'cashier')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Cajero
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.uid}
                        onClick={() => handleApproveRequest(req, 'admin')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FACC15] text-slate-900 text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Admin
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.uid}
                        onClick={() => handleRejectRequest(req)}
                        className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                      >
                        Rechazar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Staff */}
          <div>
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2.5">
              Cajeros y Administradores Activos ({staff.length})
            </h4>
            {staff.length === 0 ? (
              <p className="text-xs text-slate-500">
                Aún no has agregado otros miembros al equipo.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {staff.map((member) => (
                  <div
                    key={member.uid}
                    className="p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {member.displayName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{member.email}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === member.uid}
                        onClick={() => handleToggleRole(member)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {member.role === 'admin' ? 'Admin' : 'Cajero'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === member.uid}
                        onClick={() => handleRemoveStaff(member)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Revocar acceso"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
