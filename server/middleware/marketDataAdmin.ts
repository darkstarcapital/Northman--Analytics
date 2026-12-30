import type { NextFunction, Request, Response } from 'express';
import { requireFirebaseAuth, verifyFirebaseIdToken, type VerifiedFirebaseUser } from '../middleware/firebaseAuth.ts';

const DEFAULT_ADMIN_EMAIL = 'northmananalytics@gmail.com';
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseMarketDataAdminEmails(
  marketDataRaw = process.env.MARKET_DATA_ADMIN_EMAILS,
  economiaRaw = process.env.ECONOMIA_ADMIN_EMAILS
): Set<string> {
  const effective = (marketDataRaw?.trim() || economiaRaw?.trim() || '');
  if (!effective) {
    return new Set([DEFAULT_ADMIN_EMAIL]);
  }
  const emails = effective
    .split(/[,;\n]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => SIMPLE_EMAIL_RE.test(entry));
  if (emails.length === 0) {
    console.warn(
      '[MarketDataAdmin] Admin email allowlist is configured but contains no valid email addresses. Denying admin access until corrected.'
    );
  }
  return new Set(emails);
}

export function isMarketDataAdminUser(user: VerifiedFirebaseUser | null | undefined): boolean {
  if (!user) return false;
  const email = user.email?.trim().toLowerCase() ?? '';
  if (!email || !user.emailVerified) return false;
  return parseMarketDataAdminEmails().has(email);
}

export async function verifyMarketDataAdminToken(token: string): Promise<VerifiedFirebaseUser | null> {
  const verified = await verifyFirebaseIdToken(token);
  if (!verified || !isMarketDataAdminUser(verified)) return null;
  return verified;
}

/**
 * Express middleware strictly protecting private Upstox Market Data routes.
 * Returns 401 when unauthenticated, 403 when authenticated as non-admin.
 */
export function requireMarketDataAdmin(req: Request, res: Response, next: NextFunction) {
  requireFirebaseAuth(req, res, () => {
    if (!isMarketDataAdminUser(req.auth)) {
      res.status(403).json({
        error: 'Administrator privileges required to access private market data diagnostics.',
      });
      return;
    }
    next();
  });
}
