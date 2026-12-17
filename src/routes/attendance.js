import { Router } from 'express';

const VALID_STATUSES = ['present', 'absent', 'late', 'excused'];

export function createAttendanceRouter(db, authMiddleware, access) {
  const router = Router();
  const { requireAuth, requireRole } = authMiddleware;

  router.get('/', requireAuth, (req, res) => {
    if (req.user.role === 'bursar') {
      return res.status(403).json({ error: 'Forbidden: finance personnel cannot access academic attendance logs' });
    }
    const classId = req.query.classId ? Number(req.query.classId) : null;
    const date = req.query.date ? String(req.query.date) : null;
    const studentId = req.query.studentId ? Number(req.query.studentId) : null;

    let sql = `
      SELECT a.*, c.code AS class_code, c.name AS class_name,
             s.student_code, u.name AS student_name
      FROM attendance a
      JOIN classes c ON c.id = a.class_id
      JOIN students s ON s.id = a.student_id
      LEFT JOIN users u ON u.id = s.user_id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === 'teacher') {
      const teacher = access.getTeacherByUserId(req.user.id);
      if (!teacher) return res.json({ records: [] });
      sql += ' AND c.teacher_id = ?';
      params.push(teacher.id);
    } else if (req.user.role === 'student' || req.user.role === 'parent') {
      const studentIds = access.getAccessibleStudentIds(req.user);
      if (studentIds.length === 0) return res.json({ records: [] });
      sql += ` AND a.student_id IN (${studentIds.map(() => '?').join(',')})`;
      params.push(...studentIds);
    }

    if (classId) {
      sql += ' AND a.class_id = ?';
      params.push(classId);
    }
    if (date) {
      sql += ' AND a.date = ?';
      params.push(date);
    }
    if (studentId) {
      sql += ' AND a.student_id = ?';
      params.push(studentId);
    }

    sql += ' ORDER BY a.date DESC, u.name ASC';
    const records = db.prepare(sql).all(...params);
    return res.json({ records });
  });

  router.post('/mark', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
    const classId = Number(req.body?.classId);
    const date = String(req.body?.date || '').trim();
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

    if (!classId || !date || entries.length === 0) {
      return res.status(400).json({ error: 'classId, date, and attendance entries are required' });
    }

    if (!access.canManageClass(req.user, classId)) {
      return res.status(403).json({ error: 'Forbidden: you do not teach this class' });
    }

    const upsert = db.prepare(`
      INSERT INTO attendance (class_id, student_id, date, status, notes, marked_by_user_id, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(class_id, student_id, date) DO UPDATE SET
        status = excluded.status,
        notes = excluded.notes,
        marked_by_user_id = excluded.marked_by_user_id,
        updated_at = datetime('now')
    `);

    db.exec('BEGIN;');
    try {
      for (const entry of entries) {
        const status = String(entry.status || 'present');
        if (!VALID_STATUSES.includes(status)) {
          throw new Error(`Invalid attendance status: ${status}`);
        }
        upsert.run(
          classId,
          Number(entry.studentId),
          date,
          status,
          String(entry.notes || ''),
          req.user.id
        );
      }
      db.exec('COMMIT;');
      return res.json({ message: `Saved attendance for ${entries.length} student(s)` });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(400).json({ error: err.message });
    }
  });

  return router;
}
