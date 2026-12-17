import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';

export const ROLE_DEFAULT_PERMISSIONS = {
  admin: [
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
  ],
  bursar: [
    'students:read',
    'fees:read',
    'fees:write',
    'memos:upload',
    'messages:send'
  ],
  teacher: [
    'students:read',
    'attendance:write',
    'results:read',
    'results:write',
    'memos:upload',
    'messages:send'
  ],
  student: [
    'results:read',
    'fees:read_own',
    'messages:send'
  ],
  parent: [
    'results:read',
    'fees:read_own',
    'messages:send'
  ]
};

/**
 * Initialize SQLite database, run idempotent schema migrations, and seed demo data.
 */
export function createDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');

  migrateLegacyUsersTableIfNeeded(db);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'bursar', 'teacher', 'student', 'parent')),
      permissions TEXT DEFAULT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      student_code TEXT NOT NULL UNIQUE,
      admission_number TEXT UNIQUE,
      grade_level TEXT NOT NULL,
      section TEXT NOT NULL DEFAULT 'A',
      date_of_birth TEXT DEFAULT '',
      guardian_name TEXT DEFAULT '',
      guardian_phone TEXT DEFAULT '',
      enrollment_date TEXT NOT NULL DEFAULT (date('now')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive', 'graduated'))
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      employee_code TEXT NOT NULL UNIQUE,
      department TEXT NOT NULL,
      phone TEXT DEFAULT '',
      hire_date TEXT NOT NULL DEFAULT (date('now'))
    );

    CREATE TABLE IF NOT EXISTS parent_students (
      parent_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      relationship TEXT NOT NULL DEFAULT 'Parent',
      PRIMARY KEY (parent_user_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      subject TEXT NOT NULL,
      grade_level TEXT NOT NULL,
      schedule TEXT NOT NULL,
      room TEXT NOT NULL,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      academic_term TEXT NOT NULL DEFAULT 'Fall 2026'
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      enrolled_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (class_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('present', 'absent', 'late', 'excused')),
      notes TEXT DEFAULT '',
      marked_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(class_id, student_id, date)
    );

    CREATE TABLE IF NOT EXISTS grades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Exam' CHECK(category IN ('Exam', 'Quiz', 'Assignment', 'Project')),
      score REAL NOT NULL,
      max_score REAL NOT NULL DEFAULT 100,
      graded_at TEXT NOT NULL DEFAULT (date('now')),
      graded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      remarks TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS fee_structures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_term TEXT NOT NULL DEFAULT 'Fall 2026',
      grade_level TEXT NOT NULL,
      tuition_fee REAL NOT NULL DEFAULT 0,
      lab_fee REAL NOT NULL DEFAULT 0,
      library_fee REAL NOT NULL DEFAULT 0,
      sports_fee REAL NOT NULL DEFAULT 0,
      exam_fee REAL NOT NULL DEFAULT 0,
      other_fee REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL DEFAULT '2026-10-15',
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(academic_term, grade_level)
    );

    CREATE TABLE IF NOT EXISTS fee_invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_term TEXT NOT NULL DEFAULT 'Fall 2026',
      description TEXT NOT NULL,
      amount_due REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL DEFAULT '2026-10-15',
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fee_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      invoice_id INTEGER REFERENCES fee_invoices(id) ON DELETE SET NULL,
      receipt_number TEXT NOT NULL UNIQUE,
      amount_paid REAL NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'Bank Transfer',
      reference TEXT DEFAULT '',
      paid_at TEXT NOT NULL DEFAULT (date('now')),
      recorded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS memos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Memo' CHECK(category IN ('Memo', 'Circular', 'Fee Notice', 'Exam Schedule', 'Timetable', 'Resource')),
      content TEXT NOT NULL,
      target_role TEXT NOT NULL DEFAULT 'all' CHECK(target_role IN ('all', 'student', 'parent', 'teacher', 'bursar')),
      grade_level TEXT NOT NULL DEFAULT 'All',
      attachment_name TEXT DEFAULT '',
      attachment_path TEXT DEFAULT '',
      attachment_mime TEXT DEFAULT '',
      attachment_size INTEGER DEFAULT 0,
      uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      attachment_name TEXT DEFAULT '',
      attachment_path TEXT DEFAULT '',
      attachment_mime TEXT DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  ensureColumns(db);
  seedIfEmpty(db);
  seedExtendedDataIfEmpty(db);
  return db;
}

function migrateLegacyUsersTableIfNeeded(db) {
  const tableRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get();
  if (!tableRow || tableRow.sql.includes("'bursar'")) return;

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN;');
  try {
    db.exec(`
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin', 'bursar', 'teacher', 'student', 'parent')),
        permissions TEXT DEFAULT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users_new (id, name, email, password_hash, role, is_active, created_at)
      SELECT id, name, email, password_hash, role, is_active, created_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

function ensureColumns(db) {
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userCols.includes('permissions')) {
    db.exec('ALTER TABLE users ADD COLUMN permissions TEXT DEFAULT NULL;');
  }

  const studentCols = db.prepare('PRAGMA table_info(students)').all().map((c) => c.name);
  if (!studentCols.includes('admission_number')) {
    db.exec('ALTER TABLE students ADD COLUMN admission_number TEXT;');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_students_admission_number ON students(admission_number);');
  }

  // Backfill admission_number for any existing student rows
  const missingAdm = db
    .prepare("SELECT id, student_code FROM students WHERE admission_number IS NULL OR admission_number = ''")
    .all();
  const upd = db.prepare('UPDATE students SET admission_number = ? WHERE id = ?');
  for (const row of missingAdm) {
    const adm = row.student_code.startsWith('STU-')
      ? row.student_code.replace('STU-', 'ADM-')
      : `ADM-2026-${String(row.id).padStart(3, '0')}`;
    upd.run(adm, row.id);
  }
}

function seedIfEmpty(db) {
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (countRow.count > 0) return;

  const insertUser = db.prepare(
    'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)'
  );
  const insertTeacher = db.prepare(
    'INSERT INTO teachers (user_id, employee_code, department, phone, hire_date) VALUES (?, ?, ?, ?, ?)'
  );
  const insertStudent = db.prepare(
    `INSERT INTO students
     (user_id, student_code, admission_number, grade_level, section, date_of_birth, guardian_name, guardian_phone, enrollment_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertParentStudent = db.prepare(
    'INSERT INTO parent_students (parent_user_id, student_id, relationship) VALUES (?, ?, ?)'
  );
  const insertClass = db.prepare(
    'INSERT INTO classes (code, name, subject, grade_level, schedule, room, teacher_id, academic_term) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const insertEnrollment = db.prepare(
    'INSERT INTO enrollments (class_id, student_id) VALUES (?, ?)'
  );
  const insertAttendance = db.prepare(
    'INSERT INTO attendance (class_id, student_id, date, status, notes, marked_by_user_id) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertGrade = db.prepare(
    'INSERT INTO grades (class_id, student_id, title, category, score, max_score, graded_at, graded_by_user_id, remarks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );

  const hash = (pw) => bcrypt.hashSync(pw, 10);

  db.exec('BEGIN;');
  try {
    insertUser.run('Dr. Elena Vance', 'admin@schoolmax.edu', hash('Admin123!'), 'admin');
    const teacher1User = insertUser.run('Prof. Marcus Chen', 'teacher@schoolmax.edu', hash('Teacher123!'), 'teacher');
    const teacher2User = insertUser.run('Ms. Sarah Patel', 'sarah.patel@schoolmax.edu', hash('Teacher123!'), 'teacher');
    const student1User = insertUser.run('Maya Lin', 'student@schoolmax.edu', hash('Student123!'), 'student');
    const student2User = insertUser.run('Liam Okafor', 'liam.okafor@schoolmax.edu', hash('Student123!'), 'student');
    const student3User = insertUser.run('Sofia Reyes', 'sofia.reyes@schoolmax.edu', hash('Student123!'), 'student');
    const student4User = insertUser.run('Ethan Lin', 'ethan.lin@schoolmax.edu', hash('Student123!'), 'student');
    const parentUser = insertUser.run('David Lin', 'parent@schoolmax.edu', hash('Parent123!'), 'parent');

    const t1 = insertTeacher.run(teacher1User.lastInsertRowid, 'EMP-101', 'Mathematics', '+1-555-0142', '2021-08-15');
    const t2 = insertTeacher.run(teacher2User.lastInsertRowid, 'EMP-102', 'Natural Sciences', '+1-555-0188', '2022-01-10');

    const s1 = insertStudent.run(
      student1User.lastInsertRowid, 'STU-2026-001', 'ADM-2026-001', 'Grade 10', 'A', '2010-04-12', 'David Lin', '+1-555-0199', '2025-09-01', 'active'
    );
    const s2 = insertStudent.run(
      student2User.lastInsertRowid, 'STU-2026-002', 'ADM-2026-002', 'Grade 10', 'A', '2010-09-03', 'Amara Okafor', '+1-555-0123', '2025-09-01', 'active'
    );
    const s3 = insertStudent.run(
      student3User.lastInsertRowid, 'STU-2026-003', 'ADM-2026-003', 'Grade 11', 'B', '2009-06-22', 'Carlos Reyes', '+1-555-0177', '2024-09-01', 'active'
    );
    const s4 = insertStudent.run(
      student4User.lastInsertRowid, 'STU-2026-004', 'ADM-2026-004', 'Grade 9', 'B', '2011-11-18', 'David Lin', '+1-555-0199', '2026-09-01', 'active'
    );

    insertParentStudent.run(parentUser.lastInsertRowid, s1.lastInsertRowid, 'Father');
    insertParentStudent.run(parentUser.lastInsertRowid, s4.lastInsertRowid, 'Father');

    const c1 = insertClass.run('MATH-101', 'Algebra II & Geometry', 'Mathematics', 'Grade 10', 'Mon/Wed/Fri 09:00', 'Room 204', t1.lastInsertRowid, 'Fall 2026');
    const c2 = insertClass.run('SCI-201', 'Modern Physics & Lab', 'Physics', 'Grade 10', 'Tue/Thu 10:30', 'Lab 102', t2.lastInsertRowid, 'Fall 2026');
    const c3 = insertClass.run('MATH-202', 'Pre-Calculus Honors', 'Mathematics', 'Grade 11', 'Mon/Wed 13:00', 'Room 208', t1.lastInsertRowid, 'Fall 2026');
    const c4 = insertClass.run('SCI-101', 'Foundations of Biology', 'Biology', 'Grade 9', 'Tue/Thu 08:30', 'Lab 105', t2.lastInsertRowid, 'Fall 2026');

    insertEnrollment.run(c1.lastInsertRowid, s1.lastInsertRowid);
    insertEnrollment.run(c1.lastInsertRowid, s2.lastInsertRowid);
    insertEnrollment.run(c2.lastInsertRowid, s1.lastInsertRowid);
    insertEnrollment.run(c2.lastInsertRowid, s2.lastInsertRowid);
    insertEnrollment.run(c3.lastInsertRowid, s3.lastInsertRowid);
    insertEnrollment.run(c4.lastInsertRowid, s4.lastInsertRowid);

    const t1Uid = teacher1User.lastInsertRowid;
    const t2Uid = teacher2User.lastInsertRowid;
    insertAttendance.run(c1.lastInsertRowid, s1.lastInsertRowid, '2026-12-14', 'present', 'On time', t1Uid);
    insertAttendance.run(c1.lastInsertRowid, s2.lastInsertRowid, '2026-12-14', 'late', 'Arrived 10 mins late', t1Uid);
    insertAttendance.run(c1.lastInsertRowid, s1.lastInsertRowid, '2026-12-16', 'present', '', t1Uid);
    insertAttendance.run(c1.lastInsertRowid, s2.lastInsertRowid, '2026-12-16', 'present', '', t1Uid);
    insertAttendance.run(c2.lastInsertRowid, s1.lastInsertRowid, '2026-12-15', 'present', 'Lab completed', t2Uid);
    insertAttendance.run(c2.lastInsertRowid, s2.lastInsertRowid, '2026-12-15', 'absent', 'Medical note pending', t2Uid);
    insertAttendance.run(c4.lastInsertRowid, s4.lastInsertRowid, '2026-12-15', 'present', '', t2Uid);

    insertGrade.run(c1.lastInsertRowid, s1.lastInsertRowid, 'Midterm Exam', 'Exam', 94, 100, '2026-11-18', t1Uid, 'Strong analytical work');
    insertGrade.run(c1.lastInsertRowid, s1.lastInsertRowid, 'Quadratic Systems Quiz', 'Quiz', 19, 20, '2026-12-05', t1Uid, 'Excellent');
    insertGrade.run(c1.lastInsertRowid, s2.lastInsertRowid, 'Midterm Exam', 'Exam', 86, 100, '2026-11-18', t1Uid, 'Good progress');
    insertGrade.run(c2.lastInsertRowid, s1.lastInsertRowid, 'Kinematics Lab Report', 'Project', 47, 50, '2026-12-08', t2Uid, 'Well documented');
    insertGrade.run(c3.lastInsertRowid, s3.lastInsertRowid, 'Trigonometry Unit Test', 'Exam', 91, 100, '2026-12-02', t1Uid, 'Top in section');
    insertGrade.run(c4.lastInsertRowid, s4.lastInsertRowid, 'Cell Structure Assignment', 'Assignment', 28, 30, '2026-12-10', t2Uid, 'Great diagrams');

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

function seedExtendedDataIfEmpty(db) {
  const hash = (pw) => bcrypt.hashSync(pw, 10);

  db.exec('BEGIN;');
  try {
    // Ensure a Bursar (Finance Officer) demo account exists
    let bursar = db.prepare("SELECT id FROM users WHERE email = 'bursar@schoolmax.edu'").get();
    if (!bursar) {
      const res = db
        .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
        .run('Grace Mensah (Bursar)', 'bursar@schoolmax.edu', hash('Bursar123!'), 'bursar');
      bursar = { id: Number(res.lastInsertRowid) };
    }

    // Ensure a pre-admitted unclaimed student record exists (ADM-2026-005)
    // so users can test "Create Account using Admission Number"
    const unclaimed = db.prepare("SELECT id FROM students WHERE admission_number = 'ADM-2026-005'").get();
    if (!unclaimed) {
      db.prepare(
        `INSERT INTO students
         (user_id, student_code, admission_number, grade_level, section, date_of_birth, guardian_name, guardian_phone, enrollment_date, status)
         VALUES (NULL, 'STU-2026-005', 'ADM-2026-005', 'Grade 10', 'B', '2010-08-21', 'Samuel Kiptoo', '+1-555-0166', '2026-09-01', 'active')`
      ).run();
    }

    // Fee structures per grade
    const fsCount = db.prepare('SELECT COUNT(*) AS count FROM fee_structures').get().count;
    if (fsCount === 0) {
      const insertFS = db.prepare(
        `INSERT INTO fee_structures
         (academic_term, grade_level, tuition_fee, lab_fee, library_fee, sports_fee, exam_fee, other_fee, due_date, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      insertFS.run('Fall 2026', 'Grade 9', 1450, 120, 60, 80, 90, 50, '2026-10-15', 'Includes orientation kit');
      insertFS.run('Fall 2026', 'Grade 10', 1600, 150, 60, 80, 100, 50, '2026-10-15', 'Includes physics & chemistry lab access');
      insertFS.run('Fall 2026', 'Grade 11', 1750, 180, 75, 80, 120, 60, '2026-10-15', 'Includes pre-university lab prep');
      insertFS.run('Fall 2026', 'Grade 12', 1900, 200, 75, 80, 160, 75, '2026-10-15', 'Includes graduation & national exam registration');
    }

    // Invoices & payments
    const invCount = db.prepare('SELECT COUNT(*) AS count FROM fee_invoices').get().count;
    if (invCount === 0) {
      const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
      const issuerId = bursar?.id || admin?.id || null;
      const students = db.prepare('SELECT id, grade_level, admission_number FROM students WHERE user_id IS NOT NULL ORDER BY id').all();
      const fsByGrade = new Map(
        db.prepare('SELECT * FROM fee_structures').all().map((r) => [r.grade_level, r])
      );

      const insertInv = db.prepare(
        `INSERT INTO fee_invoices (student_id, academic_term, description, amount_due, discount_amount, due_date, created_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      const insertPay = db.prepare(
        `INSERT INTO fee_payments (student_id, invoice_id, receipt_number, amount_paid, payment_method, reference, paid_at, recorded_by_user_id, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      let receiptIdx = 1;
      for (const st of students) {
        const fs = fsByGrade.get(st.grade_level);
        if (!fs) continue;
        const total = fs.tuition_fee + fs.lab_fee + fs.library_fee + fs.sports_fee + fs.exam_fee + fs.other_fee;
        const discount = st.admission_number === 'ADM-2026-001' ? 200 : 0; // Merit scholarship for Maya Lin
        const invRes = insertInv.run(
          st.id,
          fs.academic_term,
          `${fs.academic_term} Tuition & Academic Fees (${st.grade_level})`,
          total,
          discount,
          fs.due_date,
          issuerId
        );
        const invId = Number(invRes.lastInsertRowid);

        if (st.admission_number === 'ADM-2026-001') {
          insertPay.run(st.id, invId, `RCP-2026-000${receiptIdx++}`, 1200, 'Bank Transfer', 'TXN-88412', '2026-09-12', issuerId, 'First installment');
          insertPay.run(st.id, invId, `RCP-2026-000${receiptIdx++}`, 340, 'Card', 'CARD-9921', '2026-10-10', issuerId, 'Second installment');
        } else if (st.admission_number === 'ADM-2026-002') {
          insertPay.run(st.id, invId, `RCP-2026-000${receiptIdx++}`, total, 'Bank Transfer', 'TXN-88500', '2026-09-14', issuerId, 'Paid in full');
        } else if (st.admission_number === 'ADM-2026-004') {
          insertPay.run(st.id, invId, `RCP-2026-000${receiptIdx++}`, 1000, 'Mobile Money', 'MM-44109', '2026-09-20', issuerId, 'Partial payment');
        }
      }
    }

    // Memos
    const memoCount = db.prepare('SELECT COUNT(*) AS count FROM memos').get().count;
    if (memoCount === 0) {
      const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
      const teacher = db.prepare("SELECT id FROM users WHERE role = 'teacher' LIMIT 1").get();
      const insertMemo = db.prepare(
        `INSERT INTO memos (title, category, content, target_role, grade_level, uploaded_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      insertMemo.run(
        'End of Fall Term Examination Timetable',
        'Exam Schedule',
        'Final examinations run from December 19 to December 23. Students must arrive 15 minutes early with their school admission card.',
        'all',
        'All',
        admin?.id || null
      );
      insertMemo.run(
        'Fee Clearance Reminder Before Term Closing',
        'Fee Notice',
        'Parents and guardians are reminded to clear outstanding Fall 2026 tuition balances via the Bursar Office or view their Fee Statement in the portal.',
        'parent',
        'All',
        bursar?.id || admin?.id || null
      );
      insertMemo.run(
        'Grade 10 Algebra II Revision Packet',
        'Resource',
        'Review chapters 4–7 and complete practice sets A & B before Friday’s review session.',
        'student',
        'Grade 10',
        teacher?.id || admin?.id || null
      );
    }

    // Messages
    const msgCount = db.prepare('SELECT COUNT(*) AS count FROM messages').get().count;
    if (msgCount === 0) {
      const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
      const student1 = db.prepare("SELECT id FROM users WHERE email = 'student@schoolmax.edu'").get();
      const parent = db.prepare("SELECT id FROM users WHERE email = 'parent@schoolmax.edu'").get();
      const teacher = db.prepare("SELECT id FROM users WHERE email = 'teacher@schoolmax.edu'").get();

      const insertMsg = db.prepare(
        'INSERT INTO messages (sender_user_id, recipient_user_id, subject, body, is_read) VALUES (?, ?, ?, ?, ?)'
      );
      if (admin && student1) {
        insertMsg.run(
          admin.id,
          student1.id,
          'Welcome to SchoolMax Student Portal',
          'You can now sign in using your admission number (ADM-2026-001) or school email to view results, memos, and your fee statement.',
          0
        );
      }
      if (bursar && parent) {
        insertMsg.run(
          bursar.id,
          parent.id,
          'Fall 2026 Fee Statement Update',
          'Maya Lin’s merit scholarship ($200) and recent payments have been credited. Remaining balance is $300.00.',
          0
        );
      }
      if (teacher && student1) {
        insertMsg.run(
          teacher.id,
          student1.id,
          'Great work on Midterm Exam',
          'Congratulations on scoring 94/100 on the Algebra II Midterm!',
          1
        );
      }
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
