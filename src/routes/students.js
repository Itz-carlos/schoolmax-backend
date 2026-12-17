import { Router } from 'express';
import bcrypt from 'bcryptjs';

export function createStudentsRouter(db, authMiddleware, access) {
  const router = Router();
  const { requireAuth, requirePermission } = authMiddleware;

  router.get('/', requireAuth, (req, res) => {
    const search = req.query.search ? `%${String(req.query.search).trim()}%` : null;
    const gradeFilter = req.query.gradeLevel ? String(req.query.gradeLevel) : null;

    let sql = `
      SELECT s.*, COALESCE(u.name, 'Pending Portal Activation') AS name, u.email, u.is_active
      FROM students s
      LEFT JOIN users u ON u.id = s.user_id
      WHERE 1=1
    `;
    const params = [];

    const accessibleIds = access.getAccessibleStudentIds(req.user);
    if (accessibleIds !== null) {
      if (accessibleIds.length === 0) {
        return res.json({ students: [] });
      }
      sql += ` AND s.id IN (${accessibleIds.map(() => '?').join(',')})`;
      params.push(...accessibleIds);
    }

    if (search) {
      sql += ' AND (u.name LIKE ? OR u.email LIKE ? OR s.student_code LIKE ? OR s.admission_number LIKE ?)';
      params.push(search, search, search, search);
    }
    if (gradeFilter) {
      sql += ' AND s.grade_level = ?';
      params.push(gradeFilter);
    }

    sql += ' ORDER BY s.id DESC';
    const students = db.prepare(sql).all(...params);
    return res.json({ students });
  });

  router.get('/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    if (!access.canAccessStudent(req.user, id)) {
      return res.status(403).json({ error: 'Forbidden: cannot view this student record' });
    }

    const student = db
      .prepare(
        `SELECT s.*, COALESCE(u.name, 'Pending Portal Activation') AS name, u.email, u.is_active
         FROM students s
         LEFT JOIN users u ON u.id = s.user_id
         WHERE s.id = ?`
      )
      .get(id);

    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const classes = db
      .prepare(
        `SELECT c.id, c.code, c.name, c.subject, c.schedule, c.room
         FROM enrollments e
         JOIN classes c ON c.id = e.class_id
         WHERE e.student_id = ?`
      )
      .all(id);

    return res.json({ student, classes });
  });

  router.post('/', requireAuth, requirePermission('students:write'), (req, res) => {
    const createPortalAccount = req.body?.createPortalAccount !== false;
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || 'Student123!');
    const gradeLevel = String(req.body?.grade_level || 'Grade 9').trim();
    const section = String(req.body?.section || 'A').trim();
    const guardianName = String(req.body?.guardian_name || '').trim();
    const guardianPhone = String(req.body?.guardian_phone || '').trim();
    const dateOfBirth = String(req.body?.date_of_birth || '').trim();
    const customAdmission = String(req.body?.admission_number || '').trim().toUpperCase();

    if (createPortalAccount && (!name || !email)) {
      return res.status(400).json({ error: 'Student name and email are required when creating a portal account' });
    }

    if (email) {
      const exists = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
      if (exists) {
        return res.status(409).json({ error: 'Email already in use' });
      }
    }

    db.exec('BEGIN;');
    try {
      let userId = null;
      if (createPortalAccount) {
        const hash = bcrypt.hashSync(password, 10);
        const userRes = db
          .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
          .run(name, email, hash, 'student');
        userId = Number(userRes.lastInsertRowid);
      }

      const nextNum = (db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS next FROM students').get().next) || 1;
      const studentCode =
        String(req.body?.student_code || '').trim() || `STU-2026-${String(nextNum).padStart(3, '0')}`;
      const admissionNumber =
        customAdmission || `ADM-2026-${String(nextNum).padStart(3, '0')}`;

      const stuRes = db
        .prepare(
          `INSERT INTO students (user_id, student_code, admission_number, grade_level, section, date_of_birth, guardian_name, guardian_phone)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(userId, studentCode, admissionNumber, gradeLevel, section, dateOfBirth, guardianName, guardianPhone);

      db.exec('COMMIT;');
      const created = db
        .prepare(
          `SELECT s.*, COALESCE(u.name, 'Pending Portal Activation') AS name, u.email
           FROM students s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?`
        )
        .get(stuRes.lastInsertRowid);
      return res.status(201).json({ student: created });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(400).json({ error: err.message });
    }
  });

  router.patch('/:id', requireAuth, requirePermission('students:write'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Student not found' });
    }

    db.exec('BEGIN;');
    try {
      if (existing.user_id && req.body?.name) {
        db.prepare('UPDATE users SET name = ? WHERE id = ?').run(
          String(req.body.name).trim(),
          existing.user_id
        );
      }

      db.prepare(
        `UPDATE students
         SET admission_number = ?, grade_level = ?, section = ?, date_of_birth = ?, guardian_name = ?, guardian_phone = ?, status = ?
         WHERE id = ?`
      ).run(
        req.body?.admission_number ? String(req.body.admission_number).trim().toUpperCase() : existing.admission_number,
        req.body?.grade_level ?? existing.grade_level,
        req.body?.section ?? existing.section,
        req.body?.date_of_birth ?? existing.date_of_birth,
        req.body?.guardian_name ?? existing.guardian_name,
        req.body?.guardian_phone ?? existing.guardian_phone,
        req.body?.status ?? existing.status,
        id
      );

      db.exec('COMMIT;');
      const updated = db
        .prepare(
          `SELECT s.*, COALESCE(u.name, 'Pending Portal Activation') AS name, u.email
           FROM students s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?`
        )
        .get(id);
      return res.json({ student: updated });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(400).json({ error: err.message });
    }
  });

  router.delete('/:id', requireAuth, requirePermission('students:write'), (req, res) => {
    const id = Number(req.params.id);
    const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    db.exec('BEGIN;');
    try {
      db.prepare('DELETE FROM students WHERE id = ?').run(id);
      if (student.user_id) {
        db.prepare('DELETE FROM users WHERE id = ?').run(student.user_id);
      }
      db.exec('COMMIT;');
      return res.json({ message: 'Student deleted' });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(400).json({ error: err.message });
    }
  });

  return router;
}
