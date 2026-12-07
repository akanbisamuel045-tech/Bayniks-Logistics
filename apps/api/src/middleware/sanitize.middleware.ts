import { Request, Response, NextFunction } from 'express';

/**
 * Recursively removes keys starting with '$' or containing '.' to prevent
 * MongoDB operator injection payloads (e.g. { "$gt": "" }, { "$ne": null }).
 */
export function stripNoSqlOperators(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripNoSqlOperators(item));
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      cleaned[key] = stripNoSqlOperators(val);
    }
    return cleaned;
  }
  return value;
}

export function sanitizeNoSqlInputs(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (req.body && typeof req.body === 'object') {
    req.body = stripNoSqlOperators(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = stripNoSqlOperators(req.query) as Request['query'];
  }
  if (req.params && typeof req.params === 'object') {
    req.params = stripNoSqlOperators(req.params) as Request['params'];
  }
  next();
}

