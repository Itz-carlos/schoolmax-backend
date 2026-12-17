import jwt from 'jsonwebtoken';
import { ROLE_DEFAULT_PERMISSIONS } from '../db.js';

export const ROLES = ['admin', 'bursar', 'teacher', 'student', 'parent'];

export const ALL_PERMISSIONS = [
  'users:manage',
  'students:read',
  'students:write',
  'teachers:write',
  'classes:write',
  'attendance:write',
  'results:read',
  'results:write',
  'fees:read',
  'fees:write',
  'memos:upload',
  'messages:send'
];

export function parsePermissions(user) {
  if (!user) return [];
  if (user.role === 'admin') return [...ALL_PERMISSIONS];
  if (user.permissions) {
    try {
      const parsed = JSON.parse(user.permissions);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fall back to role defaults
    }
  }
  return [...(ROLE_DEFAULT_PERMISSIONS[user.role] || [])];
}

export function hasPermission(user, permission) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return parsePermissions(user).includes(permission);
}

export function signToken(user, secret) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      email: user.email,
      name: user.name
    },
    secret,
    { expiresIn: '12h' }
  );
}

/**
 * Verify JWT bearer token and load fresh user status & permissions from database.
 */
export function createAuthMiddleware(db, jwtSecret) {
  const getUserStmt = db.prepare(
    'SELECT id, name, email, role, permissions, is_active FROM users WHERE id = ?'
  );

  function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    try {
      const payload = jwt.verify(token, jwtSecret);
      const user = getUserStmt.get(payload.sub);
      if (!user || !user.is_active) {
        return res.status(401).json({ error: 'Account inactive or not found' });
      }
      req.user = {
        ...user,
        effectivePermissions: parsePermissions(user)
      };
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  }

  function requireRole(...allowedRoles) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      if (!allowedRoles.includes(req.user.role)) {
        return res.status(403).json({
          error: `Forbidden: requires ${allowedRoles.join(' or ')} role`
        });
      }
      return next();
    };
  }

  function requirePermission(...anyOfPermissions) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const allowed = anyOfPermissions.some((perm) => hasPermission(req.user, perm));
      if (!allowed) {
        return res.status(403).json({
          error: `Forbidden: authorized personnel permission (${anyOfPermissions.join(' or ')}) required`
        });
      }
      return next();
    };
  }

  return { requireAuth, requireRole, requirePermission };
}
