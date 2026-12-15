import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  auth,
  deleteUserFirestoreRecords,
  googleProvider,
  syncUserProfileToFirestore,
} from '../lib/firebase';

export interface AuthUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
}

interface AuthContextValue {
  user: AuthUserProfile | null;
  firebaseUser: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  deleteAccountAndData: () => Promise<{ ok: boolean; error?: string }>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toProfile(u: User): AuthUserProfile {
  return {
    uid: u.uid,
    displayName: u.displayName || u.email?.split('@')[0] || 'NorthMan Trader',
    email: u.email || '',
    photoURL: u.photoURL || null,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setFirebaseUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        try {
          await syncUserProfileToFirestore(nextUser);
          const token = await nextUser.getIdToken();
          await fetch('/api/paper/auth/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({}),
          });
        } catch (err) {
          console.error('Failed to sync authenticated user profile:', err);
        }
      }
    });
    return () => unsub();
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Sign-in was cancelled before completion. Click Continue with Google to try again.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Your browser blocked the Google sign-in window. Allow popups for this site and retry.');
      } else {
        setAuthError((err as Error).message || 'Unable to sign in with Google right now.');
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    try {
      window.localStorage.removeItem('northman_paper_active_account_id');
    } catch {
      // Ignore storage error
    }
    await signOut(auth);
  }, []);

  const getIdToken = useCallback(
    async (forceRefresh = false) => {
      const current = auth.currentUser ?? firebaseUser;
      if (!current) return null;
      try {
        return await current.getIdToken(forceRefresh);
      } catch {
        return null;
      }
    },
    [firebaseUser]
  );

  const deleteAccountAndData = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const current = auth.currentUser ?? firebaseUser;
    if (!current) return { ok: false, error: 'Not signed in.' };

    try {
      const token = await current.getIdToken(true);
      const res = await fetch('/api/paper/profile', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        return { ok: false, error: body.error ?? 'Failed to remove Paper Trading records.' };
      }

      await deleteUserFirestoreRecords(current.uid);

      try {
        window.localStorage.removeItem('northman_paper_active_account_id');
      } catch {
        // Ignore
      }

      // Sign out cleanly after deleting Firestore & server data (avoids requires-recent-login traps on Auth delete)
      await signOut(auth);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message || 'Account deletion failed.' };
    }
  }, [firebaseUser]);

  const user = useMemo(() => (firebaseUser ? toProfile(firebaseUser) : null), [firebaseUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      firebaseUser,
      authReady,
      signingIn,
      authError,
      clearAuthError,
      signInWithGoogle,
      logout,
      deleteAccountAndData,
      getIdToken,
    }),
    [
      user,
      firebaseUser,
      authReady,
      signingIn,
      authError,
      clearAuthError,
      signInWithGoogle,
      logout,
      deleteAccountAndData,
      getIdToken,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
