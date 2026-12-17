import { Router } from 'express';

export function createDashboardRouter(db, authMiddleware, access) {
  const router = Router();
  const { requireAuth } = authMiddleware;

  router.get('/', requireAuth, (req, res) => {
    const { role, id: userId } = req.user;

    const unreadMessages = db
      .prepare('SELECT COUNT(*) AS count FROM messages WHERE recipient_user_id = ? AND is_read = 0')
      .get(userId).count;

    const memosCount = db.prepare('SELECT COUNT(*) AS count FROM memos').get().count;

    if (role === 'admin' || role === 'bursar') {
      const billedRow = db
        .prepare('SELECT COALESCE(SUM(amount_due - discount_amount), 0) AS total_billed FROM fee_invoices')
        .get();
      const paidRow = db
        .prepare('SELECT COALESCE(SUM(amount_paid), 0) AS total_paid FROM fee_payments')
        .get();
      const totalBilled = Number(billedRow.total_billed || 0);
      const totalPaid = Number(paidRow.total_paid || 0);

      const stats = {
        totalStudents: db.prepare('SELECT COUNT(*) AS count FROM students').get().count,
        totalTeachers: db.prepare('SELECT COUNT(*) AS count FROM teachers').get().count,
        totalClasses: db.prepare('SELECT COUNT(*) AS count FROM classes').get().count,
        attendanceRate: computeAttendanceRate(db),
        totalBilled,
        totalPaid,
        outstandingFees: Math.max(0, totalBilled - totalPaid),
        unreadMessages,
        memosCount
      };

      const recentGrades =
        role === 'admin'
          ? db
              .prepare(
                `SELECT g.id, g.title, g.score, g.max_score, g.graded_at,
                        u.name AS student_name, c.code AS class_code, c.name AS class_name
                 FROM grades g
                 JOIN students s ON s.id = g.student_id
                 LEFT JOIN users u ON u.id = s.user_id
                 JOIN classes c ON c.id = g.class_id
                 ORDER BY g.id DESC LIMIT 6`
              )
              .all()
          : [];

      const recentPayments = db
        .prepare(
          `SELECT p.id, p.receipt_number, p.amount_paid, p.payment_method, p.paid_at,
                  s.admission_number, COALESCE(u.name, s.student_code) AS student_name
           FROM fee_payments p
           JOIN students s ON s.id = p.student_id
           LEFT JOIN users u ON u.id = s.user_id
           ORDER BY p.id DESC LIMIT 6`
        )
        .all();

      const recentAttendance =
        role === 'admin'
          ? db
              .prepare(
                `SELECT a.id, a.date, a.status, u.name AS student_name, c.code AS class_code
                 FROM attendance a
                 JOIN students s ON s.id = a.student_id
                 LEFT JOIN users u ON u.id = s.user_id
                 JOIN classes c ON c.id = a.class_id
                 ORDER BY a.date DESC, a.id DESC LIMIT 6`
              )
              .all()
          : [];

      return res.json({ role, stats, recentGrades, recentAttendance, recentPayments });
    }

    if (role === 'teacher') {
      const teacher = access.getTeacherByUserId(userId);
      const classes = teacher
        ? db
            .prepare(
              `SELECT c.*, COUNT(e.student_id) AS student_count
               FROM classes c
               LEFT JOIN enrollments e ON e.class_id = c.id
               WHERE c.teacher_id = ?
               GROUP BY c.id`
            )
            .all(teacher.id)
        : [];

      const studentIds = access.getAccessibleStudentIds(req.user);
      const stats = {
        assignedClasses: classes.length,
        totalStudents: studentIds.length,
        gradesRecorded: db
          .prepare('SELECT COUNT(*) AS count FROM grades WHERE graded_by_user_id = ?')
          .get(userId).count,
        attendanceMarked: db
          .prepare('SELECT COUNT(*) AS count FROM attendance WHERE marked_by_user_id = ?')
          .get(userId).count,
        unreadMessages,
        memosCount
      };

      return res.json({ role, stats, classes });
    }

    // Student or Parent
    const studentIds = access.getAccessibleStudentIds(req.user);
    if (studentIds.length === 0) {
      return res.json({
        role,
        stats: {
          enrolledClasses: 0,
          attendanceRate: 100,
          averageScore: 0,
          linkedStudents: 0,
          feeBalance: 0,
          unreadMessages
        },
        recentGrades: [],
        recentAttendance: []
      });
    }

    const placeholders = studentIds.map(() => '?').join(',');
    const enrolledClasses = db
      .prepare(`SELECT COUNT(DISTINCT class_id) AS count FROM enrollments WHERE student_id IN (${placeholders})`)
      .get(...studentIds).count;

    const gradeStats = db
      .prepare(
        `SELECT AVG((score / max_score) * 100.0) AS avg_pct, COUNT(*) AS count
         FROM grades WHERE student_id IN (${placeholders})`
      )
      .get(...studentIds);

    const billed = db
      .prepare(
        `SELECT COALESCE(SUM(amount_due - discount_amount), 0) AS total
         FROM fee_invoices WHERE student_id IN (${placeholders})`
      )
      .get(...studentIds).total;

    const paid = db
      .prepare(
        `SELECT COALESCE(SUM(amount_paid), 0) AS total
         FROM fee_payments WHERE student_id IN (${placeholders})`
      )
      .get(...studentIds).total;

    const recentGrades = db
      .prepare(
        `SELECT g.id, g.title, g.category, g.score, g.max_score, g.graded_at,
                c.code AS class_code, c.name AS class_name, u.name AS student_name
         FROM grades g
         JOIN classes c ON c.id = g.class_id
         JOIN students s ON s.id = g.student_id
         LEFT JOIN users u ON u.id = s.user_id
         WHERE g.student_id IN (${placeholders})
         ORDER BY g.graded_at DESC, g.id DESC LIMIT 6`
      )
      .all(...studentIds);

    const recentAttendance = db
      .prepare(
        `SELECT a.id, a.date, a.status, a.notes, c.code AS class_code, c.name AS class_name, u.name AS student_name
         FROM attendance a
         JOIN classes c ON c.id = a.class_id
         JOIN students s ON s.id = a.student_id
         LEFT JOIN users u ON u.id = s.user_id
         WHERE a.student_id IN (${placeholders})
         ORDER BY a.date DESC, a.id DESC LIMIT 6`
      )
      .all(...studentIds);

    return res.json({
      role,
      stats: {
        linkedStudents: studentIds.length,
        enrolledClasses,
        averageScore: gradeStats.avg_pct ? Math.round(gradeStats.avg_pct * 10) / 10 : 0,
        attendanceRate: computeAttendanceRate(db, studentIds),
        feeBalance: Math.max(0, Number(billed) - Number(paid)),
        unreadMessages
      },
      recentGrades,
      recentAttendance
    });
  });

  return router;
}

function computeAttendanceRate(db, studentIds = null) {
  let row;
  if (studentIds && studentIds.length > 0) {
    const placeholders = studentIds.map(() => '?').join(',');
    row = db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status IN ('present', 'late') THEN 1 ELSE 0 END) AS attended
         FROM attendance WHERE student_id IN (${placeholders})`
      )
      .get(...studentIds);
  } else {
    row = db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status IN ('present', 'late') THEN 1 ELSE 0 END) AS attended
         FROM attendance`
      )
      .get();
  }
  if (!row || !row.total) return 100;
  return Math.round((row.attended / row.total) * 1000) / 10;
}
