import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  authenticateLocalUser,
  deleteLocalUser,
  hasLocalAdmin,
  hashPassword,
  loadLocalUsers,
  recoverLocalAdminPassword,
  resetLocalUserPassword,
  setSavedLocalSessionUid,
  updateLocalAdminRecoveryPin,
  updateLocalUserRole,
  upsertLocalUserCache,
} from './localStore';
import type { LocalUserAccount, StaffMember, StaffRole } from '../types';
import { makeLocalTimestamp, sanitizeString, STORE_RIF } from '../types';

function makeStaffUid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `usr-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function toLocalCacheAccount(member: StaffMember): LocalUserAccount | null {
  if (!member.passwordHash) return null;
  return {
    uid: member.uid,
    displayName: member.displayName,
    email: member.email.toLowerCase(),
    role: member.role,
    passwordHash: member.passwordHash,
    ...(member.recoveryPinHash ? { recoveryPinHash: member.recoveryPinHash } : {}),
    createdAt: member.createdAt || makeLocalTimestamp(),
  };
}

/**
 * Syncs any legacy local-only staff accounts (created before v1.01.1) up into Cloud Firestore
 * so they become accessible across PC and Mobile devices.
 */
async function syncLegacyLocalStaffToCloud(): Promise<void> {
  const localUsers = loadLocalUsers();
  if (localUsers.length === 0) return;

  try {
    const snap = await getDocs(query(collection(db, 'staff'), limit(100)));
    const cloudEmails = new Set(
      snap.docs.map((d) => String((d.data() as StaffMember).email || '').toLowerCase())
    );
    const cloudUids = new Set(snap.docs.map((d) => d.id));

    for (const localAcc of localUsers) {
      const cleanEmail = localAcc.email.trim().toLowerCase();
      if (!cloudEmails.has(cleanEmail) && !cloudUids.has(localAcc.uid)) {
        await setDoc(doc(db, 'staff', localAcc.uid), {
          uid: localAcc.uid,
          displayName: sanitizeString(localAcc.displayName, 100),
          email: sanitizeString(cleanEmail, 160),
          role: localAcc.role,
          passwordHash: localAcc.passwordHash,
          ...(localAcc.recoveryPinHash ? { recoveryPinHash: localAcc.recoveryPinHash } : {}),
          createdAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Ignore sync errors if offline
  }
}

export async function checkHasAnyAdmin(): Promise<boolean> {
  try {
    const snap = await getDocs(
      query(collection(db, 'staff'), where('role', '==', 'admin'), limit(1))
    );
    if (!snap.empty) return true;
  } catch {
    // Fall back to local cache if offline
  }
  return hasLocalAdmin();
}

export async function fetchStaffByUid(uid: string): Promise<StaffMember | null> {
  try {
    const snap = await getDoc(doc(db, 'staff', uid));
    if (snap.exists()) {
      const member = snap.data() as StaffMember;
      const cache = toLocalCacheAccount(member);
      if (cache) upsertLocalUserCache(cache);
      return member;
    }
  } catch {
    // Fall back to local cache if offline
  }
  const local = loadLocalUsers().find((u) => u.uid === uid);
  return local || null;
}

export async function registerStaffAccount(params: {
  displayName: string;
  email: string;
  password: string;
  role: StaffRole;
  recoveryPin?: string;
}): Promise<StaffMember> {
  const cleanEmail = sanitizeString(params.email.trim().toLowerCase(), 160);
  const cleanName = sanitizeString(params.displayName.trim(), 100);
  if (!cleanEmail || !cleanName || params.password.length < 6) {
    throw new Error('Completa nombre, correo válido y contraseña de al menos 6 caracteres.');
  }

  // Check duplicate in Cloud Firestore
  const existingSnap = await getDocs(
    query(collection(db, 'staff'), where('email', '==', cleanEmail), limit(1))
  );
  if (!existingSnap.empty) {
    throw new Error('Ya existe un usuario registrado con ese correo electrónico.');
  }

  const uid = makeStaffUid();
  const passwordHash = await hashPassword(params.password);
  const cleanPin = params.recoveryPin ? params.recoveryPin.trim() : '';
  const recoveryPinHash = cleanPin ? await hashPassword(cleanPin) : undefined;

  await setDoc(doc(db, 'staff', uid), {
    uid,
    displayName: cleanName,
    email: cleanEmail,
    role: params.role,
    passwordHash,
    ...(recoveryPinHash ? { recoveryPinHash } : {}),
    createdAt: serverTimestamp(),
  });

  const created: LocalUserAccount = {
    uid,
    displayName: cleanName,
    email: cleanEmail,
    role: params.role,
    passwordHash,
    ...(recoveryPinHash ? { recoveryPinHash } : {}),
    createdAt: makeLocalTimestamp(),
  };
  upsertLocalUserCache(created);
  return created;
}

export async function authenticateStaffAccount(
  email: string,
  password: string
): Promise<StaffMember | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) return null;

  const passwordHash = await hashPassword(password);

  try {
    // 1. Check Cloud Firestore first (supports PC + Mobile shared accounts)
    const snap = await getDocs(
      query(collection(db, 'staff'), where('email', '==', cleanEmail), limit(5))
    );

    for (const docSnap of snap.docs) {
      const member = docSnap.data() as StaffMember;
      if (member.passwordHash && member.passwordHash === passwordHash) {
        setSavedLocalSessionUid(member.uid);
        const cache = toLocalCacheAccount(member);
        if (cache) upsertLocalUserCache(cache);
        return member;
      }
    }

    // Fallback check in case email in Firestore had mixed casing
    if (snap.empty) {
      const allSnap = await getDocs(query(collection(db, 'staff'), limit(100)));
      for (const docSnap of allSnap.docs) {
        const member = docSnap.data() as StaffMember;
        if (
          member.email.trim().toLowerCase() === cleanEmail &&
          member.passwordHash === passwordHash
        ) {
          setSavedLocalSessionUid(member.uid);
          const cache = toLocalCacheAccount(member);
          if (cache) upsertLocalUserCache(cache);
          return member;
        }
      }
    }

    // 2. If user existed only in legacy localStorage on this PC, migrate them to Cloud automatically
    const legacyMatch = await authenticateLocalUser(cleanEmail, password);
    if (legacyMatch) {
      await syncLegacyLocalStaffToCloud();
      setSavedLocalSessionUid(legacyMatch.uid);
      return legacyMatch;
    }

    return null;
  } catch {
    // Offline fallback
    const localMatch = await authenticateLocalUser(cleanEmail, password);
    if (localMatch) {
      setSavedLocalSessionUid(localMatch.uid);
      return localMatch;
    }
    return null;
  }
}

export async function findCloudAdminByEmail(email: string): Promise<StaffMember | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return null;

  try {
    const snap = await getDocs(
      query(collection(db, 'staff'), where('email', '==', cleanEmail), limit(5))
    );
    for (const d of snap.docs) {
      const member = d.data() as StaffMember;
      if (member.role === 'admin') return member;
    }
  } catch {
    // Fallback to local cache
  }

  return (
    loadLocalUsers().find(
      (u) => u.role === 'admin' && u.email.toLowerCase() === cleanEmail
    ) || null
  );
}

export async function recoverCloudAdminPassword(params: {
  email: string;
  verificationKey: string;
  newPassword: string;
}): Promise<StaffMember> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanKey = params.verificationKey.trim();
  if (!cleanEmail || !cleanKey) {
    throw new Error('Ingresa el correo del Administrador y el código de verificación.');
  }
  if (params.newPassword.length < 6) {
    throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
  }

  const admin = await findCloudAdminByEmail(cleanEmail);
  if (!admin) {
    throw new Error('No se encontró una cuenta de Administrador registrada con ese correo.');
  }

  if (admin.recoveryPinHash) {
    const providedHash = await hashPassword(cleanKey);
    if (providedHash !== admin.recoveryPinHash) {
      throw new Error('El código de recuperación del Administrador es incorrecto.');
    }
  } else {
    const normProvided = cleanKey.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const normRif = STORE_RIF.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (normProvided !== normRif) {
      throw new Error('Verifica el RIF oficial del negocio (J-29768741-6) para continuar.');
    }
  }

  const nextPasswordHash = await hashPassword(params.newPassword);
  try {
    await updateDoc(doc(db, 'staff', admin.uid), {
      passwordHash: nextPasswordHash,
    });
  } catch {
    await recoverLocalAdminPassword(params);
  }

  const updated: LocalUserAccount = {
    uid: admin.uid,
    displayName: admin.displayName,
    email: admin.email,
    role: admin.role,
    passwordHash: nextPasswordHash,
    ...(admin.recoveryPinHash ? { recoveryPinHash: admin.recoveryPinHash } : {}),
    createdAt: admin.createdAt || makeLocalTimestamp(),
  };
  upsertLocalUserCache(updated);
  return updated;
}

export async function updateCloudStaffRole(uid: string, role: StaffRole): Promise<void> {
  await updateDoc(doc(db, 'staff', uid), { role });
  updateLocalUserRole(uid, role);
}

export async function resetCloudStaffPassword(uid: string, newPassword: string): Promise<void> {
  if (newPassword.length < 6) {
    throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
  }
  const passwordHash = await hashPassword(newPassword);
  await updateDoc(doc(db, 'staff', uid), { passwordHash });
  await resetLocalUserPassword(uid, newPassword);
}

export async function updateCloudAdminRecoveryPin(uid: string, pin: string): Promise<void> {
  const cleanPin = pin.trim();
  if (cleanPin.length < 4) {
    throw new Error('El código de recuperación debe tener al menos 4 caracteres.');
  }
  const recoveryPinHash = await hashPassword(cleanPin);
  await updateDoc(doc(db, 'staff', uid), { recoveryPinHash });
  await updateLocalAdminRecoveryPin(uid, cleanPin);
}

export async function deleteCloudStaffMember(uid: string): Promise<void> {
  await deleteDoc(doc(db, 'staff', uid));
  deleteLocalUser(uid);
}
