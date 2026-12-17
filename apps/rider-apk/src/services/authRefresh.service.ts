import { useRiderStore, resolveApiBaseUrl } from '../store/riderStore';

let installed = false;
let refreshInFlight: Promise<string | null> | null = null;

function readBearer(init?: RequestInit, input?: RequestInfo | URL): string | null {
  const headers = new Headers(
    init?.headers || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined)
  );
  const auth = headers.get('Authorization');
  return auth && auth.startsWith('Bearer ') ? auth.slice(7) : null;
}

/**
 * Exchanges the stored refresh token for a fresh access/refresh pair (single-flight).
 * Returns the new access token, or null when the session can no longer be renewed.
 */
export async function refreshRiderSession(rawFetch: typeof fetch): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const { refreshToken } = useRiderStore.getState();
    const baseUrl = resolveApiBaseUrl();
    if (!refreshToken || !baseUrl) return null;

    try {
      const res = await rawFetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => ({}));
      if (!data?.accessToken) return null;

      const nextRefresh = data.refreshToken || refreshToken;
      useRiderStore.setState({ authToken: data.accessToken, refreshToken: nextRefresh });
      try {
        const raw = window.localStorage?.getItem('bayniks_rider_auth');
        const parsed = raw ? JSON.parse(raw) : {};
        window.localStorage?.setItem(
          'bayniks_rider_auth',
          JSON.stringify({ ...parsed, authToken: data.accessToken, refreshToken: nextRefresh })
        );
      } catch {
        // storage unavailable: in-memory session is still renewed
      }
      return data.accessToken as string;
    } catch {
      return null;
    }
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

/**
 * Wraps window.fetch so any API call that returns 401 (expired 15m access token)
 * silently renews the session once and retries. If renewal fails, the rider is signed out.
 */
export function installRiderAuthRefresh(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  const rawFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await rawFetch(input, init);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

    if (response.status === 403 && !url.includes('/api/v1/auth/')) {
      try {
        const body = await response.clone().json().catch(() => null);
        if (body && body.code === 'ACCOUNT_SUSPENDED') {
          useRiderStore.setState({
            isAccountSuspended: true,
            suspensionReason:
              typeof body.error === 'string' && body.error.trim().length > 0
                ? body.error
                : 'Your rider account has been temporarily deactivated by admin.',
            riderStatus: 'offline',
          });
        }
      } catch {
        // Ignore JSON parse errors on non-JSON 403 responses
      }
      return response;
    }

    if (response.status !== 401) return response;

    if (url.includes('/api/v1/auth/')) return response;

    const usedToken = readBearer(init, input);
    if (!usedToken) return response;

    const state = useRiderStore.getState();
    if (state.simulationMode || !state.refreshToken) return response;

    // Another request may already have renewed the token
    let newToken = state.authToken && state.authToken !== usedToken ? state.authToken : null;
    if (!newToken) newToken = await refreshRiderSession(rawFetch);

    if (!newToken) {
      useRiderStore.getState().logoutRider();
      useRiderStore.getState().showToast('Session expired. Please sign in again.');
      return response;
    }

    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${newToken}`);
    return rawFetch(input, { ...init, headers });
  };
}

