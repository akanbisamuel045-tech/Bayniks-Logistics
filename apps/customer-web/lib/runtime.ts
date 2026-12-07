export interface StoredCustomerUser {
  id?: string;
  _id?: string;
  fullName?: string;
  phone?: string;
  email?: string;
  role?: string;
  isVerified?: boolean;
}

/** True only inside automated Vitest unit test runs. */
export function isUnitTestEnv(): boolean {
  return (
    typeof process !== 'undefined' &&
    Boolean(process.env.VITEST || process.env.NODE_ENV === 'test')
  );
}

/** True when global fetch is replaced with a mock function in Vitest. */
export function isFetchMocked(): boolean {
  return (
    typeof globalThis.fetch === 'function' &&
    typeof (globalThis.fetch as unknown as { mock?: unknown }).mock !== 'undefined'
  );
}

export function getStoredAuth(): { token: string | null; user: StoredCustomerUser | null } {
  if (typeof window === 'undefined') return { token: null, user: null };
  try {
    const token = localStorage.getItem('auth_token');
    const rawUser = localStorage.getItem('bayniks_user');
    const user = rawUser ? (JSON.parse(rawUser) as StoredCustomerUser) : null;
    return { token, user };
  } catch {
    return { token: null, user: null };
  }
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem('bayniks_refresh_token');
  } catch {
    return null;
  }
}

export function saveStoredAuth(
  token: string,
  user?: StoredCustomerUser | null,
  refreshToken?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('auth_token', token);
    if (user) {
      localStorage.setItem('bayniks_user', JSON.stringify(user));
    }
    if (refreshToken) {
      localStorage.setItem('bayniks_refresh_token', refreshToken);
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

export function clearStoredAuth(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('bayniks_user');
    localStorage.removeItem('bayniks_refresh_token');
  } catch {
    // Ignore
  }
}

export async function refreshCustomerSession(): Promise<string | null> {
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

  try {
    const res = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        clearStoredAuth();
      }
      return null;
    }
    const data = await res.json().catch(() => ({}));
    if (data.accessToken) {
      saveStoredAuth(data.accessToken, data.user ?? undefined, data.refreshToken ?? refreshToken);
      return data.accessToken as string;
    }
    return null;
  } catch {
    return null;
  }
}

export async function logoutCustomerSession(): Promise<void> {
  const refreshToken = getStoredRefreshToken();
  clearStoredAuth();
  if (!refreshToken) return;
  try {
    await fetch('/api/v1/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    // Network unreachable — local storage already cleared
  }
}

export function resolveApiOrigin(): string {
  if (typeof window === 'undefined') {
    return process.env.NEXT_PUBLIC_API_ORIGIN || 'http://127.0.0.1:4000';
  }
  return (
    process.env.NEXT_PUBLIC_API_ORIGIN ||
    `${window.location.protocol}//${window.location.hostname}:4000`
  );
}
