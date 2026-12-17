import { Router } from 'express';
import { hasPermission } from '../middleware/auth.js';

export function createFeesRouter(db, authMiddleware, access) {
  const router = Router();
  const { requireAuth, requirePermission } = authMiddleware;

  function withTotal(row) {
    const total =
      Number(row.tuition_fee || 0) +
      Number(row.lab_fee || 0) +
      Number(row.library_fee || 0) +
      Number(row.sports_fee || 0) +
      Number(row.exam_fee || 0) +
      Number(row.other_fee || 0);
    return { ...row, total_amount: Math.round(total * 100) / 100 };
  }

  // Fee Structure (viewable by all authenticated users)
  router.get('/structures', requireAuth, (req, res) => {
    const grade = req.query.gradeLevel ? String(req.query.gradeLevel) : null;
    const term = req.query.academicTerm ? String(req.query.academicTerm) : null;

    let sql = 'SELECT * FROM fee_structures WHERE 1=1';
    const params = [];
    if (grade) {
      sql += ' AND grade_level = ?';
      params.push(grade);
    }
    if (term) {
      sql += ' AND academic_term = ?';
      params.push(term);
    }
    sql += ' ORDER BY academic_term DESC, grade_level ASC';
    const structures = db.prepare(sql).all(...params).map(withTotal);
    return res.json({ structures });
  });

  router.post('/structures', requireAuth, requirePermission('fees:write'), (req, res) => {
    const academicTerm = String(req.body?.academic_term || 'Fall 2026').trim();
    const gradeLevel = String(req.body?.grade_level || '').trim();
    const tuitionFee = Number(req.body?.tuition_fee || 0);
    const labFee = Number(req.body?.lab_fee || 0);
    const libraryFee = Number(req.body?.library_fee || 0);
    const sportsFee = Number(req.body?.sports_fee || 0);
    const examFee = Number(req.body?.exam_fee || 0);
    const otherFee = Number(req.body?.other_fee || 0);
    const dueDate = String(req.body?.due_date || '2026-10-15').trim();
    const notes = String(req.body?.notes || '').trim();

    if (!gradeLevel) {
      return res.status(400).json({ error: 'Grade level is required' });
    }

    db.prepare(
      `INSERT INTO fee_structures
       (academic_term, grade_level, tuition_fee, lab_fee, library_fee, sports_fee, exam_fee, other_fee, due_date, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(academic_term, grade_level) DO UPDATE SET
         tuition_fee = excluded.tuition_fee,
         lab_fee = excluded.lab_fee,
         library_fee = excluded.library_fee,
         sports_fee = excluded.sports_fee,
         exam_fee = excluded.exam_fee,
         other_fee = excluded.other_fee,
         due_date = excluded.due_date,
         notes = excluded.notes,
         updated_at = datetime('now')`
    ).run(academicTerm, gradeLevel, tuitionFee, labFee, libraryFee, sportsFee, examFee, otherFee, dueDate, notes);

    const saved = db
      .prepare('SELECT * FROM fee_structures WHERE academic_term = ? AND grade_level = ?')
      .get(academicTerm, gradeLevel);

    return res.status(201).json({ structure: withTotal(saved) });
  });

  router.delete('/structures/:id', requireAuth, requirePermission('fees:write'), (req, res) => {
    const result = db.prepare('DELETE FROM fee_structures WHERE id = ?').run(Number(req.params.id));
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Fee structure not found' });
    }
    return res.json({ message: 'Fee structure deleted' });
  });

  // Fee Statements (strictly scoped by role / fees:read permission)
  router.get('/statements', requireAuth, (req, res) => {
    const canReadAll = hasPermission(req.user, 'fees:read');
    const canReadOwn = hasPermission(req.user, 'fees:read_own');

    if (!canReadAll && !canReadOwn) {
      return res.status(403).json({
        error: 'Forbidden: you are not authorized to access student fee statements'
      });
    }

    const requestedStudentId = req.query.studentId ? Number(req.query.studentId) : null;
    if (requestedStudentId && !access.canAccessStudentFees(req.user, requestedStudentId)) {
      return res.status(403).json({
        error: 'Forbidden: you cannot access fee statements for this student'
      });
    }

    let studentRows;
    if (requestedStudentId) {
      studentRows = db
        .prepare(
          `SELECT s.id, s.student_code, s.admission_number, s.grade_level, s.section,
                  COALESCE(u.name, 'Pending Portal Activation') AS student_name, u.email
           FROM students s
           LEFT JOIN users u ON u.id = s.user_id
           WHERE s.id = ?`
        )
        .all(requestedStudentId);
    } else if (canReadAll) {
      studentRows = db
        .prepare(
          `SELECT s.id, s.student_code, s.admission_number, s.grade_level, s.section,
                  COALESCE(u.name, 'Pending Portal Activation') AS student_name, u.email
           FROM students s
           LEFT JOIN users u ON u.id = s.user_id
           ORDER BY s.id ASC`
        )
        .all();
    } else {
      const ownIds = access.getAccessibleStudentIds(req.user);
      if (ownIds.length === 0) {
        return res.json({ statements: [] });
      }
      studentRows = db
        .prepare(
          `SELECT s.id, s.student_code, s.admission_number, s.grade_level, s.section,
                  COALESCE(u.name, 'Pending Portal Activation') AS student_name, u.email
           FROM students s
           LEFT JOIN users u ON u.id = s.user_id
           WHERE s.id IN (${ownIds.map(() => '?').join(',')})
           ORDER BY s.id ASC`
        )
        .all(...ownIds);
    }

    const invoicesStmt = db.prepare(
      'SELECT * FROM fee_invoices WHERE student_id = ? ORDER BY created_at DESC, id DESC'
    );
    const paymentsStmt = db.prepare(
      'SELECT * FROM fee_payments WHERE student_id = ? ORDER BY paid_at DESC, id DESC'
    );

    const statements = studentRows.map((st) => {
      const invoices = invoicesStmt.all(st.id);
      const payments = paymentsStmt.all(st.id);
      const totalBilled = invoices.reduce((s, i) => s + Number(i.amount_due), 0);
      const totalDiscount = invoices.reduce((s, i) => s + Number(i.discount_amount || 0), 0);
      const netPayable = Math.max(0, totalBilled - totalDiscount);
      const totalPaid = payments.reduce((s, p) => s + Number(p.amount_paid), 0);
      const balance = Math.max(0, Math.round((netPayable - totalPaid) * 100) / 100);
      const status = netPayable === 0 ? 'no_charges' : balance <= 0 ? 'paid' : totalPaid > 0 ? 'partial' : 'unpaid';

      return {
        student: st,
        summary: {
          totalBilled,
          totalDiscount,
          netPayable,
          totalPaid,
          balance,
          status
        },
        invoices,
        payments
      };
    });

    return res.json({ statements });
  });

  // Create a fee invoice for a student (or bill a whole grade from a fee structure)
  router.post('/invoices', requireAuth, requirePermission('fees:write'), (req, res) => {
    const academicTerm = String(req.body?.academic_term || 'Fall 2026').trim();
    const description = String(req.body?.description || '').trim();
    const dueDate = String(req.body?.due_date || '2026-10-15').trim();
    const discountAmount = Number(req.body?.discount_amount || 0);

    if (req.body?.studentId) {
      const studentId = Number(req.body.studentId);
      const amountDue = Number(req.body?.amount_due);
      if (!description || Number.isNaN(amountDue) || amountDue <= 0) {
        return res.status(400).json({ error: 'Valid studentId, description, and positive amount_due are required' });
      }
      const student = db.prepare('SELECT id FROM students WHERE id = ?').get(studentId);
      if (!student) return res.status(404).json({ error: 'Student not found' });

      const result = db
        .prepare(
          `INSERT INTO fee_invoices (student_id, academic_term, description, amount_due, discount_amount, due_date, created_by_user_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(studentId, academicTerm, description, amountDue, discountAmount, dueDate, req.user.id);

      const invoice = db.prepare('SELECT * FROM fee_invoices WHERE id = ?').get(result.lastInsertRowid);
      return res.status(201).json({ invoice });
    }

    // Bulk bill from fee structure by grade_level
    const gradeLevel = String(req.body?.grade_level || '').trim();
    if (!gradeLevel) {
      return res.status(400).json({ error: 'Provide either studentId or grade_level to generate invoices' });
    }
    const fsRow = db
      .prepare('SELECT * FROM fee_structures WHERE academic_term = ? AND grade_level = ?')
      .get(academicTerm, gradeLevel);
    if (!fsRow) {
      return res.status(404).json({ error: `No fee structure defined for ${gradeLevel} (${academicTerm})` });
    }

    const total = withTotal(fsRow).total_amount;
    const students = db
      .prepare("SELECT id FROM students WHERE grade_level = ? AND status = 'active'")
      .all(gradeLevel);

    const insertInv = db.prepare(
      `INSERT INTO fee_invoices (student_id, academic_term, description, amount_due, discount_amount, due_date, created_by_user_id)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    );

    db.exec('BEGIN;');
    try {
      for (const st of students) {
        insertInv.run(
          st.id,
          academicTerm,
          description || `${academicTerm} Tuition & Fees (${gradeLevel})`,
          total,
          fsRow.due_date,
          req.user.id
        );
      }
      db.exec('COMMIT;');
      return res.status(201).json({ message: `Generated ${students.length} invoice(s) for ${gradeLevel}` });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(400).json({ error: err.message });
    }
  });

  // Record a payment
  router.post('/payments', requireAuth, requirePermission('fees:write'), (req, res) => {
    const studentId = Number(req.body?.studentId);
    const invoiceId = req.body?.invoiceId ? Number(req.body.invoiceId) : null;
    const amountPaid = Number(req.body?.amount_paid);
    const paymentMethod = String(req.body?.payment_method || 'Bank Transfer').trim();
    const reference = String(req.body?.reference || '').trim();
    const paidAt = String(req.body?.paid_at || new Date().toISOString().slice(0, 10));
    const notes = String(req.body?.notes || '').trim();

    if (!studentId || Number.isNaN(amountPaid) || amountPaid <= 0) {
      return res.status(400).json({ error: 'Valid studentId and positive amount_paid are required' });
    }

    const student = db.prepare('SELECT id FROM students WHERE id = ?').get(studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const nextSeq = (db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS next FROM fee_payments').get().next) || 1;
    const receiptNumber = `RCP-2026-${String(nextSeq).padStart(4, '0')}-${Math.floor(100 + Math.random() * 900)}`;

    const result = db
      .prepare(
        `INSERT INTO fee_payments
         (student_id, invoice_id, receipt_number, amount_paid, payment_method, reference, paid_at, recorded_by_user_id, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(studentId, invoiceId, receiptNumber, amountPaid, paymentMethod, reference, paidAt, req.user.id, notes);

    const payment = db.prepare('SELECT * FROM fee_payments WHERE id = ?').get(result.lastInsertRowid);
    return res.status(201).json({ payment });
  });

  return router;
}
