import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import ExcelJS from 'exceljs';
import { getSupabase, isSupabaseConfigured, escapeIlike, parseJsonObject, isUuid } from './db.ts';
import {
  requireAuth,
  requireRole,
  authenticateRequest,
  signAuthToken,
  verifyAuthToken,
  parseAllCookies,
  setSessionCookie,
  clearSessionCookie,
  createOAuthState,
  consumeOAuthState,
  getAppBaseUrl,
  type AuthenticatedRequest,
  type Role,
} from './auth.ts';
import { sendBruteForceAlertEmail } from './mailer.ts';
import {
  validatePassword,
  parseStrictPositiveInt,
  validateCustomData,
  validateExportRange,
  resolveDateRange,
  calculateKpis,
  sanitizeSpreadsheetCell,
  buildExportFilename,
  slugifyFieldKey,
  LOCKOUT_THRESHOLD,
  LOCKOUT_MINUTES,
} from '../src/utils/financeLogic.js';

function handleRouteError(res: Response, context: string, err: unknown, fallbackMsg: string): void {
  console.error(`${context}:`, err);
  const msg = err instanceof Error ? err.message : '';
  if (msg.includes('SUPABASE_URL') || msg.includes('SUPABASE_SERVICE_ROLE_KEY')) {
    res.status(503).json({ error: msg });
    return;
  }
  res.status(500).json({ error: fallbackMsg });
}

async function fetchOrgUserMap(organizationId: string): Promise<Map<string, string>> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('users')
    .select('id, username')
    .eq('organization_id', organizationId);
  if (error) throw error;
  const map = new Map<string, string>();
  for (const row of data || []) {
    map.set(String(row.id), String(row.username));
  }
  return map;
}

async function fetchOrgTransactions(params: {
  organizationId: string;
  startIso?: string | null;
  endIso?: string | null;
  typeFilter?: string;
}): Promise<Array<Record<string, unknown>>> {
  const supabase = getSupabase();
  const pageLimit = 1000;
  const allRows: Array<Record<string, unknown>> = [];
  let offset = 0;

  while (true) {
    let query = supabase
      .from('transactions')
      .select(
        'id, organization_id, amount, type, transaction_date, custom_data, edit_status, correction_status, created_by, edited_by, created_at, updated_at'
      )
      .eq('organization_id', params.organizationId)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(offset, offset + pageLimit - 1);

    if (params.startIso) {
      query = query.gte('transaction_date', params.startIso);
    }
    if (params.endIso) {
      query = query.lte('transaction_date', params.endIso);
    }
    if (params.typeFilter === 'Pemasukan' || params.typeFilter === 'Pengeluaran') {
      query = query.eq('type', params.typeFilter);
    }

    const { data, error } = await query;
    if (error) throw error;
    const batch = (data || []) as Array<Record<string, unknown>>;
    allRows.push(...batch);
    if (batch.length < pageLimit) break;
    offset += pageLimit;
  }

  return allRows;
}

export function registerApiRoutes(app: express.Express): void {
  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      database: 'supabase',
      configured: isSupabaseConfigured(),
    });
  });

  // 1. Register Organization + First Admin
  app.post('/api/auth/register-org', async (req: Request, res: Response) => {
    try {
      const { organization_name, username, admin_email, password } = req.body || {};
      const cleanOrgName = typeof organization_name === 'string' ? organization_name.trim() : '';
      const cleanUsername = typeof username === 'string' ? username.trim() : '';
      const cleanEmail = typeof admin_email === 'string' ? admin_email.trim().toLowerCase() : '';

      if (cleanOrgName.length < 2 || cleanOrgName.length > 80) {
        res.status(400).json({ error: 'Nama organisasi harus 2–80 karakter.' });
        return;
      }
      if (cleanUsername.length < 3 || cleanUsername.length > 40 || !/^[a-zA-Z0-9_.-]+$/.test(cleanUsername)) {
        res.status(400).json({ error: 'Username harus 3–40 karakter (huruf, angka, titik, underscore, atau strip).' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Format email Admin tidak valid.' });
        return;
      }
      const pwCheck = validatePassword(password);
      if (!pwCheck.valid) {
        res.status(400).json({ error: pwCheck.error });
        return;
      }

      const supabase = getSupabase();
      const { data: existingOrg, error: checkErr } = await supabase
        .from('organizations')
        .select('id')
        .ilike('name', escapeIlike(cleanOrgName))
        .limit(1)
        .maybeSingle();

      if (checkErr) throw checkErr;
      if (existingOrg) {
        res.status(409).json({ error: 'Nama organisasi sudah terdaftar. Gunakan nama organisasi lain.' });
        return;
      }

      const orgId = crypto.randomUUID();
      const userId = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const passwordHash = bcrypt.hashSync(password, 10);

      const { error: orgInsertErr } = await supabase.from('organizations').insert({
        id: orgId,
        name: cleanOrgName,
        admin_email: cleanEmail,
        created_at: nowIso,
      });

      if (orgInsertErr) {
        if (orgInsertErr.code === '23505') {
          res.status(409).json({ error: 'Nama organisasi sudah terdaftar. Gunakan nama organisasi lain.' });
          return;
        }
        throw orgInsertErr;
      }

      const { error: userInsertErr } = await supabase.from('users').insert({
        id: userId,
        organization_id: orgId,
        username: cleanUsername,
        password_hash: passwordHash,
        role: 'Admin',
        is_active: true,
        failed_login_attempts: 0,
        created_at: nowIso,
      });

      if (userInsertErr) {
        // Compensating cleanup so partial organization is not left behind
        await supabase.from('organizations').delete().eq('id', orgId);
        throw userInsertErr;
      }

      const token = signAuthToken({
        sub: userId,
        organization_id: orgId,
        organization_name: cleanOrgName,
        username: cleanUsername,
        role: 'Admin',
      });
      setSessionCookie(req, res, token);

      res.status(201).json({
        token,
        user: {
          id: userId,
          organization_id: orgId,
          organization_name: cleanOrgName,
          username: cleanUsername,
          role: 'Admin',
          google_email: null,
          admin_email: cleanEmail,
        },
      });
    } catch (err) {
      handleRouteError(res, 'Register org error', err, 'Gagal mendaftarkan organisasi.');
    }
  });

  // 2. Credential Login (with Brute-Force Lockout > 5 attempts + Email Alert + Audit Log)
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const { organization_name, username, password } = req.body || {};
      const cleanOrgName = typeof organization_name === 'string' ? organization_name.trim() : '';
      const cleanUsername = typeof username === 'string' ? username.trim() : '';

      if (!cleanOrgName || !cleanUsername || typeof password !== 'string' || !password) {
        res.status(400).json({ error: 'Nama organisasi, username, dan password wajib diisi.' });
        return;
      }

      const supabase = getSupabase();
      const { data: org, error: orgErr } = await supabase
        .from('organizations')
        .select('id, name, admin_email')
        .ilike('name', escapeIlike(cleanOrgName))
        .limit(1)
        .maybeSingle();

      if (orgErr) throw orgErr;
      if (!org) {
        res.status(401).json({ error: 'Nama organisasi, username, atau password salah.' });
        return;
      }

      const { data: user, error: userErr } = await supabase
        .from('users')
        .select(
          'id, organization_id, username, password_hash, role, is_active, google_email, failed_login_attempts, locked_until'
        )
        .eq('organization_id', org.id)
        .eq('username', cleanUsername)
        .maybeSingle();

      if (userErr) throw userErr;
      if (!user) {
        res.status(401).json({ error: 'Nama organisasi, username, atau password salah.' });
        return;
      }

      if (user.is_active !== true) {
        res.status(403).json({ error: 'Akun Anda telah dinonaktifkan oleh Admin organisasi.' });
        return;
      }

      const now = new Date();
      if (user.locked_until) {
        const lockedUntilDate = new Date(String(user.locked_until));
        if (lockedUntilDate.getTime() > now.getTime()) {
          const minsLeft = Math.ceil((lockedUntilDate.getTime() - now.getTime()) / 60000);
          res.status(429).json({
            error: `Akun terkunci sementara karena percobaan login gagal berulang. Coba lagi dalam ${minsLeft} menit.`,
            locked_until: user.locked_until,
          });
          return;
        }
      }

      const isMatch = bcrypt.compareSync(password, String(user.password_hash));
      if (!isMatch) {
        const nextCount = (Number(user.failed_login_attempts) || 0) + 1;
        if (nextCount > LOCKOUT_THRESHOLD) {
          const lockUntil = new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000).toISOString();
          const occurredAt = now.toISOString();

          const { error: lockErr } = await supabase
            .from('users')
            .update({ failed_login_attempts: nextCount, locked_until: lockUntil })
            .eq('id', user.id)
            .eq('organization_id', org.id);
          if (lockErr) throw lockErr;

          const emailRes = await sendBruteForceAlertEmail({
            adminEmail: String(org.admin_email),
            organizationName: String(org.name),
            attemptedUsername: String(user.username),
            attemptCount: nextCount,
            occurredAt,
          });

          const { error: logErr } = await supabase.from('login_audit_logs').insert({
            id: crypto.randomUUID(),
            organization_id: org.id,
            attempted_username: String(user.username),
            attempt_count: nextCount,
            email_notified: Boolean(emailRes.notified),
            occurred_at: occurredAt,
          });
          if (logErr) throw logErr;

          res.status(429).json({
            error: `Percobaan login gagal melebihi ${LOCKOUT_THRESHOLD} kali. Akun dikunci selama ${LOCKOUT_MINUTES} menit dan notifikasi keamanan telah dikirim ke Admin.`,
            locked_until: lockUntil,
          });
          return;
        }

        const { error: failUpdateErr } = await supabase
          .from('users')
          .update({ failed_login_attempts: nextCount })
          .eq('id', user.id)
          .eq('organization_id', org.id);
        if (failUpdateErr) throw failUpdateErr;

        const remaining = LOCKOUT_THRESHOLD + 1 - nextCount;
        res.status(401).json({
          error: `Username atau password salah. Sisa percobaan sebelum penguncian sementara: ${remaining} kali.`,
        });
        return;
      }

      // Reset counter on successful login
      const { error: resetErr } = await supabase
        .from('users')
        .update({ failed_login_attempts: 0, locked_until: null })
        .eq('id', user.id)
        .eq('organization_id', org.id);
      if (resetErr) throw resetErr;

      const token = signAuthToken({
        sub: String(user.id),
        organization_id: String(org.id),
        organization_name: String(org.name),
        username: String(user.username),
        role: user.role as Role,
      });
      setSessionCookie(req, res, token);

      res.json({
        token,
        user: {
          id: user.id,
          organization_id: org.id,
          organization_name: org.name,
          username: user.username,
          role: user.role,
          google_email: user.google_email,
          admin_email: org.admin_email,
        },
      });
    } catch (err) {
      handleRouteError(res, 'Login error', err, 'Terjadi kesalahan saat proses login.');
    }
  });

  // 3. Logout & Session Inspection
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/session', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    try {
      const authHeader = req.headers.authorization;
      let token: string | null = null;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.slice(7).trim();
      } else {
        const cookieCandidates = parseAllCookies(req.headers.cookie, 'ft_session');
        if (cookieCandidates.length > 0) {
          token = cookieCandidates.find((c) => Boolean(verifyAuthToken(c))) || cookieCandidates[0];
        }
      }

      if (!token) {
        res.json({ authenticated: false, user: null });
        return;
      }

      const claims = verifyAuthToken(token);
      if (!claims || !isUuid(claims.sub) || !isUuid(claims.organization_id)) {
        clearSessionCookie(req, res);
        res.json({ authenticated: false, user: null });
        return;
      }

      if (!isSupabaseConfigured()) {
        res.json({ authenticated: false, user: null });
        return;
      }

      const supabase = getSupabase();
      const [userRes, orgRes] = await Promise.all([
        supabase
          .from('users')
          .select('id, organization_id, username, role, is_active, google_email, created_at')
          .eq('id', claims.sub)
          .eq('organization_id', claims.organization_id)
          .maybeSingle(),
        supabase
          .from('organizations')
          .select('id, name, admin_email')
          .eq('id', claims.organization_id)
          .maybeSingle(),
      ]);

      if (userRes.error) throw userRes.error;
      if (orgRes.error) throw orgRes.error;

      const userRow = userRes.data;
      const orgRow = orgRes.data;

      if (!userRow || !orgRow || userRow.is_active !== true) {
        clearSessionCookie(req, res);
        res.json({ authenticated: false, user: null });
        return;
      }

      const safeUser = {
        id: userRow.id,
        organization_id: userRow.organization_id,
        username: userRow.username,
        role: userRow.role,
        google_email: userRow.google_email,
        created_at: userRow.created_at,
        organization_name: orgRow.name,
        admin_email: orgRow.admin_email,
      };

      const freshToken = signAuthToken({
        sub: String(userRow.id),
        organization_id: String(userRow.organization_id),
        organization_name: String(orgRow.name),
        username: String(userRow.username),
        role: userRow.role as Role,
      });
      setSessionCookie(req, res, freshToken);
      res.json({ authenticated: true, token: freshToken, user: safeUser });
    } catch (err) {
      handleRouteError(res, 'Session check error', err, 'Gagal memeriksa sesi.');
    }
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    try {
      const supabase = getSupabase();
      const [userRes, orgRes] = await Promise.all([
        supabase
          .from('users')
          .select('id, organization_id, username, role, google_email, created_at')
          .eq('id', req.auth!.sub)
          .eq('organization_id', req.auth!.organization_id)
          .maybeSingle(),
        supabase
          .from('organizations')
          .select('id, name, admin_email')
          .eq('id', req.auth!.organization_id)
          .maybeSingle(),
      ]);

      if (userRes.error) throw userRes.error;
      if (orgRes.error) throw orgRes.error;

      if (!userRes.data || !orgRes.data) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }

      const token = signAuthToken(req.auth!);
      res.json({
        token,
        user: {
          ...userRes.data,
          organization_name: orgRes.data.name,
          admin_email: orgRes.data.admin_email,
        },
      });
    } catch (err) {
      handleRouteError(res, 'Get me error', err, 'Gagal memuat profil pengguna.');
    }
  });

  // 4. Google OAuth URL, Callback, and Unlink
  app.get('/api/auth/google/url', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const mode = req.query.mode === 'link' ? 'link' : 'login';
      const baseUrl = getAppBaseUrl(req);
      const redirectUri = `${baseUrl}/auth/callback`;
      const clientId = process.env.GOOGLE_CLIENT_ID;
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

      if (!clientId || !clientSecret) {
        res.json({
          configured: false,
          redirectUri,
          message:
            'Google OAuth belum dikonfigurasi pada environment server (GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET).',
        });
        return;
      }

      let userId: string | undefined;
      let organizationId: string | undefined;

      if (mode === 'link') {
        const claims = await authenticateRequest(req, res);
        if (!claims) return;
        userId = claims.sub;
        organizationId = claims.organization_id;
      }

      const state = createOAuthState({ mode, userId, organizationId, redirectUri });
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        access_type: 'offline',
        prompt: 'select_account',
        state,
      });

      res.json({
        configured: true,
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      });
    } catch (err) {
      handleRouteError(res, 'Google OAuth URL error', err, 'Gagal membuat tautan Google OAuth.');
    }
  });

  const oauthCallbackHandler = async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const errParam = typeof req.query.error === 'string' ? req.query.error : '';

    const renderPopupResult = (payload: Record<string, unknown>, message: string) => {
      const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
      res.send(`<!doctype html>
<html><body style="font-family:sans-serif;padding:24px;color:#0f172a;background:#f4f7fa;">
  <p>${message}</p>
  <script>
    if (window.opener) {
      window.opener.postMessage(${safeJson}, '*');
      window.close();
    } else {
      window.location.href = '/';
    }
  </script>
</body></html>`);
    };

    if (errParam || !code || !state) {
      renderPopupResult({ type: 'OAUTH_AUTH_ERROR', error: errParam || 'Otorisasi Google dibatalkan.' }, 'Autentikasi Google dibatalkan.');
      return;
    }

    const stateEntry = consumeOAuthState(state);
    if (!stateEntry) {
      renderPopupResult({ type: 'OAUTH_AUTH_ERROR', error: 'State OAuth tidak valid atau kedaluwarsa.' }, 'Sesi OAuth kedaluwarsa.');
      return;
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      renderPopupResult({ type: 'OAUTH_AUTH_ERROR', error: 'Konfigurasi OAuth server tidak lengkap.' }, 'Konfigurasi OAuth tidak lengkap.');
      return;
    }

    try {
      const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: stateEntry.redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      const tokenJson = (await tokenResp.json()) as { access_token?: string; error?: string };
      if (!tokenResp.ok || !tokenJson.access_token) {
        renderPopupResult({ type: 'OAUTH_AUTH_ERROR', error: 'Gagal menukar kode OAuth Google.' }, 'Gagal memverifikasi token Google.');
        return;
      }

      const profileResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      const profile = (await profileResp.json()) as { id?: string; email?: string };
      if (!profileResp.ok || !profile.id || !profile.email) {
        renderPopupResult({ type: 'OAUTH_AUTH_ERROR', error: 'Gagal membaca profil Google.' }, 'Gagal membaca profil Google.');
        return;
      }

      const supabase = getSupabase();

      if (stateEntry.mode === 'link' && stateEntry.userId && stateEntry.organizationId) {
        const { data: conflict, error: conflictErr } = await supabase
          .from('users')
          .select('id')
          .eq('google_id', profile.id)
          .neq('id', stateEntry.userId)
          .limit(1)
          .maybeSingle();

        if (conflictErr) throw conflictErr;
        if (conflict) {
          renderPopupResult(
            { type: 'OAUTH_AUTH_ERROR', error: 'Akun Google ini sudah tertaut ke pengguna lain.' },
            'Akun Google sudah tertaut ke pengguna lain.'
          );
          return;
        }

        const { error: linkErr } = await supabase
          .from('users')
          .update({ google_id: profile.id, google_email: profile.email })
          .eq('id', stateEntry.userId)
          .eq('organization_id', stateEntry.organizationId);
        if (linkErr) throw linkErr;

        renderPopupResult(
          { type: 'OAUTH_AUTH_SUCCESS', mode: 'link', google_email: profile.email },
          'Akun Google berhasil ditautkan. Jendela ini akan tertutup otomatis.'
        );
        return;
      }

      // mode === 'login'
      const { data: user, error: userErr } = await supabase
        .from('users')
        .select('id, organization_id, username, role, is_active')
        .eq('google_id', profile.id)
        .limit(1)
        .maybeSingle();

      if (userErr) throw userErr;
      if (!user) {
        renderPopupResult(
          {
            type: 'OAUTH_AUTH_ERROR',
            error:
              'Akun Google ini belum ditautkan ke akun organisasi mana pun. Login dengan kredensial terlebih dahulu lalu tautkan di halaman Profil.',
          },
          'Akun Google belum tertaut.'
        );
        return;
      }
      if (user.is_active !== true) {
        renderPopupResult(
          { type: 'OAUTH_AUTH_ERROR', error: 'Akun Anda dinonaktifkan oleh Admin.' },
          'Akun dinonaktifkan.'
        );
        return;
      }

      const { data: org, error: orgErr } = await supabase
        .from('organizations')
        .select('name')
        .eq('id', user.organization_id)
        .maybeSingle();
      if (orgErr) throw orgErr;
      if (!org) {
        renderPopupResult(
          { type: 'OAUTH_AUTH_ERROR', error: 'Organisasi akun tidak ditemukan.' },
          'Organisasi tidak ditemukan.'
        );
        return;
      }

      const jwtToken = signAuthToken({
        sub: String(user.id),
        organization_id: String(user.organization_id),
        organization_name: String(org.name),
        username: String(user.username),
        role: user.role as Role,
      });
      setSessionCookie(req, res, jwtToken);
      renderPopupResult(
        { type: 'OAUTH_AUTH_SUCCESS', mode: 'login', token: jwtToken },
        'Login Google berhasil. Jendela ini akan tertutup otomatis.'
      );
    } catch (err) {
      console.error('Google OAuth callback error:', err);
      renderPopupResult({ type: 'OAUTH_AUTH_ERROR', error: 'Terjadi kesalahan saat callback OAuth.' }, 'Terjadi kesalahan OAuth.');
    }
  };

  app.get('/auth/callback', oauthCallbackHandler);
  app.get('/auth/callback/', oauthCallbackHandler);

  app.post('/api/auth/google/unlink', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const supabase = getSupabase();
      const { error } = await supabase
        .from('users')
        .update({ google_id: null, google_email: null })
        .eq('id', req.auth!.sub)
        .eq('organization_id', req.auth!.organization_id);
      if (error) throw error;
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, 'Unlink Google error', err, 'Gagal melepas tautan akun Google.');
    }
  });

  // 5. User & Role Management (Admin Only)
  app.get('/api/users', requireAuth, requireRole(['Admin']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const supabase = getSupabase();
      const { data: users, error } = await supabase
        .from('users')
        .select('id, organization_id, username, role, is_active, google_email, failed_login_attempts, locked_until, created_at')
        .eq('organization_id', req.auth!.organization_id)
        .order('created_at', { ascending: true });
      if (error) throw error;
      res.json({ users: users || [] });
    } catch (err) {
      handleRouteError(res, 'List users error', err, 'Gagal memuat daftar pengguna.');
    }
  });

  app.post('/api/users', requireAuth, requireRole(['Admin']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { username, role, password } = req.body || {};
      const cleanUsername = typeof username === 'string' ? username.trim() : '';
      if (cleanUsername.length < 3 || cleanUsername.length > 40 || !/^[a-zA-Z0-9_.-]+$/.test(cleanUsername)) {
        res.status(400).json({ error: 'Username harus 3–40 karakter (huruf, angka, titik, underscore, atau strip).' });
        return;
      }
      if (role !== 'Leader' && role !== 'User') {
        res.status(400).json({ error: 'Role akun baru hanya boleh Leader atau User.' });
        return;
      }
      const pwCheck = validatePassword(password);
      if (!pwCheck.valid) {
        res.status(400).json({ error: pwCheck.error });
        return;
      }

      const supabase = getSupabase();
      const { data: existing, error: checkErr } = await supabase
        .from('users')
        .select('id')
        .eq('organization_id', req.auth!.organization_id)
        .eq('username', cleanUsername)
        .maybeSingle();
      if (checkErr) throw checkErr;
      if (existing) {
        res.status(409).json({ error: `Username "${cleanUsername}" sudah digunakan di organisasi ini.` });
        return;
      }

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const hash = bcrypt.hashSync(password, 10);

      const { error: insertErr } = await supabase.from('users').insert({
        id,
        organization_id: req.auth!.organization_id,
        username: cleanUsername,
        password_hash: hash,
        role,
        is_active: true,
        failed_login_attempts: 0,
        created_at: nowIso,
      });

      if (insertErr) {
        if (insertErr.code === '23505') {
          res.status(409).json({ error: `Username "${cleanUsername}" sudah digunakan di organisasi ini.` });
          return;
        }
        throw insertErr;
      }

      res.status(201).json({
        user: {
          id,
          organization_id: req.auth!.organization_id,
          username: cleanUsername,
          role,
          is_active: true,
          google_email: null,
          failed_login_attempts: 0,
          locked_until: null,
          created_at: nowIso,
        },
      });
    } catch (err) {
      handleRouteError(res, 'Create user error', err, 'Gagal membuat akun pengguna.');
    }
  });

  app.patch('/api/users/:id/reset-password', requireAuth, requireRole(['Admin']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!isUuid(req.params.id)) {
        res.status(400).json({ error: 'ID pengguna tidak valid.' });
        return;
      }
      const { new_password } = req.body || {};
      const pwCheck = validatePassword(new_password);
      if (!pwCheck.valid) {
        res.status(400).json({ error: pwCheck.error });
        return;
      }

      const supabase = getSupabase();
      const hash = bcrypt.hashSync(new_password, 10);
      const { data: updated, error } = await supabase
        .from('users')
        .update({ password_hash: hash, failed_login_attempts: 0, locked_until: null })
        .eq('id', req.params.id)
        .eq('organization_id', req.auth!.organization_id)
        .select('id')
        .maybeSingle();

      if (error) throw error;
      if (!updated) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan dalam organisasi Anda.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, 'Reset password error', err, 'Gagal mereset password pengguna.');
    }
  });

  app.patch('/api/users/:id/status', requireAuth, requireRole(['Admin']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!isUuid(req.params.id)) {
        res.status(400).json({ error: 'ID pengguna tidak valid.' });
        return;
      }
      const { is_active } = req.body || {};
      if (typeof is_active !== 'boolean') {
        res.status(400).json({ error: 'Status is_active harus berupa boolean.' });
        return;
      }
      if (req.params.id === req.auth!.sub && !is_active) {
        res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Admin Anda sendiri.' });
        return;
      }

      const supabase = getSupabase();
      const { data: updated, error } = await supabase
        .from('users')
        .update({ is_active })
        .eq('id', req.params.id)
        .eq('organization_id', req.auth!.organization_id)
        .select('id')
        .maybeSingle();

      if (error) throw error;
      if (!updated) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      res.json({ ok: true, is_active });
    } catch (err) {
      handleRouteError(res, 'Toggle user status error', err, 'Gagal mengubah status akun.');
    }
  });

  // 6. Custom Field Schema Management
  app.get('/api/custom-fields', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const supabase = getSupabase();
      const { data: rows, error } = await supabase
        .from('custom_field_definitions')
        .select('id, organization_id, field_key, field_label, data_type, is_required, is_active, created_at')
        .eq('organization_id', req.auth!.organization_id)
        .order('created_at', { ascending: true });
      if (error) throw error;

      const fields = (rows || []).map((r) => ({
        ...r,
        is_required: Boolean(r.is_required),
        is_active: Boolean(r.is_active),
      }));
      res.json({ fields });
    } catch (err) {
      handleRouteError(res, 'Get custom fields error', err, 'Gagal memuat definisi custom field.');
    }
  });

  app.post('/api/custom-fields', requireAuth, requireRole(['Admin']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { field_label, data_type, is_required } = req.body || {};
      const label = typeof field_label === 'string' ? field_label.trim() : '';
      if (label.length < 2 || label.length > 60) {
        res.status(400).json({ error: 'Nama field harus 2–60 karakter.' });
        return;
      }
      if (!['String', 'Integer', 'Time & Date'].includes(data_type)) {
        res.status(400).json({ error: 'Tipe data field harus String, Integer, atau Time & Date.' });
        return;
      }

      const supabase = getSupabase();
      const baseKey = slugifyFieldKey(label) || `field_${Date.now()}`;
      let fieldKey = baseKey;

      const { data: conflict, error: checkErr } = await supabase
        .from('custom_field_definitions')
        .select('id')
        .eq('organization_id', req.auth!.organization_id)
        .eq('field_key', fieldKey)
        .maybeSingle();
      if (checkErr) throw checkErr;

      if (conflict) {
        fieldKey = `${baseKey}_${crypto.randomBytes(2).toString('hex')}`;
      }

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const { error: insertErr } = await supabase.from('custom_field_definitions').insert({
        id,
        organization_id: req.auth!.organization_id,
        field_key: fieldKey,
        field_label: label,
        data_type,
        is_required: Boolean(is_required),
        is_active: true,
        created_at: nowIso,
      });
      if (insertErr) throw insertErr;

      res.status(201).json({
        field: {
          id,
          organization_id: req.auth!.organization_id,
          field_key: fieldKey,
          field_label: label,
          data_type,
          is_required: Boolean(is_required),
          is_active: true,
          created_at: nowIso,
        },
      });
    } catch (err) {
      handleRouteError(res, 'Create custom field error', err, 'Gagal menambahkan custom field.');
    }
  });

  app.patch('/api/custom-fields/:id', requireAuth, requireRole(['Admin']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!isUuid(req.params.id)) {
        res.status(400).json({ error: 'ID custom field tidak valid.' });
        return;
      }
      const { field_label, is_required, is_active } = req.body || {};
      const supabase = getSupabase();

      const { data: existing, error: fetchErr } = await supabase
        .from('custom_field_definitions')
        .select('id, field_label, is_required, is_active')
        .eq('id', req.params.id)
        .eq('organization_id', req.auth!.organization_id)
        .maybeSingle();
      if (fetchErr) throw fetchErr;

      if (!existing) {
        res.status(404).json({ error: 'Custom field tidak ditemukan.' });
        return;
      }

      const nextLabel =
        typeof field_label === 'string' && field_label.trim().length >= 2
          ? field_label.trim().slice(0, 60)
          : String(existing.field_label);
      const nextRequired = typeof is_required === 'boolean' ? is_required : Boolean(existing.is_required);
      const nextActive = typeof is_active === 'boolean' ? is_active : Boolean(existing.is_active);

      const { error: updateErr } = await supabase
        .from('custom_field_definitions')
        .update({ field_label: nextLabel, is_required: nextRequired, is_active: nextActive })
        .eq('id', req.params.id)
        .eq('organization_id', req.auth!.organization_id);
      if (updateErr) throw updateErr;

      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, 'Update custom field error', err, 'Gagal memperbarui custom field.');
    }
  });

  // 7. Transactions & KPI Query
  app.get('/api/transactions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const supabase = getSupabase();
      const orgId = req.auth!.organization_id;

      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const typeFilter = typeof req.query.type === 'string' ? req.query.type : 'all';
      const editStatusFilter = typeof req.query.editStatus === 'string' ? req.query.editStatus : 'all';
      const rangePreset = typeof req.query.rangePreset === 'string' ? req.query.rangePreset : 'all';
      const customStart = typeof req.query.startDate === 'string' ? req.query.startDate : '';
      const customEnd = typeof req.query.endDate === 'string' ? req.query.endDate : '';
      const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
      const pageSize = Math.min(25, Math.max(1, Number.parseInt(String(req.query.pageSize || '25'), 10) || 25));

      const { startIso, endIso } = resolveDateRange(rangePreset, customStart, customEnd);

      const [defsRes, userMap, rawRows] = await Promise.all([
        supabase
          .from('custom_field_definitions')
          .select('field_key, field_label, data_type, is_active')
          .eq('organization_id', orgId),
        fetchOrgUserMap(orgId),
        fetchOrgTransactions({ organizationId: orgId, startIso, endIso }),
      ]);

      if (defsRes.error) throw defsRes.error;
      const fieldDefs = (defsRes.data || []) as Array<{
        field_key: string;
        field_label: string;
        data_type: string;
        is_active: boolean;
      }>;
      const stringFieldKeys = new Set(fieldDefs.filter((f) => f.data_type === 'String').map((f) => f.field_key));

      const parsedRows = rawRows.map((r) => ({
        ...r,
        amount: Number(r.amount),
        type: String(r.type || ''),
        custom_data: parseJsonObject(r.custom_data),
        created_by_username: userMap.get(String(r.created_by)) || null,
        edited_by_username: r.edited_by ? userMap.get(String(r.edited_by)) || null : null,
      }));

      // KPI Cards adapt to active timeframe filter
      const kpi = calculateKpis(parsedRows as unknown as Array<{ amount: number; type: string }>);

      // Apply Type, Edit Status, and Search filters for the table
      const filtered = parsedRows.filter((row: Record<string, unknown>) => {
        if (typeFilter === 'Pemasukan' || typeFilter === 'Pengeluaran') {
          if (row.type !== typeFilter) return false;
        }
        if (editStatusFilter === 'not edited' || editStatusFilter === 'edited') {
          if (row.edit_status !== editStatusFilter) return false;
        }
        if (search) {
          const idMatch = String(row.id || '').toLowerCase().includes(search);
          const userMatch = String(row.created_by_username || '').toLowerCase().includes(search);
          let customMatch = false;
          const cdata = (row.custom_data || {}) as Record<string, unknown>;
          for (const [k, v] of Object.entries(cdata)) {
            if (stringFieldKeys.has(k) && String(v || '').toLowerCase().includes(search)) {
              customMatch = true;
              break;
            }
          }
          if (!idMatch && !userMatch && !customMatch) return false;
        }
        return true;
      });

      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const safePage = Math.min(page, totalPages);
      const offset = (safePage - 1) * pageSize;
      const items = filtered.slice(offset, offset + pageSize);

      res.json({
        items,
        total,
        page: safePage,
        pageSize,
        totalPages,
        kpi,
      });
    } catch (err) {
      handleRouteError(res, 'List transactions error', err, 'Gagal memuat riwayat transaksi.');
    }
  });

  app.post('/api/transactions', requireAuth, requireRole(['Admin', 'User']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { amount, type, transaction_date, custom_data } = req.body || {};

      const amountCheck = parseStrictPositiveInt(amount);
      if (!amountCheck.valid || !amountCheck.value) {
        res.status(400).json({ error: amountCheck.error || 'Nominal transaksi tidak valid.' });
        return;
      }
      if (type !== 'Pemasukan' && type !== 'Pengeluaran') {
        res.status(400).json({ error: 'Tipe transaksi harus Pemasukan atau Pengeluaran.' });
        return;
      }

      let finalDateIso = new Date().toISOString();
      if (transaction_date && String(transaction_date).trim() !== '') {
        const parsedDate = new Date(String(transaction_date));
        if (Number.isNaN(parsedDate.getTime())) {
          res.status(400).json({ error: 'Format tanggal & waktu transaksi tidak valid.' });
          return;
        }
        finalDateIso = parsedDate.toISOString();
      }

      const supabase = getSupabase();
      const orgId = req.auth!.organization_id;
      const { data: defs, error: defsErr } = await supabase
        .from('custom_field_definitions')
        .select('field_key, field_label, data_type, is_required, is_active')
        .eq('organization_id', orgId);
      if (defsErr) throw defsErr;

      const normalizedDefs = (defs || []).map((d) => ({
        field_key: String(d.field_key),
        field_label: String(d.field_label),
        data_type: String(d.data_type),
        is_required: Boolean(d.is_required),
        is_active: Boolean(d.is_active),
      }));

      const customCheck = validateCustomData(normalizedDefs, custom_data || {});
      if (!customCheck.valid) {
        res.status(400).json({ error: customCheck.error });
        return;
      }

      const txId = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      const { error: insertErr } = await supabase.from('transactions').insert({
        id: txId,
        organization_id: orgId,
        amount: amountCheck.value,
        type,
        transaction_date: finalDateIso,
        custom_data: customCheck.sanitized,
        edit_status: 'not edited',
        correction_status: 'none',
        created_by: req.auth!.sub,
        edited_by: null,
        created_at: nowIso,
        updated_at: null,
      });
      if (insertErr) throw insertErr;

      res.status(201).json({
        transaction: {
          id: txId,
          organization_id: orgId,
          amount: amountCheck.value,
          type,
          transaction_date: finalDateIso,
          custom_data: customCheck.sanitized,
          edit_status: 'not edited',
          correction_status: 'none',
          created_by: req.auth!.sub,
          created_by_username: req.auth!.username,
          edited_by: null,
          created_at: nowIso,
          updated_at: null,
        },
      });
    } catch (err) {
      handleRouteError(res, 'Create transaction error', err, 'Gagal mencatat transaksi.');
    }
  });

  app.get('/api/transactions/export', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : '';
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : '';
      const typeFilter = typeof req.query.type === 'string' ? req.query.type : 'all';

      const rangeCheck = validateExportRange(startDate, endDate);
      if (!rangeCheck.valid) {
        res.status(400).json({ error: rangeCheck.error });
        return;
      }

      const { startIso, endIso } = resolveDateRange('custom', startDate, endDate);
      const supabase = getSupabase();
      const orgId = req.auth!.organization_id;

      const [defsRes, userMap, rows] = await Promise.all([
        supabase
          .from('custom_field_definitions')
          .select('field_key, field_label, data_type, is_active')
          .eq('organization_id', orgId)
          .order('created_at', { ascending: true }),
        fetchOrgUserMap(orgId),
        fetchOrgTransactions({ organizationId: orgId, startIso, endIso, typeFilter }),
      ]);

      if (defsRes.error) throw defsRes.error;
      const fieldDefs = (defsRes.data || []) as Array<{
        field_key: string;
        field_label: string;
        data_type: string;
        is_active: boolean;
      }>;

      if (rows.length === 0) {
        res.status(400).json({ error: 'Tidak ada data transaksi pada rentang tanggal tersebut untuk diekspor.' });
        return;
      }

      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'KasLedger';
      workbook.created = new Date();

      const sheet = workbook.addWorksheet('Laporan Keuangan');
      const columns: Array<{ header: string; key: string; width: number }> = [
        { header: 'UUID Transaksi', key: 'id', width: 38 },
        { header: 'Tanggal Transaksi', key: 'transaction_date', width: 22 },
        { header: 'Tipe', key: 'type', width: 15 },
        { header: 'Nominal', key: 'amount', width: 18 },
        ...fieldDefs.map((f) => ({
          header: f.field_label,
          key: `cf_${f.field_key}`,
          width: 24,
        })),
        { header: 'Status Edit', key: 'edit_status', width: 15 },
        { header: 'Status Koreksi', key: 'correction_status', width: 24 },
        { header: 'Dibuat Oleh', key: 'created_by', width: 18 },
        { header: 'Diedit Oleh', key: 'edited_by', width: 18 },
      ];
      sheet.columns = columns;
      sheet.getRow(1).font = { bold: true };

      for (const r of rows) {
        const cdata = parseJsonObject(r.custom_data);
        const createdByUsername = userMap.get(String(r.created_by)) || '-';
        const editedByUsername = r.edited_by ? userMap.get(String(r.edited_by)) || '-' : '-';

        const rowObj: Record<string, unknown> = {
          id: sanitizeSpreadsheetCell(r.id),
          transaction_date: sanitizeSpreadsheetCell(
            new Date(String(r.transaction_date)).toLocaleString('id-ID', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })
          ),
          type: sanitizeSpreadsheetCell(r.type),
          amount: Number(r.amount),
          edit_status: sanitizeSpreadsheetCell(r.edit_status),
          correction_status: sanitizeSpreadsheetCell(r.correction_status),
          created_by: sanitizeSpreadsheetCell(createdByUsername),
          edited_by: sanitizeSpreadsheetCell(editedByUsername),
        };

        for (const f of fieldDefs) {
          const val = cdata[f.field_key];
          if (val === undefined || val === null || val === '') {
            rowObj[`cf_${f.field_key}`] = '-';
          } else if (f.data_type === 'Integer') {
            rowObj[`cf_${f.field_key}`] = Number(val);
          } else {
            rowObj[`cf_${f.field_key}`] = sanitizeSpreadsheetCell(val);
          }
        }

        const addedRow = sheet.addRow(rowObj);
        addedRow.getCell('amount').numFmt = '#,##0';
      }

      const filename = buildExportFilename(req.auth!.organization_name, startDate, endDate);
      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(Buffer.from(buffer));
    } catch (err) {
      handleRouteError(res, 'Export xlsx error', err, 'Gagal mengekspor spreadsheet.');
    }
  });

  app.get('/api/transactions/:id/edit-logs', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!isUuid(req.params.id)) {
        res.status(400).json({ error: 'ID transaksi tidak valid.' });
        return;
      }
      const supabase = getSupabase();
      const orgId = req.auth!.organization_id;

      const [logsRes, userMap] = await Promise.all([
        supabase
          .from('transaction_edit_logs')
          .select('id, transaction_id, edited_by, old_value, new_value, edited_at')
          .eq('transaction_id', req.params.id)
          .eq('organization_id', orgId)
          .order('edited_at', { ascending: false }),
        fetchOrgUserMap(orgId),
      ]);

      if (logsRes.error) throw logsRes.error;

      const parsed = (logsRes.data || []).map((l) => ({
        id: l.id,
        transaction_id: l.transaction_id,
        edited_at: l.edited_at,
        edited_by_username: userMap.get(String(l.edited_by)) || '-',
        old_value: parseJsonObject(l.old_value),
        new_value: parseJsonObject(l.new_value),
      }));

      res.json({ logs: parsed });
    } catch (err) {
      handleRouteError(res, 'Get transaction edit logs error', err, 'Gagal memuat riwayat perubahan transaksi.');
    }
  });

  // 8. Correction Requests (Lapor Salah Input & Admin Resolution)
  app.get('/api/corrections', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const supabase = getSupabase();
      const orgId = req.auth!.organization_id;

      const [corrRes, userMap] = await Promise.all([
        supabase
          .from('correction_requests')
          .select(
            'id, organization_id, transaction_id, reported_by, reason, status, admin_note, resolved_by, created_at, resolved_at'
          )
          .eq('organization_id', orgId)
          .order('created_at', { ascending: false }),
        fetchOrgUserMap(orgId),
      ]);

      if (corrRes.error) throw corrRes.error;
      const corrRows = corrRes.data || [];

      const txIds = Array.from(new Set(corrRows.map((c) => String(c.transaction_id))));
      const txMap = new Map<string, Record<string, unknown>>();
      if (txIds.length > 0) {
        const { data: txRows, error: txErr } = await supabase
          .from('transactions')
          .select('id, amount, type, transaction_date, custom_data, edit_status, correction_status')
          .eq('organization_id', orgId)
          .in('id', txIds);
        if (txErr) throw txErr;
        for (const t of txRows || []) {
          txMap.set(String(t.id), t as Record<string, unknown>);
        }
      }

      const corrections = corrRows
        .map((c) => {
          const tx = txMap.get(String(c.transaction_id));
          return {
            ...c,
            reported_by_username: userMap.get(String(c.reported_by)) || null,
            resolved_by_username: c.resolved_by ? userMap.get(String(c.resolved_by)) || null : null,
            tx_amount: tx ? Number(tx.amount) : 0,
            tx_type: tx ? String(tx.type) : '-',
            tx_transaction_date: tx ? tx.transaction_date : c.created_at,
            tx_custom_data: tx ? parseJsonObject(tx.custom_data) : {},
            tx_edit_status: tx ? tx.edit_status : 'not edited',
            tx_correction_status: tx ? tx.correction_status : 'none',
          };
        })
        .sort((a, b) => {
          const aPending = a.status === 'Menunggu Koreksi Admin' ? 0 : 1;
          const bPending = b.status === 'Menunggu Koreksi Admin' ? 0 : 1;
          if (aPending !== bPending) return aPending - bPending;
          return new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime();
        });

      res.json({ corrections });
    } catch (err) {
      handleRouteError(res, 'Get corrections error', err, 'Gagal memuat daftar pengajuan koreksi.');
    }
  });

  app.post('/api/corrections', requireAuth, requireRole(['Leader', 'User']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { transaction_id, reason } = req.body || {};
      const cleanReason = typeof reason === 'string' ? reason.trim() : '';
      if (!isUuid(transaction_id)) {
        res.status(400).json({ error: 'ID transaksi wajib disertakan dengan format UUID yang valid.' });
        return;
      }
      if (cleanReason.length < 5 || cleanReason.length > 500) {
        res.status(400).json({ error: 'Alasan laporan salah input harus 5–500 karakter.' });
        return;
      }

      const supabase = getSupabase();
      const orgId = req.auth!.organization_id;

      const { data: tx, error: txErr } = await supabase
        .from('transactions')
        .select('id, correction_status')
        .eq('id', transaction_id)
        .eq('organization_id', orgId)
        .maybeSingle();
      if (txErr) throw txErr;

      if (!tx) {
        res.status(404).json({ error: 'Transaksi tidak ditemukan dalam organisasi Anda.' });
        return;
      }
      if (tx.correction_status !== 'none' && tx.correction_status !== 'Ditolak') {
        res.status(400).json({ error: 'Transaksi ini sedang menunggu koreksi atau sudah selesai dikoreksi.' });
        return;
      }

      const previousStatus = String(tx.correction_status);
      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      // Atomically claim transaction correction_status first so concurrent reports cannot race
      const { data: claimedTx, error: claimErr } = await supabase
        .from('transactions')
        .update({ correction_status: 'Menunggu Koreksi Admin' })
        .eq('id', tx.id)
        .eq('organization_id', orgId)
        .in('correction_status', ['none', 'Ditolak'])
        .select('id')
        .maybeSingle();

      if (claimErr) throw claimErr;
      if (!claimedTx) {
        res.status(400).json({ error: 'Transaksi ini sedang menunggu koreksi atau sudah selesai dikoreksi.' });
        return;
      }

      const { error: insertErr } = await supabase.from('correction_requests').insert({
        id,
        organization_id: orgId,
        transaction_id: tx.id,
        reported_by: req.auth!.sub,
        reason: cleanReason,
        status: 'Menunggu Koreksi Admin',
        created_at: nowIso,
      });

      if (insertErr) {
        await supabase
          .from('transactions')
          .update({ correction_status: previousStatus })
          .eq('id', tx.id)
          .eq('organization_id', orgId);
        throw insertErr;
      }

      res.status(201).json({ id, status: 'Menunggu Koreksi Admin' });
    } catch (err) {
      handleRouteError(res, 'Create correction error', err, 'Gagal mengirim laporan koreksi.');
    }
  });

  app.post('/api/corrections/:id/approve', requireAuth, requireRole(['Admin']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!isUuid(req.params.id)) {
        res.status(400).json({ error: 'ID pengajuan koreksi tidak valid.' });
        return;
      }

      const { amount, type, transaction_date, custom_data, admin_note } = req.body || {};
      const amountCheck = parseStrictPositiveInt(amount);
      if (!amountCheck.valid || !amountCheck.value) {
        res.status(400).json({ error: amountCheck.error || 'Nominal baru tidak valid.' });
        return;
      }
      if (type !== 'Pemasukan' && type !== 'Pengeluaran') {
        res.status(400).json({ error: 'Tipe transaksi harus Pemasukan atau Pengeluaran.' });
        return;
      }

      const parsedDate = new Date(String(transaction_date));
      if (Number.isNaN(parsedDate.getTime())) {
        res.status(400).json({ error: 'Format tanggal & waktu transaksi tidak valid.' });
        return;
      }
      const finalDateIso = parsedDate.toISOString();

      const supabase = getSupabase();
      const orgId = req.auth!.organization_id;

      const { data: reqRow, error: reqErr } = await supabase
        .from('correction_requests')
        .select('id, transaction_id, status')
        .eq('id', req.params.id)
        .eq('organization_id', orgId)
        .maybeSingle();
      if (reqErr) throw reqErr;

      if (!reqRow) {
        res.status(404).json({ error: 'Pengajuan koreksi tidak ditemukan.' });
        return;
      }
      if (reqRow.status !== 'Menunggu Koreksi Admin') {
        res.status(400).json({ error: 'Pengajuan koreksi ini sudah ditindaklanjuti.' });
        return;
      }

      const [txRes, defsRes] = await Promise.all([
        supabase
          .from('transactions')
          .select('*')
          .eq('id', reqRow.transaction_id)
          .eq('organization_id', orgId)
          .maybeSingle(),
        supabase
          .from('custom_field_definitions')
          .select('field_key, field_label, data_type, is_required, is_active')
          .eq('organization_id', orgId),
      ]);

      if (txRes.error) throw txRes.error;
      if (defsRes.error) throw defsRes.error;

      const tx = txRes.data as Record<string, unknown> | null;
      if (!tx) {
        res.status(404).json({ error: 'Transaksi terkait tidak ditemukan.' });
        return;
      }

      const normalizedDefs = (defsRes.data || []).map((d) => ({
        field_key: String(d.field_key),
        field_label: String(d.field_label),
        data_type: String(d.data_type),
        is_required: Boolean(d.is_required),
        is_active: Boolean(d.is_active),
      }));

      const customCheck = validateCustomData(normalizedDefs, custom_data || {});
      if (!customCheck.valid) {
        res.status(400).json({ error: customCheck.error });
        return;
      }

      const oldCustomData = parseJsonObject(tx.custom_data);
      const mergedCustomData: Record<string, unknown> = { ...oldCustomData, ...customCheck.sanitized };

      const oldSnapshot = {
        amount: Number(tx.amount),
        type: tx.type,
        transaction_date: tx.transaction_date,
        custom_data: oldCustomData,
      };
      const newSnapshot = {
        amount: amountCheck.value,
        type,
        transaction_date: finalDateIso,
        custom_data: mergedCustomData,
      };

      const nowIso = new Date().toISOString();
      const cleanNote =
        typeof admin_note === 'string' && admin_note.trim()
          ? admin_note.trim().slice(0, 400)
          : 'Koreksi disetujui & diperbarui oleh Admin.';

      // Claim correction_request atomically first
      const { data: claimedCorr, error: claimCorrErr } = await supabase
        .from('correction_requests')
        .update({
          status: 'Disetujui',
          admin_note: cleanNote,
          resolved_by: req.auth!.sub,
          resolved_at: nowIso,
        })
        .eq('id', reqRow.id)
        .eq('organization_id', orgId)
        .eq('status', 'Menunggu Koreksi Admin')
        .select('id')
        .maybeSingle();

      if (claimCorrErr) throw claimCorrErr;
      if (!claimedCorr) {
        res.status(400).json({ error: 'Pengajuan koreksi ini sudah ditindaklanjuti.' });
        return;
      }

      const { error: txUpdateErr } = await supabase
        .from('transactions')
        .update({
          amount: amountCheck.value,
          type,
          transaction_date: finalDateIso,
          custom_data: mergedCustomData,
          edit_status: 'edited',
          correction_status: 'Selesai',
          edited_by: req.auth!.sub,
          updated_at: nowIso,
        })
        .eq('id', tx.id)
        .eq('organization_id', orgId);

      if (txUpdateErr) {
        await supabase
          .from('correction_requests')
          .update({ status: 'Menunggu Koreksi Admin', admin_note: null, resolved_by: null, resolved_at: null })
          .eq('id', reqRow.id)
          .eq('organization_id', orgId);
        throw txUpdateErr;
      }

      const { error: logErr } = await supabase.from('transaction_edit_logs').insert({
        id: crypto.randomUUID(),
        organization_id: orgId,
        transaction_id: tx.id,
        edited_by: req.auth!.sub,
        old_value: oldSnapshot,
        new_value: newSnapshot,
        edited_at: nowIso,
      });

      if (logErr) throw logErr;

      res.json({ ok: true, status: 'Disetujui', edit_status: 'edited', correction_status: 'Selesai' });
    } catch (err) {
      handleRouteError(res, 'Approve correction error', err, 'Gagal menyetujui koreksi transaksi.');
    }
  });

  app.post('/api/corrections/:id/reject', requireAuth, requireRole(['Admin']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!isUuid(req.params.id)) {
        res.status(400).json({ error: 'ID pengajuan koreksi tidak valid.' });
        return;
      }
      const { admin_note } = req.body || {};
      const cleanNote = typeof admin_note === 'string' ? admin_note.trim() : '';
      if (cleanNote.length < 3 || cleanNote.length > 400) {
        res.status(400).json({ error: 'Catatan penolakan Admin wajib diisi (3–400 karakter).' });
        return;
      }

      const supabase = getSupabase();
      const orgId = req.auth!.organization_id;

      const { data: reqRow, error: reqErr } = await supabase
        .from('correction_requests')
        .select('id, transaction_id, status')
        .eq('id', req.params.id)
        .eq('organization_id', orgId)
        .maybeSingle();
      if (reqErr) throw reqErr;

      if (!reqRow) {
        res.status(404).json({ error: 'Pengajuan koreksi tidak ditemukan.' });
        return;
      }
      if (reqRow.status !== 'Menunggu Koreksi Admin') {
        res.status(400).json({ error: 'Pengajuan koreksi ini sudah ditindaklanjuti.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const { data: claimed, error: updateCorrErr } = await supabase
        .from('correction_requests')
        .update({
          status: 'Ditolak',
          admin_note: cleanNote,
          resolved_by: req.auth!.sub,
          resolved_at: nowIso,
        })
        .eq('id', reqRow.id)
        .eq('organization_id', orgId)
        .eq('status', 'Menunggu Koreksi Admin')
        .select('id')
        .maybeSingle();

      if (updateCorrErr) throw updateCorrErr;
      if (!claimed) {
        res.status(400).json({ error: 'Pengajuan koreksi ini sudah ditindaklanjuti.' });
        return;
      }

      const { error: txUpdateErr } = await supabase
        .from('transactions')
        .update({ correction_status: 'Ditolak' })
        .eq('id', reqRow.transaction_id)
        .eq('organization_id', orgId);
      if (txUpdateErr) throw txUpdateErr;

      res.json({ ok: true, status: 'Ditolak' });
    } catch (err) {
      handleRouteError(res, 'Reject correction error', err, 'Gagal menolak pengajuan koreksi.');
    }
  });

  // 9. Audit Logs (Admin Only, Strictly Read-Only)
  app.get('/api/audit-logs', requireAuth, requireRole(['Admin']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const supabase = getSupabase();
      const orgId = req.auth!.organization_id;

      const [loginRes, editRes, userMap] = await Promise.all([
        supabase
          .from('login_audit_logs')
          .select('id, organization_id, attempted_username, attempt_count, email_notified, occurred_at')
          .eq('organization_id', orgId)
          .order('occurred_at', { ascending: false })
          .limit(200),
        supabase
          .from('transaction_edit_logs')
          .select('id, organization_id, transaction_id, edited_by, old_value, new_value, edited_at')
          .eq('organization_id', orgId)
          .order('edited_at', { ascending: false })
          .limit(200),
        fetchOrgUserMap(orgId),
      ]);

      if (loginRes.error) throw loginRes.error;
      if (editRes.error) throw editRes.error;

      res.json({
        loginAuditLogs: (loginRes.data || []).map((l) => ({
          id: l.id,
          organization_id: l.organization_id,
          attempted_username: l.attempted_username,
          attempt_count: Number(l.attempt_count),
          email_notified: Boolean(l.email_notified),
          email_preview: l.email_notified ? 'Notifikasi keamanan dikirim ke email Admin' : 'Dicatat pada log keamanan',
          occurred_at: l.occurred_at,
        })),
        transactionEditLogs: (editRes.data || []).map((l) => ({
          id: l.id,
          organization_id: l.organization_id,
          transaction_id: l.transaction_id,
          edited_by: l.edited_by,
          edited_by_username: userMap.get(String(l.edited_by)) || '-',
          old_value: parseJsonObject(l.old_value),
          new_value: parseJsonObject(l.new_value),
          edited_at: l.edited_at,
        })),
      });
    } catch (err) {
      handleRouteError(res, 'Audit logs error', err, 'Gagal memuat audit log.');
    }
  });
}
