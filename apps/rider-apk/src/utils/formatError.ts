/**
 * Converts raw backend, MongoDB, HTTP, or network errors into short,
 * clear, user-friendly messages for the Rider App UI.
 */
export function formatUserFriendlyError(
  raw: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  let msg = '';

  if (typeof raw === 'string') {
    msg = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as { error?: unknown; message?: unknown; name?: unknown };
    if (obj.name === 'AbortError') {
      return 'Request timed out. Check your connection and try again.';
    }
    if (typeof obj.error === 'string' && obj.error.trim()) {
      msg = obj.error;
    } else if (typeof obj.message === 'string' && obj.message.trim()) {
      msg = obj.message;
    }
  }

  const trimmed = msg.trim();
  if (!trimmed) return fallback;

  // Duplicate key / MongoDB E11000 errors
  if (/E11000|duplicate key/i.test(trimmed)) {
    if (/email/i.test(trimmed)) {
      return 'This email is already registered. Sign in or use another email.';
    }
    if (/phone/i.test(trimmed)) {
      return 'This phone number is already registered. Please sign in.';
    }
    if (/plate/i.test(trimmed)) {
      return 'This vehicle plate number is already registered.';
    }
    if (/riderscard|rider\s*card/i.test(trimmed)) {
      return 'This rider card number is already registered.';
    }
    return 'An account with these details already exists.';
  }

  // Timeouts & aborts
  if (/AbortError|timed?\s*out|timeout|signal is aborted/i.test(trimmed)) {
    return 'Request timed out. Check your connection and try again.';
  }

  // Network / offline / unreachable server
  if (
    /Failed to fetch|NetworkError|Load failed|ERR_INTERNET|ECONNREFUSED|ENOTFOUND|network request failed|Unable to reach|Unable to connect/i.test(
      trimmed
    )
  ) {
    return 'Unable to connect. Check your internet connection and try again.';
  }

  // Authentication & session errors
  if (/invalid credentials|wrong password|incorrect password/i.test(trimmed)) {
    return 'Incorrect phone/email or password. Please try again.';
  }
  if (/jwt expired|token expired|invalid token|unauthorized/i.test(trimmed)) {
    return 'Your session expired. Please sign in again.';
  }

  // Rate limiting
  if (/too many requests|rate limit|\b429\b/i.test(trimmed)) {
    return 'Too many attempts. Please wait a minute and try again.';
  }

  // Server outages / generic 5xx
  if (/\b502\b|\b503\b|\b504\b|bad gateway|service unavailable|internal server error/i.test(trimmed)) {
    return 'Server is temporarily busy. Please try again shortly.';
  }

  // Strip any leaked database/JS stack internals
  if (
    /MongoServerError|MongooseError|CastError|TypeError:|SyntaxError:|ReferenceError:|collection:|dup key:|at\s+\w+\s+\(/i.test(
      trimmed
    )
  ) {
    return fallback;
  }

  // Keep already-friendly short messages (e.g. plate format hints, OTP, account status)
  if (trimmed.length > 160) {
    return `${trimmed.slice(0, 157).trimEnd()}...`;
  }

  return trimmed;
}

