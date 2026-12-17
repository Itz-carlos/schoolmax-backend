import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';

let server;
let baseUrl;
let db;
let tmpUploadDir;

test.before(async () => {
  tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolmax-test-uploads-'));
  const created = createApp({
    dbPath: ':memory:',
    uploadDir: tmpUploadDir,
    jwtSecret: 'test-secret'
  });
  db = created.db;
  await new Promise((resolve) => {
    server = created.app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(tmpUploadDir, { recursive: true, force: true });
});

async function api(urlPath, options = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...options.headers
    }
  });
  const body = await res.json();
  return { status: res.status, body };
}

async function login(identifier, password) {
  const res = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password })
  });
  assert.equal(res.status, 200);
  return res.body;
}

test('unauthenticated request is rejected with 401', async () => {
  const res = await api('/api/students');
  assert.equal(res.status, 401);
});

test('students can log in with School Admission Number or Email, and all 5 roles work', async () => {
  const admin = await login('admin@schoolmax.edu', 'Admin123!');
  assert.equal(admin.user.role, 'admin');

  const bursar = await login('bursar@schoolmax.edu', 'Bursar123!');
  assert.equal(bursar.user.role, 'bursar');

  const teacher = await login('teacher@schoolmax.edu', 'Teacher123!');
  assert.equal(teacher.user.role, 'teacher');

  const studentByAdm = await login('ADM-2026-001', 'Student123!');
  assert.equal(studentByAdm.user.role, 'student');
  assert.equal(studentByAdm.user.student.admission_number, 'ADM-2026-001');

  const parent = await login('parent@schoolmax.edu', 'Parent123!');
  assert.equal(parent.user.role, 'parent');
  assert.equal(parent.user.children.length, 2);
});

test('student can claim pre-admitted account using Admission Number, and duplicate account creation is blocked', async () => {
  // Check pre-admitted ADM-2026-005
  const checkRes = await api('/api/auth/check-admission', {
    method: 'POST',
    body: JSON.stringify({ admissionNumber: 'ADM-2026-005' })
  });
  assert.equal(checkRes.status, 200);
  assert.equal(checkRes.body.found, true);
  assert.equal(checkRes.body.hasAccount, false);

  // Claim ADM-2026-005
  const regRes = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      admissionNumber: 'ADM-2026-005',
      name: 'Brian Kiptoo',
      email: 'brian.kiptoo@schoolmax.edu',
      password: 'Password123!'
    })
  });
  assert.equal(regRes.status, 201);
  assert.equal(regRes.body.user.student.admission_number, 'ADM-2026-005');

  // Sign in using claimed admission number
  const loginRes = await login('ADM-2026-005', 'Password123!');
  assert.equal(loginRes.user.email, 'brian.kiptoo@schoolmax.edu');

  // Trying to create another account with already-claimed ADM-2026-005 fails with 409
  const dupRes = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      admissionNumber: 'ADM-2026-005',
      name: 'Duplicate User',
      email: 'dup@schoolmax.edu',
      password: 'Password123!'
    })
  });
  assert.equal(dupRes.status, 409);
  assert.equal(dupRes.body.accountExists, true);
});

test('fee structure, fee statements, and authorized personnel data boundaries are enforced', async () => {
  const student = await login('ADM-2026-001', 'Student123!');
  const teacher = await login('teacher@schoolmax.edu', 'Teacher123!');
  const bursar = await login('bursar@schoolmax.edu', 'Bursar123!');

  // Everyone can read fee structure
  const fsRes = await api('/api/fees/structures', { token: student.token });
  assert.equal(fsRes.status, 200);
  assert.ok(fsRes.body.structures.length >= 4);

  // Student sees only own fee statement
  const ownStmt = await api('/api/fees/statements', { token: student.token });
  assert.equal(ownStmt.status, 200);
  assert.equal(ownStmt.body.statements.length, 1);
  assert.equal(ownStmt.body.statements[0].student.admission_number, 'ADM-2026-001');

  // Student cannot query another student's statement
  const otherStmt = await api('/api/fees/statements?studentId=2', { token: student.token });
  assert.equal(otherStmt.status, 403);

  // Unauthorized teacher cannot access student fee statements
  const teacherFeeRes = await api('/api/fees/statements', { token: teacher.token });
  assert.equal(teacherFeeRes.status, 403);

  // Bursar can access all statements and record a payment, but cannot read academic grades
  const bursarGradesRes = await api('/api/grades', { token: bursar.token });
  assert.equal(bursarGradesRes.status, 403);

  const payRes = await api('/api/fees/payments', {
    method: 'POST',
    token: bursar.token,
    body: JSON.stringify({
      studentId: 1,
      amount_paid: 100,
      payment_method: 'Card',
      reference: 'TEST-PAY-1'
    })
  });
  assert.equal(payRes.status, 201);
  assert.ok(payRes.body.payment.receipt_number.startsWith('RCP-2026-'));
});

test('memos with file uploads and direct messages work with proper access control', async () => {
  const admin = await login('admin@schoolmax.edu', 'Admin123!');
  const student = await login('ADM-2026-001', 'Student123!');

  // Upload a memo with a file attachment
  const fd = new FormData();
  fd.append('title', 'Lab Safety Guidelines');
  fd.append('category', 'Circular');
  fd.append('content', 'Please read the attached safety sheet before lab.');
  fd.append('target_role', 'student');
  fd.append('grade_level', 'Grade 10');
  fd.append('file', new Blob(['Safety first!'], { type: 'text/plain' }), 'safety.txt');

  const uploadRes = await fetch(`${baseUrl}/api/memos`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${admin.token}` },
    body: fd
  });
  assert.equal(uploadRes.status, 201);
  const uploadJson = await uploadRes.json();
  assert.equal(uploadJson.memo.attachment_name, 'safety.txt');

  // Student can list and download the memo attachment
  const memosRes = await api('/api/memos', { token: student.token });
  assert.equal(memosRes.status, 200);
  const uploadedMemo = memosRes.body.memos.find((m) => m.title === 'Lab Safety Guidelines');
  assert.ok(uploadedMemo);

  const dlRes = await fetch(`${baseUrl}/api/memos/${uploadedMemo.id}/download`, {
    headers: { Authorization: `Bearer ${student.token}` }
  });
  assert.equal(dlRes.status, 200);
  assert.equal(await dlRes.text(), 'Safety first!');

  // Student sends a message to Admin
  const msgRes = await api('/api/messages', {
    method: 'POST',
    token: student.token,
    body: JSON.stringify({
      recipientUserId: admin.user.id,
      subject: 'Question about lab memo',
      body: 'Thank you for sharing the guidelines.'
    })
  });
  assert.equal(msgRes.status, 201);

  const inboxRes = await api('/api/messages?box=inbox', { token: admin.token });
  assert.equal(inboxRes.status, 200);
  assert.ok(inboxRes.body.messages.some((m) => m.subject === 'Question about lab memo'));
});

test('results include percentage and letter grades, and admin can grant custom permissions', async () => {
  const admin = await login('admin@schoolmax.edu', 'Admin123!');
  const teacher = await login('teacher@schoolmax.edu', 'Teacher123!');
  const student = await login('ADM-2026-001', 'Student123!');

  // Student views results with percentage and letter_grade
  const gradesRes = await api('/api/grades', { token: student.token });
  assert.equal(gradesRes.status, 200);
  assert.ok(gradesRes.body.grades.length > 0);
  assert.ok(gradesRes.body.grades[0].letter_grade);

  // Admin grants fees:read to Prof. Marcus Chen (teacher)
  const grantRes = await api(`/api/users/${teacher.user.id}`, {
    method: 'PATCH',
    token: admin.token,
    body: JSON.stringify({
      permissions: ['students:read', 'attendance:write', 'results:read', 'results:write', 'fees:read']
    })
  });
  assert.equal(grantRes.status, 200);

  // Now teacher can read fee statements
  const teacherFees = await api('/api/fees/statements', { token: teacher.token });
  assert.equal(teacherFees.status, 200);
});
