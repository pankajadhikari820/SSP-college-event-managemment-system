import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth } from './firebase';
import { apiFetch } from './api';
import type { ClubWorkspaceSummary, MeResponse } from '../shared/types';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  me: MeResponse | null;
  meError: string | null;
  activeWorkspace: ClubWorkspaceSummary | null;
  setActiveWorkspaceId: (clubId: string | null) => void;
  refreshMe: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<boolean>;
  sendReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [meError, setMeError] = useState<string | null>(null);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);

  const loadMe = useCallback(async (user: User | null): Promise<boolean> => {
    if (!user) {
      setMe(null);
      setMeError(null);
      setActiveWorkspaceId(null);
      return false;
    }
    try {
      const data = await apiFetch<MeResponse>('/api/me');
      setMe(data);
      setMeError(null);
      setActiveWorkspaceId((prev) => {
        if (prev && data.workspaces.some((w) => w.clubId === prev)) return prev;
        return null;
      });
      return true;
    } catch (err) {
      setMe(null);
      setMeError(err instanceof Error ? err.message : 'Unable to load SSP profile');
      return false;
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

  const signIn = useCallback(async (email: string, password: string): Promise<boolean> => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return loadMe(cred.user);
  }, [loadMe]);

  const sendReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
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
        activeWorkspace,
        setActiveWorkspaceId,
        refreshMe,
        signIn,
        sendReset,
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
