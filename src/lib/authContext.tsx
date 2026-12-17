import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import { auth, DEFAULT_INITIAL_PASSWORD } from './firebase';
import { ApiError, apiFetch } from './api';
import { isBootstrapInProgress } from '../services/clientRouter';
import { requiresFirstLoginPasswordSetup } from '../services/helpers';
import type { ClubWorkspaceSummary, MeResponse } from '../shared/types';

const FIRST_LOGIN_AUTH_DONE_PREFIX = 'ssp_first_login_auth_done_';

function getAuthDoneStorageKey(uid: string): string {
  return `${FIRST_LOGIN_AUTH_DONE_PREFIX}${uid}`;
}

function readAuthPasswordDoneFlag(uid: string | null | undefined): boolean {
  if (!uid || typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(getAuthDoneStorageKey(uid)) === '1';
  } catch {
    return false;
  }
}

function writeAuthPasswordDoneFlag(uid: string, done: boolean): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    if (done) {
      window.sessionStorage.setItem(getAuthDoneStorageKey(uid), '1');
    } else {
      window.sessionStorage.removeItem(getAuthDoneStorageKey(uid));
    }
  } catch {
    // ignore storage errors
  }
}

export interface SignInResult {
  ok: boolean;
  requiresPasswordSetup: boolean;
}

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  me: MeResponse | null;
  meError: string | null;
  firstLoginAuthPasswordUpdated: boolean;
  activeWorkspace: ClubWorkspaceSummary | null;
  setActiveWorkspaceId: (clubId: string | null) => void;
  refreshMe: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  sendReset: (email: string) => Promise<void>;
  changeFirstLoginPassword: (newPassword: string, currentPassword?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [meError, setMeError] = useState<string | null>(null);
  const [firstLoginAuthPasswordUpdated, setFirstLoginAuthPasswordUpdated] = useState(false);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const preservedDeletedErrorRef = useRef<string | null>(null);

  const loadMe = useCallback(async (user: User | null): Promise<MeResponse | null> => {
    if (!user) {
      setMe(null);
      setMeError(preservedDeletedErrorRef.current);
      setFirstLoginAuthPasswordUpdated(false);
      setActiveWorkspaceId(null);
      return null;
    }
    setFirstLoginAuthPasswordUpdated(readAuthPasswordDoneFlag(user.uid));
    try {
      const data = await apiFetch<MeResponse>('/api/me');
      preservedDeletedErrorRef.current = null;
      if (!requiresFirstLoginPasswordSetup(data.profile)) {
        writeAuthPasswordDoneFlag(user.uid, false);
        setFirstLoginAuthPasswordUpdated(false);
      }
      setMe(data);
      setMeError(null);
      setActiveWorkspaceId((prev) => {
        if (prev && data.workspaces.some((w) => w.clubId === prev)) return prev;
        return null;
      });
      return data;
    } catch (err) {
      const code =
        err instanceof ApiError
          ? err.code
          : (err as { code?: string } | null)?.code;
      if ((code === 'PROFILE_MISSING' || code === 'ACCOUNT_DELETED') && !isBootstrapInProgress()) {
        const deletedMessage = 'This account has been deleted';
        preservedDeletedErrorRef.current = deletedMessage;
        setMe(null);
        setFirebaseUser(null);
        setFirstLoginAuthPasswordUpdated(false);
        setActiveWorkspaceId(null);
        setMeError(deletedMessage);
        await firebaseSignOut(auth).catch(() => undefined);
        return null;
      }
      setMe(null);
      setMeError(err instanceof Error ? err.message : 'Unable to load SSP profile');
      return null;
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      await loadMe(user);
      setAuthReady(true);
    });
    return unsub;
  }, [loadMe]);

  const refreshMe = useCallback(async () => {
    await loadMe(auth.currentUser);
  }, [loadMe]);

  const signIn = useCallback(async (email: string, password: string): Promise<SignInResult> => {
    preservedDeletedErrorRef.current = null;
    setMeError(null);
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const loaded = await loadMe(cred.user);
    return {
      ok: Boolean(loaded),
      requiresPasswordSetup: requiresFirstLoginPasswordSetup(loaded?.profile),
    };
  }, [loadMe]);

  const sendReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const changeFirstLoginPassword = useCallback(
    async (newPassword: string, currentPassword?: string) => {
      const user = auth.currentUser;
      if (!user) {
        throw new Error('Your session expired. Please sign in again.');
      }

      const authAlreadyUpdated =
        readAuthPasswordDoneFlag(user.uid) || firstLoginAuthPasswordUpdated;

      if (!authAlreadyUpdated) {
        const trimmed = newPassword.trim();
        if (trimmed.length < 8) {
          throw new Error('New password must be at least 8 characters long.');
        }
        if (trimmed === DEFAULT_INITIAL_PASSWORD) {
          throw new Error(`New password cannot be "${DEFAULT_INITIAL_PASSWORD}".`);
        }

        try {
          await updatePassword(user, trimmed);
        } catch (err) {
          const code = (err as { code?: string } | null)?.code ?? '';
          const msg = err instanceof Error ? err.message : String(err);
          if (
            code === 'auth/requires-recent-login' ||
            msg.includes('auth/requires-recent-login')
          ) {
            if (user.email && currentPassword) {
              const cred = EmailAuthProvider.credential(user.email, currentPassword);
              await reauthenticateWithCredential(user, cred);
              await updatePassword(user, trimmed);
            } else {
              const reauthErr = new Error(
                'Please enter your current password to verify your identity before updating your password.',
              ) as Error & { code?: string };
              reauthErr.code = 'REAUTH_REQUIRED';
              throw reauthErr;
            }
          } else {
            throw err;
          }
        }

        writeAuthPasswordDoneFlag(user.uid, true);
        setFirstLoginAuthPasswordUpdated(true);
      }

      await apiFetch('/api/auth/complete-password-change', { method: 'POST' });
      writeAuthPasswordDoneFlag(user.uid, false);
      setFirstLoginAuthPasswordUpdated(false);
      preservedDeletedErrorRef.current = null;
      await firebaseSignOut(auth).catch(() => undefined);
      setMe(null);
      setFirebaseUser(null);
      setMeError(null);
      setActiveWorkspaceId(null);
    },
    [firstLoginAuthPasswordUpdated],
  );

  const signOut = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (uid) writeAuthPasswordDoneFlag(uid, false);
    preservedDeletedErrorRef.current = null;
    await firebaseSignOut(auth);
    setFirstLoginAuthPasswordUpdated(false);
    setMe(null);
    setMeError(null);
    setActiveWorkspaceId(null);
  }, []);

  const activeWorkspace =
    me?.workspaces.find((w) => w.clubId === activeWorkspaceId) ?? null;

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        me,
        meError,
        firstLoginAuthPasswordUpdated,
        activeWorkspace,
        setActiveWorkspaceId,
        refreshMe,
        signIn,
        sendReset,
        changeFirstLoginPassword,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
