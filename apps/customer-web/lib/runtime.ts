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

export const ADMIN_STAFF_ROLES = [
  'admin',
  'fleet_owner',
  'dispatcher',
  'finance_officer',
  'support_agent',
] as const;

const ADMIN_TOKEN_KEY = 'bayniks_admin_auth_token';
const ADMIN_USER_KEY = 'bayniks_admin_user';
const ADMIN_REFRESH_KEY = 'bayniks_admin_refresh_token';

export function getStoredAdminAuth(): { token: string | null; user: StoredCustomerUser | null } {
  if (typeof window === 'undefined') return { token: null, user: null };
  try {
    const adminToken = localStorage.getItem(ADMIN_TOKEN_KEY);
    const rawAdminUser = localStorage.getItem(ADMIN_USER_KEY);
    const adminUser = rawAdminUser ? (JSON.parse(rawAdminUser) as StoredCustomerUser) : null;
    if (adminToken) {
      return { token: adminToken, user: adminUser };
    }

    const legacyToken = localStorage.getItem('auth_token');
    const rawLegacyUser = localStorage.getItem('bayniks_user');
    const legacyUser = rawLegacyUser ? (JSON.parse(rawLegacyUser) as StoredCustomerUser) : null;
    if (
      legacyToken &&
      (!legacyUser?.role ||
        ADMIN_STAFF_ROLES.includes(legacyUser.role as (typeof ADMIN_STAFF_ROLES)[number]))
    ) {
      return { token: legacyToken, user: legacyUser };
    }
    return { token: null, user: null };
  } catch {
    return { token: null, user: null };
  }
}

export function getStoredAdminRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(ADMIN_REFRESH_KEY) || localStorage.getItem('bayniks_refresh_token');
  } catch {
    return null;
  }
}

export function saveStoredAdminAuth(
  token: string,
  user?: StoredCustomerUser | null,
  refreshToken?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ADMIN_TOKEN_KEY, token);
    if (user) {
      localStorage.setItem(ADMIN_USER_KEY, JSON.stringify(user));
    }
    if (refreshToken) {
      localStorage.setItem(ADMIN_REFRESH_KEY, refreshToken);
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

export function clearStoredAdminAuth(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    localStorage.removeItem(ADMIN_USER_KEY);
    localStorage.removeItem(ADMIN_REFRESH_KEY);
    const rawLegacyUser = localStorage.getItem('bayniks_user');
    const legacyUser = rawLegacyUser ? (JSON.parse(rawLegacyUser) as StoredCustomerUser) : null;
    if (
      legacyUser?.role &&
      ADMIN_STAFF_ROLES.includes(legacyUser.role as (typeof ADMIN_STAFF_ROLES)[number])
    ) {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('bayniks_user');
      localStorage.removeItem('bayniks_refresh_token');
    }
  } catch {
    // Ignore
  }
}

let customerRefreshInstalled = false;
let customerRefreshInFlight: Promise<string | null> | null = null;
let adminRefreshInFlight: Promise<string | null> | null = null;

export async function refreshCustomerSession(rawFetch?: typeof fetch): Promise<string | null> {
  if (customerRefreshInFlight) return customerRefreshInFlight;

  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

  const fetcher = rawFetch || fetch;
  customerRefreshInFlight = (async () => {
    try {
      const origin = resolveApiOrigin();
      const res = await fetcher(`${origin}/api/v1/auth/refresh`, {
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
  })();

  try {
    return await customerRefreshInFlight;
  } finally {
    customerRefreshInFlight = null;
  }
}

export async function refreshAdminSession(rawFetch?: typeof fetch): Promise<string | null> {
  if (adminRefreshInFlight) return adminRefreshInFlight;

  const refreshToken = getStoredAdminRefreshToken();
  if (!refreshToken) return null;

  const fetcher = rawFetch || fetch;
  adminRefreshInFlight = (async () => {
    try {
      const origin = resolveApiOrigin();
      const res = await fetcher(`${origin}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          clearStoredAdminAuth();
        }
        return null;
      }
      const data = await res.json().catch(() => ({}));
      if (data.accessToken) {
        const hadDedicatedAdmin = Boolean(localStorage.getItem(ADMIN_TOKEN_KEY));
        saveStoredAdminAuth(data.accessToken, data.user ?? undefined, data.refreshToken ?? refreshToken);
        if (!hadDedicatedAdmin && localStorage.getItem('auth_token')) {
          saveStoredAuth(data.accessToken, data.user ?? undefined, data.refreshToken ?? refreshToken);
        }
        return data.accessToken as string;
      }
      return null;
    } catch {
      return null;
    }
  })();

  try {
    return await adminRefreshInFlight;
  } finally {
    adminRefreshInFlight = null;
  }
}

/**
 * Wraps window.fetch so any authenticated API request returning 401 (expired 15m access token)
 * silently exchanges the stored refresh token once and retries with the fresh access token.
 */
export function installCustomerAuthRefresh(): void {
  if (customerRefreshInstalled || typeof window === 'undefined') return;
  customerRefreshInstalled = true;

  const rawFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await rawFetch(input, init);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const isAdminRequest = url.includes('/api/v1/admin/');

    if (response.status === 403 && !isAdminRequest) {
      try {
        const cloned = response.clone();
        const errBody = await cloned.json().catch(() => null);
        if (errBody?.code === 'ACCOUNT_SUSPENDED') {
          clearStoredAuth();
        }
      } catch {
        // Ignore parse failure
      }
      return response;
    }

    if (response.status !== 401) return response;
    if (url.includes('/api/v1/auth/')) return response;

    const headers = new Headers(
      init?.headers || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined)
    );
    const authHeader = headers.get('Authorization');
    const usedToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!usedToken) return response;

    if (isAdminRequest) {
      const currentAdminToken = getStoredAdminAuth().token;
      let newAdminToken =
        currentAdminToken && currentAdminToken !== usedToken ? currentAdminToken : null;
      if (!newAdminToken) {
        newAdminToken = await refreshAdminSession(rawFetch);
      }
      if (!newAdminToken) {
        clearStoredAdminAuth();
        return response;
      }
      headers.set('Authorization', `Bearer ${newAdminToken}`);
      return rawFetch(input, { ...init, headers });
    }

    const currentToken = getStoredAuth().token;
    let newToken = currentToken && currentToken !== usedToken ? currentToken : null;
    if (!newToken) {
      newToken = await refreshCustomerSession(rawFetch);
    }

    if (!newToken) {
      clearStoredAuth();
      return response;
    }

    headers.set('Authorization', `Bearer ${newToken}`);
    return rawFetch(input, { ...init, headers });
  };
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
  const configured = (process.env.NEXT_PUBLIC_API_ORIGIN || '').trim().replace(/\/+$/, '');
  if (configured) return configured;

  if (typeof window === 'undefined') {
    return 'http://127.0.0.1:4000';
  }

  const host = window.location.hostname || '';
  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);

  if (isLocalHost) {
    return `${window.location.protocol}//${host}:4000`;
  }

  return 'https://bayniks-logistics.onrender.com';
}
