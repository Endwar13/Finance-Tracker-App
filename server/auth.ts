import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getSupabase, isUuid } from './db.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  if (process.env.SUPABASE_JWT_SECRET?.trim()) {
    return process.env.SUPABASE_JWT_SECRET.trim();
  }
  if (process.env.JWT_SECRET?.trim()) {
    return process.env.JWT_SECRET.trim();
  }
  if (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return crypto
      .createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY.trim())
      .update('kasledger-session-signing-v1')
      .digest('hex');
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

export type Role = 'Admin' | 'Leader' | 'User';

export interface AuthClaims {
  sub: string;
  organization_id: string;
  organization_name: string;
  username: string;
  role: Role;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthClaims;
}

export function signAuthToken(claims: AuthClaims): string {
  return jwt.sign(
    {
      ...claims,
      aud: 'authenticated',
    },
    getJwtSecret(),
    { expiresIn: '12h' }
  );
}

export function verifyAuthToken(token: string): AuthClaims | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as AuthClaims;
    if (!decoded || !decoded.sub || !decoded.organization_id || !decoded.role) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function parseAllCookies(cookieHeader: string | undefined, name: string): string[] {
  if (!cookieHeader) return [];
  const results: string[] = [];
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        results.push(decodeURIComponent(part.slice(idx + 1).trim()));
      } catch {
        results.push(part.slice(idx + 1).trim());
      }
    }
  }
  return results;
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  const all = parseAllCookies(cookieHeader, name);
  return all.length > 0 ? all[0] : null;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (xfProto.includes('https')) return true;
  if (String(req.headers['x-forwarded-ssl'] || '').toLowerCase() === 'on') return true;
  const origin = String(req.headers.origin || '').toLowerCase();
  if (origin.startsWith('https://')) return true;
  const referer = String(req.headers.referer || '').toLowerCase();
  if (referer.startsWith('https://')) return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  if (host.includes('.run.app')) return true;
  return false;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = isHttpsRequest(req);
  res.cookie('ft_session', token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = isHttpsRequest(req);
  res.clearCookie('ft_session', {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    path: '/',
  });
}

export async function authenticateRequest(req: Request, res: Response): Promise<AuthClaims | null> {
  const authHeader = req.headers.authorization;
  let token: string | null = null;
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookieCandidates = parseAllCookies(req.headers.cookie, 'ft_session');
    if (cookieCandidates.length > 0) {
      usedCookie = true;
      token = cookieCandidates.find((c) => Boolean(verifyAuthToken(c))) || cookieCandidates[0];
    }
  }

  if (!token) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan login kembali.' });
    return null;
  }

  // CSRF check for cookie-only mutations
  if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
    const originMatchesHost = Boolean(origin && host && origin.includes(host.split(',')[0].trim()));
    if (!hasCustomHeader && !originMatchesHost) {
      res.status(403).json({ error: 'Permintaan tidak tervalidasi.' });
      return null;
    }
  }

  const claims = verifyAuthToken(token);
  if (!claims || !isUuid(claims.sub) || !isUuid(claims.organization_id)) {
    res.status(401).json({ error: 'Token sesi tidak valid atau telah kedaluwarsa.' });
    return null;
  }

  const supabase = getSupabase();
  const [userRes, orgRes] = await Promise.all([
    supabase
      .from('users')
      .select('id, organization_id, username, role, is_active')
      .eq('id', claims.sub)
      .eq('organization_id', claims.organization_id)
      .maybeSingle(),
    supabase
      .from('organizations')
      .select('id, name')
      .eq('id', claims.organization_id)
      .maybeSingle(),
  ]);

  if (userRes.error) throw userRes.error;
  if (orgRes.error) throw orgRes.error;

  const user = userRes.data;
  const org = orgRes.data;

  if (!user || !org || user.is_active !== true) {
    res.status(401).json({ error: 'Akun Anda tidak aktif atau tidak ditemukan.' });
    return null;
  }

  return {
    sub: String(user.id),
    organization_id: String(user.organization_id),
    organization_name: String(org.name),
    username: String(user.username),
    role: user.role as Role,
  };
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authClaims = await authenticateRequest(req, res);
    if (!authClaims) return;
    req.auth = authClaims;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(500).json({ error: 'Gagal memverifikasi sesi pengguna.' });
  }
}

export function requireRole(allowedRoles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
      return;
    }
    next();
  };
}

// Ephemeral in-memory OAuth state store (10-minute TTL)
export interface OAuthStateEntry {
  mode: 'login' | 'link';
  userId?: string;
  organizationId?: string;
  redirectUri: string;
  createdAt: number;
}

const oauthStates = new Map<string, OAuthStateEntry>();

export function createOAuthState(entry: Omit<OAuthStateEntry, 'createdAt'>): string {
  const now = Date.now();
  for (const [k, v] of oauthStates.entries()) {
    if (now - v.createdAt > 10 * 60 * 1000) {
      oauthStates.delete(k);
    }
  }
  const state = crypto.randomBytes(24).toString('hex');
  oauthStates.set(state, { ...entry, createdAt: now });
  return state;
}

export function consumeOAuthState(state: string): OAuthStateEntry | null {
  const entry = oauthStates.get(state);
  if (!entry) return null;
  oauthStates.delete(state);
  if (Date.now() - entry.createdAt > 10 * 60 * 1000) {
    return null;
  }
  return entry;
}

export function getAppBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL;
  if (envUrl && envUrl !== 'MY_APP_URL' && envUrl.startsWith('http')) {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`.replace(/\/+$/, '');
}
