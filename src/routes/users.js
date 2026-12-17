import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { ALL_PERMISSIONS, ROLES, parsePermissions } from '../middleware/auth.js';
import { ROLE_DEFAULT_PERMISSIONS } from '../db.js';

export function createUsersRouter(db, authMiddleware) {
  const router = Router();
  const { requireAuth, requireRole } = authMiddleware;

  router.use(requireAuth, requireRole('admin'));

  router.get('/permissions-meta', (_req, res) => {
    res.json({
      roles: ROLES,
      allPermissions: ALL_PERMISSIONS,
      roleDefaults: ROLE_DEFAULT_PERMISSIONS
    });
  });

  router.get('/', (req, res) => {
    const roleFilter = req.query.role ? String(req.query.role) : null;
    const search = req.query.search ? `%${String(req.query.search).trim()}%` : null;

    let sql = `
      SELECT u.id, u.name, u.email, u.role, u.permissions, u.is_active, u.created_at,
             s.id AS student_id, s.student_code, s.admission_number, s.grade_level, s.section,
             t.id AS teacher_id, t.employee_code, t.department
      FROM users u
      LEFT JOIN students s ON s.user_id = u.id
      LEFT JOIN teachers t ON t.user_id = u.id
      WHERE 1=1
    `;
    const params = [];

    if (roleFilter && ROLES.includes(roleFilter)) {
      sql += ' AND u.role = ?';
      params.push(roleFilter);
    }
    if (search) {
      sql += ' AND (u.name LIKE ? OR u.email LIKE ? OR s.admission_number LIKE ?)';
      params.push(search, search, search);
    }

    sql += ' ORDER BY u.id DESC';
    const users = db.prepare(sql).all(...params);

    const parentLinksStmt = db.prepare(
      `SELECT ps.student_id, ps.relationship, s.student_code, s.admission_number, u.name AS student_name
       FROM parent_students ps
       JOIN students s ON s.id = ps.student_id
       LEFT JOIN users u ON u.id = s.user_id
       WHERE ps.parent_user_id = ?`
    );

    const enriched = users.map((u) => ({
      ...u,
      is_active: Boolean(u.is_active),
      effective_permissions: parsePermissions(u),
      has_custom_permissions: Boolean(u.permissions),
      linked_students: u.role === 'parent' ? parentLinksStmt.all(u.id) : []
    }));

    res.json({ users: enriched });
  });

  router.post('/', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || 'SchoolMax123!');
    const role = String(req.body?.role || 'student');
    const customPerms = Array.isArray(req.body?.permissions)
      ? JSON.stringify(req.body.permissions.filter((p) => ALL_PERMISSIONS.includes(p)))
      : null;

    if (!name || !email || !ROLES.includes(role)) {
      return res.status(400).json({ error: 'Valid name, email, and role are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const exists = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
    if (exists) {
      return res.status(409).json({ error: 'Email already exists' });
    }

    const hash = bcrypt.hashSync(password, 10);
    db.exec('BEGIN;');
    try {
      const result = db
        .prepare('INSERT INTO users (name, email, password_hash, role, permissions) VALUES (?, ?, ?, ?, ?)')
        .run(name, email, hash, role, customPerms);
      const userId = Number(result.lastInsertRowid);

      if (role === 'student') {
        const studentCode = req.body?.studentCode || `STU-2026-${String(userId).padStart(3, '0')}`;
        const admissionNumber =
          String(req.body?.admissionNumber || '').trim().toUpperCase() ||
          `ADM-2026-${String(userId).padStart(3, '0')}`;
        db.prepare(
          `INSERT INTO students (user_id, student_code, admission_number, grade_level, section, guardian_name, guardian_phone)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          userId,
          studentCode,
          admissionNumber,
          String(req.body?.gradeLevel || 'Grade 9'),
          String(req.body?.section || 'A'),
          String(req.body?.guardianName || ''),
          String(req.body?.guardianPhone || '')
        );
      } else if (role === 'teacher') {
        const employeeCode = req.body?.employeeCode || `EMP-${String(100 + userId)}`;
        db.prepare(
          'INSERT INTO teachers (user_id, employee_code, department, phone) VALUES (?, ?, ?, ?)'
        ).run(
          userId,
          employeeCode,
          String(req.body?.department || 'General Studies'),
          String(req.body?.phone || '')
        );
      } else if (role === 'parent' && Array.isArray(req.body?.studentIds)) {
        const linkStmt = db.prepare(
          'INSERT OR IGNORE INTO parent_students (parent_user_id, student_id, relationship) VALUES (?, ?, ?)'
        );
        for (const sid of req.body.studentIds) {
          linkStmt.run(userId, Number(sid), String(req.body?.relationship || 'Parent'));
        }
      }

      db.exec('COMMIT;');
      const created = db
        .prepare('SELECT id, name, email, role, permissions, is_active, created_at FROM users WHERE id = ?')
        .get(userId);
      return res.status(201).json({
        user: {
          ...created,
          is_active: Boolean(created.is_active),
          effective_permissions: parsePermissions(created)
        }
      });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(400).json({ error: err.message });
    }
  });

  router.patch('/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'User not found' });
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const role = req.body?.role !== undefined ? String(req.body.role) : existing.role;
    const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active;

    let permissions = existing.permissions;
    if (req.body?.permissions === null) {
      permissions = null; // reset to role default
    } else if (Array.isArray(req.body?.permissions)) {
      permissions = JSON.stringify(req.body.permissions.filter((p) => ALL_PERMISSIONS.includes(p)));
    } else if (req.body?.role !== undefined && req.body.role !== existing.role) {
      permissions = null; // reset custom permissions when role changes
    }

    if (!ROLES.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    if (id === req.user.id && (!isActive || role !== 'admin')) {
      return res.status(400).json({ error: 'Cannot deactivate yourself or remove your own admin role' });
    }

    db.prepare('UPDATE users SET name = ?, role = ?, permissions = ?, is_active = ? WHERE id = ?').run(
      name,
      role,
      permissions,
      isActive,
      id
    );

    if (req.body?.password && String(req.body.password).length >= 6) {
      const hash = bcrypt.hashSync(String(req.body.password), 10);
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, id);
    }

    const updated = db
      .prepare('SELECT id, name, email, role, permissions, is_active, created_at FROM users WHERE id = ?')
      .get(id);
    return res.json({
      user: {
        ...updated,
        is_active: Boolean(updated.is_active),
        effective_permissions: parsePermissions(updated)
      }
    });
  });

  router.post('/:id/link-student', (req, res) => {
    const parentUserId = Number(req.params.id);
    const studentId = Number(req.body?.studentId);
    const relationship = String(req.body?.relationship || 'Parent').trim();

    const parent = db.prepare('SELECT id, role FROM users WHERE id = ?').get(parentUserId);
    if (!parent || parent.role !== 'parent') {
      return res.status(400).json({ error: 'Target user must have the parent role' });
    }
    const student = db.prepare('SELECT id FROM students WHERE id = ?').get(studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    db.prepare(
      'INSERT OR REPLACE INTO parent_students (parent_user_id, student_id, relationship) VALUES (?, ?, ?)'
    ).run(parentUserId, studentId, relationship);

    return res.json({ message: 'Parent linked to student successfully' });
  });

  router.delete('/:id/link-student/:studentId', (req, res) => {
    db.prepare('DELETE FROM parent_students WHERE parent_user_id = ? AND student_id = ?').run(
      Number(req.params.id),
      Number(req.params.studentId)
    );
    return res.json({ message: 'Parent link removed' });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user.id) {
      return res.status(400).json({ error: 'Cannot delete your own account' });
    }
    const result = db.prepare('DELETE FROM users WHERE id = ?').run(id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ message: 'User deleted' });
  });

  return router;
}
