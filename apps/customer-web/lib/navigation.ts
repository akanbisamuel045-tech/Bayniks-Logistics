'use client';

export interface BackNavigableRouter {
  back?: () => void;
  push: (href: string) => void;
}

/**
 * Navigates to the previous browser webpage when session history exists,
 * falling back to `/` only when opened directly in a fresh tab or in unit tests
 * without `router.back`.
 */
export function navigateBackOrHome(router: BackNavigableRouter, fallbackPath = '/'): void {
  if (
    typeof window !== 'undefined' &&
    window.history &&
    window.history.length > 1 &&
    typeof router.back === 'function'
  ) {
    router.back();
    return;
  }
  router.push(fallbackPath);
}

