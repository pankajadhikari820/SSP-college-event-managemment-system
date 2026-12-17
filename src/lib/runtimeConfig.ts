import { databaseId, firebaseConfig } from './firebase';

export interface RuntimeFirebaseConfig {
  projectId: string;
  databaseId: string;
  serverProjectId: string;
  serverDatabaseId: string;
  aligned: boolean;
  mismatchReasons: string[];
  adminEmail: string | null;
}

let cachedRuntimeConfig: RuntimeFirebaseConfig | null = null;

function buildFallbackRuntimeConfig(): RuntimeFirebaseConfig {
  const buildAdminEmail = (import.meta.env?.VITE_ADMIN_EMAIL ?? '').trim().toLowerCase();
  const projectId = firebaseConfig.projectId;
  const dbId = databaseId || '(default)';
  return {
    projectId,
    databaseId: dbId,
    serverProjectId: projectId,
    serverDatabaseId: dbId,
    aligned: true,
    mismatchReasons: [],
    adminEmail: buildAdminEmail || null,
  };
}

export function resetRuntimeConfigCache(): void {
  cachedRuntimeConfig = null;
}

export async function getRuntimeFirebaseConfig(): Promise<RuntimeFirebaseConfig> {
  if (cachedRuntimeConfig) return cachedRuntimeConfig;

  const fallback = buildFallbackRuntimeConfig();
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    cachedRuntimeConfig = fallback;
    return fallback;
  }

  try {
    const res = await window.fetch('/api/runtime-config', { method: 'GET' });
    if (res.ok) {
      const data = (await res.json()) as Partial<RuntimeFirebaseConfig>;
      const merged: RuntimeFirebaseConfig = {
        projectId: data.projectId || fallback.projectId,
        databaseId: data.databaseId || fallback.databaseId,
        serverProjectId: data.serverProjectId || fallback.serverProjectId,
        serverDatabaseId: data.serverDatabaseId || fallback.serverDatabaseId,
        aligned: data.aligned ?? true,
        mismatchReasons: Array.isArray(data.mismatchReasons) ? data.mismatchReasons : [],
        adminEmail: (data.adminEmail || fallback.adminEmail || '').trim().toLowerCase() || null,
      };
      cachedRuntimeConfig = merged;
      return merged;
    }
  } catch {
    // Running on static host without Express backend; fall back to Vite bundle config
  }

  cachedRuntimeConfig = fallback;
  return fallback;
}

export async function reportAuthDiagnostic(payload: {
  event: string;
  projectId: string;
  databaseId: string;
  uid: string;
  email: string;
  code: string;
  missingFields: string[];
  reason: string;
}): Promise<void> {
  if (payload.code === 'ADMIN_PROFILE_REPAIRED') {
    console.warn('[SSP Auth Profile Repair]', JSON.stringify(payload));
  } else {
    console.error('[SSP Auth Profile Failure]', JSON.stringify(payload));
  }

  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return;
  }
  try {
    await window.fetch('/api/auth/diagnostic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-fatal on static hosts
  }
}
