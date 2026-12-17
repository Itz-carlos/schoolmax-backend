import { Router } from 'express';

const VALID_CATEGORIES = ['Exam', 'Quiz', 'Assignment', 'Project'];

function toLetterGrade(pct) {
  if (pct >= 93) return 'A';
  if (pct >= 90) return 'A-';
  if (pct >= 87) return 'B+';
  if (pct >= 83) return 'B';
  if (pct >= 80) return 'B-';
  if (pct >= 77) return 'C+';
  if (pct >= 73) return 'C';
  if (pct >= 70) return 'C-';
  if (pct >= 60) return 'D';
  return 'F';
}

function enrichGrade(row) {
  const pct = row.max_score > 0 ? Math.round((row.score / row.max_score) * 1000) / 10 : 0;
  return {
    ...row,
    percentage: pct,
    letter_grade: toLetterGrade(pct)
  };
}

export function createGradesRouter(db, authMiddleware, access) {
  const router = Router();
  const { requireAuth, requirePermission } = authMiddleware;

  router.get('/', requireAuth, (req, res) => {
    const classId = req.query.classId ? Number(req.query.classId) : null;
    const studentId = req.query.studentId ? Number(req.query.studentId) : null;

    let sql = `
      SELECT g.*, c.code AS class_code, c.name AS class_name, c.subject, c.academic_term,
             s.student_code, s.admission_number, u.name AS student_name
      FROM grades g
      JOIN classes c ON c.id = g.class_id
      JOIN students s ON s.id = g.student_id
      LEFT JOIN users u ON u.id = s.user_id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === 'bursar') {
      return res.status(403).json({ error: 'Forbidden: finance personnel cannot access academic exam grades' });
    }

    if (req.user.role === 'teacher') {
      const teacher = access.getTeacherByUserId(req.user.id);
      if (!teacher) return res.json({ grades: [] });
      sql += ' AND c.teacher_id = ?';
      params.push(teacher.id);
    } else if (req.user.role === 'student' || req.user.role === 'parent') {
      const studentIds = access.getAccessibleStudentIds(req.user);
      if (studentIds.length === 0) return res.json({ grades: [] });
      sql += ` AND g.student_id IN (${studentIds.map(() => '?').join(',')})`;
      params.push(...studentIds);
    }

    if (classId) {
      sql += ' AND g.class_id = ?';
      params.push(classId);
    }
    if (studentId) {
      sql += ' AND g.student_id = ?';
      params.push(studentId);
    }

    sql += ' ORDER BY g.graded_at DESC, g.id DESC';
    const grades = db.prepare(sql).all(...params).map(enrichGrade);
    return res.json({ grades });
  });

  router.post('/', requireAuth, requirePermission('results:write'), (req, res) => {
    const classId = Number(req.body?.classId);
    const studentId = Number(req.body?.studentId);
    const title = String(req.body?.title || '').trim();
    const category = String(req.body?.category || 'Exam');
    const score = Number(req.body?.score);
    const maxScore = Number(req.body?.maxScore || 100);
    const gradedAt = String(req.body?.gradedAt || new Date().toISOString().slice(0, 10));
    const remarks = String(req.body?.remarks || '').trim();

    if (!classId || !studentId || !title || Number.isNaN(score) || maxScore <= 0 || score < 0) {
      return res.status(400).json({ error: 'Valid classId, studentId, title, score, and maxScore are required' });
    }
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Invalid assessment category' });
    }
    if (!access.canManageClass(req.user, classId)) {
      return res.status(403).json({ error: 'Forbidden: you do not teach this class' });
    }

    const result = db
      .prepare(
        `INSERT INTO grades (class_id, student_id, title, category, score, max_score, graded_at, graded_by_user_id, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(classId, studentId, title, category, score, maxScore, gradedAt, req.user.id, remarks);

    const created = db
      .prepare(
        `SELECT g.*, c.code AS class_code, c.name AS class_name, c.subject, c.academic_term,
                s.student_code, s.admission_number, u.name AS student_name
         FROM grades g
         JOIN classes c ON c.id = g.class_id
         JOIN students s ON s.id = g.student_id
         LEFT JOIN users u ON u.id = s.user_id
         WHERE g.id = ?`
      )
      .get(result.lastInsertRowid);

    return res.status(201).json({ grade: enrichGrade(created) });
  });

  router.delete('/:id', requireAuth, requirePermission('results:write'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM grades WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Grade record not found' });
    }
    if (!access.canManageClass(req.user, existing.class_id)) {
      return res.status(403).json({ error: 'Forbidden: you do not teach this class' });
    }

    db.prepare('DELETE FROM grades WHERE id = ?').run(id);
    return res.json({ message: 'Grade deleted' });
  });

  return router;
}
