import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import { getAppVersion } from './version.js';

const COOKIE_NAME = 'nocturne_session';
const SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 days

export function getStudioPassword(): string {
  return process.env.STUDIO_PASSWORD?.trim() ?? '';
}

export function isAuthRequired(): boolean {
  return getStudioPassword().length > 0;
}

function getSigningKey(): Buffer {
  return crypto.createHash('sha256').update(`nocturne-studio:${getStudioPassword()}`).digest();
}

function signSessionToken(expSec: number): string {
  const payload = String(expSec);
  const sig = crypto.createHmac('sha256', getSigningKey()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string | undefined): boolean {
  if (!token || !isAuthRequired()) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [expStr, sigHex] = parts;
  const expSec = Number(expStr);
  if (!Number.isFinite(expSec) || expSec < Math.floor(Date.now() / 1000)) {
    return false;
  }

  const expectedHex = crypto.createHmac('sha256', getSigningKey()).update(expStr).digest('hex');
  const bufA = Buffer.from(sigHex, 'utf-8');
  const bufB = Buffer.from(expectedHex, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

export const authRouter = Router();

authRouter.get('/auth/me', (req, res) => {
  const version = getAppVersion();
  const required = isAuthRequired();
  if (!required) {
    res.json({ authRequired: false, authenticated: true, version });
    return;
  }
  const cookies = parseCookies(req);
  const authenticated = verifySessionToken(cookies[COOKIE_NAME]);
  res.json({ authRequired: true, authenticated, version });
});

authRouter.post('/auth/login', (req, res) => {
  if (!isAuthRequired()) {
    res.json({ ok: true });
    return;
  }

  const candidate = typeof req.body?.password === 'string' ? req.body.password : '';
  const expected = getStudioPassword();
  const hashA = crypto.createHash('sha256').update(candidate).digest();
  const hashB = crypto.createHash('sha256').update(expected).digest();

  if (!crypto.timingSafeEqual(hashA, hashB)) {
    res.status(401).json({ error: 'Senha incorreta.' });
    return;
  }

  const expSec = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const token = signSessionToken(expSec);
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SEC}`,
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
  res.json({ ok: true });
});

authRouter.post('/auth/logout', (req, res) => {
  const attrs = [`${COOKIE_NAME}=`, 'HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttpsRequest(req)) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
  res.json({ ok: true });
});

export function requireAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!isAuthRequired()) {
    next();
    return;
  }
  const cookies = parseCookies(req);
  if (verifySessionToken(cookies[COOKIE_NAME])) {
    next();
    return;
  }
  res.status(401).json({ error: 'Autenticação necessária.' });
}
