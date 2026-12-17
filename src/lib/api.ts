import { handleClientApiRequest } from '../services/clientRouter';
import { ServiceError } from '../services/helpers';

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: unknown;

  constructor(message: string, status: number, code?: string, data?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {},
): Promise<T> {
  try {
    return await handleClientApiRequest<T>(path, {
      method: options.method ?? 'GET',
      body: options.body,
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof ServiceError) {
      throw new ApiError(err.message, err.status, err.code, err.data);
    }
    const rawMsg = err instanceof Error ? err.message : 'Request failed';
    // Surface human-readable permission or Firestore error messages cleanly
    if (rawMsg.startsWith('{') && rawMsg.includes('"operationType"')) {
      try {
        const parsed = JSON.parse(rawMsg) as { error?: string };
        throw new ApiError(parsed.error || 'Firestore permission denied.', 403, 'FIRESTORE_ERROR');
      } catch (e) {
        if (e instanceof ApiError) throw e;
      }
    }
    throw new ApiError(rawMsg, 400);
  }
}
