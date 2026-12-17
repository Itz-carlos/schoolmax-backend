import { Router } from 'express';

export function createClassesRouter(db, authMiddleware, access) {
  const router = Router();
  const { requireAuth, requireRole } = authMiddleware;

  router.get('/', requireAuth, (req, res) => {
    const { role, id: userId } = req.user;

    let sql = `
      SELECT c.*, u.name AS teacher_name, t.employee_code,
             COUNT(DISTINCT e.student_id) AS student_count
      FROM classes c
      LEFT JOIN teachers t ON t.id = c.teacher_id
      LEFT JOIN users u ON u.id = t.user_id
      LEFT JOIN enrollments e ON e.class_id = c.id
    `;
    const params = [];

    if (role === 'teacher') {
      const teacher = access.getTeacherByUserId(userId);
      if (!teacher) return res.json({ classes: [] });
      sql += ' WHERE c.teacher_id = ?';
      params.push(teacher.id);
    } else if (role === 'student' || role === 'parent') {
      const studentIds = access.getAccessibleStudentIds(req.user);
      if (studentIds.length === 0) return res.json({ classes: [] });
      sql += ` WHERE c.id IN (SELECT DISTINCT class_id FROM enrollments WHERE student_id IN (${studentIds.map(() => '?').join(',')}))`;
      params.push(...studentIds);
    }

    sql += ' GROUP BY c.id ORDER BY c.code';
    const classes = db.prepare(sql).all(...params);
    return res.json({ classes });
  });

  router.get('/:id/roster', requireAuth, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(classId);
    if (!cls) {
      return res.status(404).json({ error: 'Class not found' });
    }

    if (req.user.role === 'teacher' && !access.canManageClass(req.user, classId)) {
      return res.status(403).json({ error: 'Forbidden: you are not assigned to this class' });
    }

    if (req.user.role === 'student' || req.user.role === 'parent') {
      const studentIds = access.getAccessibleStudentIds(req.user);
      if (studentIds.length === 0) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const enrolled = db
        .prepare(
          `SELECT 1 FROM enrollments WHERE class_id = ? AND student_id IN (${studentIds.map(() => '?').join(',')})`
        )
        .get(classId, ...studentIds);
      if (!enrolled) {
        return res.status(403).json({ error: 'Forbidden: not enrolled in this class' });
      }
    }

    const students = db
      .prepare(
        `SELECT s.id, s.student_code, s.grade_level, s.section, u.name, u.email
         FROM enrollments e
         JOIN students s ON s.id = e.student_id
         LEFT JOIN users u ON u.id = s.user_id
         WHERE e.class_id = ?
         ORDER BY u.name`
      )
      .all(classId);

    return res.json({ class: cls, students });
  });

  router.post('/', requireAuth, requireRole('admin'), (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const subject = String(req.body?.subject || '').trim();
    const gradeLevel = String(req.body?.grade_level || 'Grade 10').trim();
    const schedule = String(req.body?.schedule || '').trim();
    const room = String(req.body?.room || '').trim();
    const teacherId = req.body?.teacher_id ? Number(req.body.teacher_id) : null;
    const academicTerm = String(req.body?.academic_term || 'Fall 2026').trim();

    if (!code || !name || !subject || !schedule || !room) {
      return res.status(400).json({ error: 'Code, name, subject, schedule, and room are required' });
    }

    try {
      const result = db
        .prepare(
          `INSERT INTO classes (code, name, subject, grade_level, schedule, room, teacher_id, academic_term)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(code, name, subject, gradeLevel, schedule, room, teacherId, academicTerm);

      const created = db.prepare('SELECT * FROM classes WHERE id = ?').get(result.lastInsertRowid);
      return res.status(201).json({ class: created });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.patch('/:id', requireAuth, requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM classes WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Class not found' });
    }

    try {
      db.prepare(
        `UPDATE classes
         SET name = ?, subject = ?, grade_level = ?, schedule = ?, room = ?, teacher_id = ?, academic_term = ?
         WHERE id = ?`
      ).run(
        req.body?.name ?? existing.name,
        req.body?.subject ?? existing.subject,
        req.body?.grade_level ?? existing.grade_level,
        req.body?.schedule ?? existing.schedule,
        req.body?.room ?? existing.room,
        req.body?.teacher_id !== undefined ? (req.body.teacher_id ? Number(req.body.teacher_id) : null) : existing.teacher_id,
        req.body?.academic_term ?? existing.academic_term,
        id
      );

      const updated = db.prepare('SELECT * FROM classes WHERE id = ?').get(id);
      return res.json({ class: updated });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.post('/:id/enroll', requireAuth, requireRole('admin'), (req, res) => {
    const classId = Number(req.params.id);
    const studentId = Number(req.body?.studentId);

    const cls = db.prepare('SELECT id FROM classes WHERE id = ?').get(classId);
    const student = db.prepare('SELECT id FROM students WHERE id = ?').get(studentId);
    if (!cls || !student) {
      return res.status(404).json({ error: 'Class or student not found' });
    }

    db.prepare('INSERT OR IGNORE INTO enrollments (class_id, student_id) VALUES (?, ?)').run(
      classId,
      studentId
    );
    return res.json({ message: 'Student enrolled in class' });
  });

  router.delete('/:id/enroll/:studentId', requireAuth, requireRole('admin'), (req, res) => {
    db.prepare('DELETE FROM enrollments WHERE class_id = ? AND student_id = ?').run(
      Number(req.params.id),
      Number(req.params.studentId)
    );
    return res.json({ message: 'Student removed from class' });
  });

  router.delete('/:id', requireAuth, requireRole('admin'), (req, res) => {
    const result = db.prepare('DELETE FROM classes WHERE id = ?').run(Number(req.params.id));
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Class not found' });
    }
    return res.json({ message: 'Class deleted' });
  });

  return router;
}
