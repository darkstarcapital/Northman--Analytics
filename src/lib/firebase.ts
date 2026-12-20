import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { PaperAccount, PaperWatchlist } from '../types/paper';
import { isValidThemePreference, type ThemePreference } from '../utils/theme';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance() {
  if (typeof window === 'undefined') {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}

function clampStr(val: string | null | undefined, maxLen: number): string {
  if (!val) return '';
  return val.trim().slice(0, maxLen);
}

/**
 * Persists or updates the signed-in user's profile in Cloud Firestore (`/users/{uid}`).
 * Preserves immutable `createdAt` on returning logins and adheres strictly to `firebase-blueprint.json`.
 */
export async function syncUserProfileToFirestore(user: User): Promise<void> {
  if (!user.uid || !user.email) return;
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  const safeDisplayName =
    clampStr(user.displayName, 120) || clampStr(user.email.split('@')[0], 120) || 'NorthMan Trader';
  const safeEmail = clampStr(user.email, 254);
  const safePhoto = clampStr(user.photoURL, 512);

  let existingSnap = null;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  try {
    if (!existingSnap || !existingSnap.exists()) {
      await setDoc(userRef, {
        ownerUid: user.uid,
        email: safeEmail,
        displayName: safeDisplayName,
        ...(safePhoto ? { photoURL: safePhoto } : {}),
        accountStatus: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = existingSnap.data();
      await setDoc(userRef, {
        ownerUid: existingData.ownerUid ?? user.uid,
        email: safeEmail,
        displayName: safeDisplayName,
        ...(safePhoto ? { photoURL: safePhoto } : {}),
        accountStatus: existingData.accountStatus ?? 'active',
        createdAt: existingData.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

/**
 * Mirrors an owned Paper Trading account summary under `/users/{uid}/accounts/{accountId}`.
 */
export async function syncAccountSummaryToFirestore(
  uid: string,
  account: PaperAccount
): Promise<void> {
  if (!uid || !account.id) return;
  const path = `users/${uid}/accounts/${account.id}`;
  const ref = doc(db, 'users', uid, 'accounts', account.id);

  let existingSnap = null;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    const existingData = existingSnap?.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      ownerUid: uid,
      accountId: account.id,
      name: clampStr(account.name, 100) || 'Virtual Account',
      accountType: account.accountType === 'CASH' ? 'CASH' : 'MARGIN',
      initialCapital: Math.min(10_000_000, Math.max(1000, Number(account.initialCapital) || 100_000)),
      cashBalance: Number(account.cashBalance) || 0,
      resetCount: Math.max(0, Math.min(10000, Math.trunc(account.resetCount || 0))),
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Mirrors an owned Paper Trading watchlist under `/users/{uid}/watchlists/{watchlistId}`.
 */
export async function syncWatchlistToFirestore(
  uid: string,
  wl: PaperWatchlist
): Promise<void> {
  if (!uid || !wl.id) return;
  const path = `users/${uid}/watchlists/${wl.id}`;
  const ref = doc(db, 'users', uid, 'watchlists', wl.id);

  let existingSnap = null;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const boundedTickers = wl.tickers
    .slice(0, 50)
    .map((t) => clampStr(t, 16))
    .filter(Boolean);

  try {
    const existingData = existingSnap?.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      ownerUid: uid,
      accountId: wl.accountId,
      name: clampStr(wl.name, 80) || 'Watchlist',
      tickers: boundedTickers,
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Reads the signed-in user's persisted global appearance theme from `/users/{uid}/appearance/theme`.
 */
export async function getUserAppearanceTheme(uid: string): Promise<ThemePreference | null> {
  if (!uid) return null;
  const path = `users/${uid}/appearance/theme`;
  const ref = doc(db, 'users', uid, 'appearance', 'theme');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const theme = snap.data()?.theme;
    return isValidThemePreference(theme) ? theme : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Persists the signed-in user's global appearance theme under `/users/{uid}/appearance/theme`.
 */
export async function syncUserAppearanceTheme(
  uid: string,
  theme: ThemePreference
): Promise<void> {
  if (!uid || !isValidThemePreference(theme)) return;
  const path = `users/${uid}/appearance/theme`;
  const ref = doc(db, 'users', uid, 'appearance', 'theme');

  let existingSnap = null;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    const existingData = existingSnap?.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      ownerUid: uid,
      theme,
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Deletes all Firestore subcollections and the root `/users/{uid}` document on account deletion.
 */
export async function deleteUserFirestoreRecords(uid: string): Promise<void> {
  if (!uid) return;
  const subcollections = ['accounts', 'watchlists', 'prefs', 'appearance'] as const;

  for (const sub of subcollections) {
    const subPath = `users/${uid}/${sub}`;
    try {
      const q = query(
        collection(db, 'users', uid, sub),
        where('ownerUid', '==', uid),
        limit(50)
      );
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, subPath);
    }
  }

  const userPath = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }
}
