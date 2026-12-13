import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  emailVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      auth?: VerifiedFirebaseUser;
    }
  }
}

function getFirebaseProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId) return parsed.projectId;
  } catch {
    // Fallback to env var if config path absent
  }
  return process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '';
}

function ensureAdminAuth() {
  if (getApps().length === 0) {
    const projectId = getFirebaseProjectId();
    initializeApp(projectId ? { projectId } : undefined);
  }
  return getAdminAuth();
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser | null> {
  if (!token || token.length < 20) return null;
  try {
    const adminAuth = ensureAdminAuth();
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid) return null;
    if (decoded.email && decoded.email_verified === false) return null;
    return {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : '',
      displayName:
        typeof decoded.name === 'string' && decoded.name.trim()
          ? decoded.name.trim()
          : typeof decoded.email === 'string'
            ? decoded.email.split('@')[0]
            : 'NorthMan Trader',
      photoURL: typeof decoded.picture === 'string' ? decoded.picture : null,
      emailVerified: decoded.email_verified !== false,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export async function requireFirebaseAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({
      error: 'Authentication required. Please sign in with Google to access NorthMan Paper Trading.',
    });
    return;
  }

  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({
      error: 'Invalid or expired authentication session. Please sign in again.',
    });
    return;
  }

  req.auth = verified;
  next();
}
