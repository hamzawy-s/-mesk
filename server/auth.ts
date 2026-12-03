import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db';
import { hasAdminPermission } from '../src/shared/rules';
import type { AdminRole, Permission } from '../src/shared/types';

const SESSION_SIGNING_SECRET =
  process.env.MESK_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, hexKey] = storedHash.split(':');
  if (!salt || !hexKey) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hexKey, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function validateStrongPassword(password: string): { ok: boolean; error?: string } {
  if (password.length < 8) {
    return { ok: false, error: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return { ok: false, error: 'يجب أن تحتوي كلمة المرور على حروف وأرقام.' };
  }
  return { ok: true };
}

function hashToken(rawToken: string): string {
  return crypto.createHmac('sha256', SESSION_SIGNING_SECRET).update(rawToken).digest('hex');
}

export function createSession(
  subjectId: string,
  subjectType: 'ADMIN' | 'CUSTOMER',
  role: string,
  ttlHours = 12
): { token: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();

  db.prepare(`
    INSERT INTO sessions (token_hash, subject_id, subject_type, role, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(tokenHash, subjectId, subjectType, role, expiresAt, now.toISOString());

  return { token: rawToken, expiresAt };
}

export function revokeSession(rawToken: string): void {
  const tokenHash = hashToken(rawToken);
  db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
}

export function revokeAllSubjectSessions(subjectId: string): void {
  db.prepare(`DELETE FROM sessions WHERE subject_id = ?`).run(subjectId);
}

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  customPermissions: Permission[];
}

export interface AuthenticatedCustomer {
  id: string;
  name: string;
  phone: string;
  email: string | null;
}

declare global {
  namespace Express {
    interface Request {
      admin?: AuthenticatedAdmin;
      customer?: AuthenticatedCustomer;
      bearerToken?: string;
    }
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export function extractAdminToken(req: Request): string | null {
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  const cookies = parseCookies(req.headers.cookie);
  return cookies.mesk_admin_session || null;
}

export function requireAdmin(requiredPermission?: Permission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = extractAdminToken(req);
    if (!token) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول للوصول إلى لوحة التحكم.' });
      return;
    }

    const tokenHash = hashToken(token);
    const sess = db
      .prepare(`SELECT * FROM sessions WHERE token_hash = ? AND subject_type = 'ADMIN'`)
      .get(tokenHash);

    if (!sess || new Date(String(sess.expires_at)).getTime() <= Date.now()) {
      if (sess) db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
      res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجددًا.' });
      return;
    }

    const adminRow = db
      .prepare(`SELECT * FROM admins WHERE id = ?`)
      .get(String(sess.subject_id));

    if (!adminRow || !adminRow.is_active) {
      res.status(403).json({ error: 'تم تعطيل هذا الحساب الإداري.' });
      return;
    }

    const role = adminRow.role as AdminRole;
    const customPermissions = JSON.parse(String(adminRow.custom_permissions_json || '[]')) as Permission[];

    if (requiredPermission && !hasAdminPermission(role, customPermissions, requiredPermission)) {
      res.status(403).json({ error: 'ليس لديكِ صلاحية لتنفيذ هذا الإجراء.' });
      return;
    }

    req.admin = {
      id: String(adminRow.id),
      email: String(adminRow.email),
      name: String(adminRow.name),
      role,
      customPermissions,
    };
    req.bearerToken = token;
    next();
  };
}

export function optionalCustomer(req: Request, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }
  const tokenHash = hashToken(token);
  const sess = db
    .prepare(`SELECT * FROM sessions WHERE token_hash = ? AND subject_type = 'CUSTOMER'`)
    .get(tokenHash);

  if (sess && new Date(String(sess.expires_at)).getTime() > Date.now()) {
    const cust = db.prepare(`SELECT id, name, phone, email FROM customers WHERE id = ?`).get(String(sess.subject_id));
    if (cust) {
      req.customer = {
        id: String(cust.id),
        name: String(cust.name),
        phone: String(cust.phone),
        email: cust.email ? String(cust.email) : null,
      };
      req.bearerToken = token;
    }
  }
  next();
}

export function requireCustomer(req: Request, res: Response, next: NextFunction): void {
  optionalCustomer(req, res, () => {
    if (!req.customer) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول بحسابكِ أولًا.' });
      return;
    }
    next();
  });
}

export function getAdminCount(): number {
  const row = db.prepare(`SELECT COUNT(*) as c FROM admins`).get() as { c: number };
  return row.c;
}

export function getEnvBootstrapPasscode(): string {
  return (process.env.MESK_ADMIN_BOOTSTRAP_PASSCODE || '').trim();
}
