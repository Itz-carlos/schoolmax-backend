import { Router } from 'express';
import bcrypt from 'bcryptjs';

export function createTeachersRouter(db, authMiddleware) {
  const router = Router();
  const { requireAuth, requireRole } = authMiddleware;

  router.get('/', requireAuth, (req, res) => {
    const teachers = db
      .prepare(
        `SELECT t.*, u.name, u.email, u.is_active,
                COUNT(c.id) AS class_count
         FROM teachers t
         LEFT JOIN users u ON u.id = t.user_id
         LEFT JOIN classes c ON c.teacher_id = t.id
         GROUP BY t.id
         ORDER BY t.id DESC`
      )
      .all();

    return res.json({ teachers });
  });

  router.post('/', requireAuth, requireRole('admin'), (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || 'Teacher123!');
    const department = String(req.body?.department || '').trim();
    const phone = String(req.body?.phone || '').trim();

    if (!name || !email || !department) {
      return res.status(400).json({ error: 'Name, email, and department are required' });
    }

    const exists = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
    if (exists) {
      return res.status(409).json({ error: 'Email already in use' });
    }

    const hash = bcrypt.hashSync(password, 10);
    db.exec('BEGIN;');
    try {
      const userRes = db
        .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
        .run(name, email, hash, 'teacher');
      const userId = Number(userRes.lastInsertRowid);
      const empCode = String(req.body?.employee_code || '').trim() || `EMP-${100 + userId}`;

      const tRes = db
        .prepare('INSERT INTO teachers (user_id, employee_code, department, phone) VALUES (?, ?, ?, ?)')
        .run(userId, empCode, department, phone);

      db.exec('COMMIT;');
      const created = db
        .prepare(
          `SELECT t.*, u.name, u.email FROM teachers t JOIN users u ON u.id = t.user_id WHERE t.id = ?`
        )
        .get(tRes.lastInsertRowid);
      return res.status(201).json({ teacher: created });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(400).json({ error: err.message });
    }
  });

  router.patch('/:id', requireAuth, requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM teachers WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Teacher not found' });
    }

    db.exec('BEGIN;');
    try {
      if (existing.user_id && req.body?.name) {
        db.prepare('UPDATE users SET name = ? WHERE id = ?').run(
          String(req.body.name).trim(),
          existing.user_id
        );
      }

      db.prepare('UPDATE teachers SET department = ?, phone = ? WHERE id = ?').run(
        req.body?.department ?? existing.department,
        req.body?.phone ?? existing.phone,
        id
      );

      db.exec('COMMIT;');
      const updated = db
        .prepare(
          `SELECT t.*, u.name, u.email FROM teachers t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ?`
        )
        .get(id);
      return res.json({ teacher: updated });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(400).json({ error: err.message });
    }
  });

  router.delete('/:id', requireAuth, requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const teacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(id);
    if (!teacher) {
      return res.status(404).json({ error: 'Teacher not found' });
    }

    db.exec('BEGIN;');
    try {
      db.prepare('DELETE FROM teachers WHERE id = ?').run(id);
      if (teacher.user_id) {
        db.prepare('DELETE FROM users WHERE id = ?').run(teacher.user_id);
      }
      db.exec('COMMIT;');
      return res.json({ message: 'Teacher deleted' });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(400).json({ error: err.message });
    }
  });

  return router;
}
