import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';

const VALID_CATEGORIES = ['Memo', 'Circular', 'Fee Notice', 'Exam Schedule', 'Timetable', 'Resource'];
const VALID_TARGETS = ['all', 'student', 'parent', 'teacher', 'bursar'];

export function createMemosRouter(db, authMiddleware, access, uploadDir) {
  const router = Router();
  const { requireAuth, requirePermission } = authMiddleware;

  fs.mkdirSync(uploadDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `memo-${Date.now()}-${Math.round(Math.random() * 1e6)}-${safeName}`);
    }
  });

  const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }
  });

  function canViewMemo(user, memo) {
    if (['admin', 'bursar', 'teacher'].includes(user.role)) return true;
    if (memo.target_role !== 'all' && memo.target_role !== user.role) return false;
    if (user.role === 'student' && memo.grade_level !== 'All') {
      const st = access.getStudentByUserId(user.id);
      return Boolean(st && st.grade_level === memo.grade_level);
    }
    return true;
  }

  router.get('/', requireAuth, (req, res) => {
    const category = req.query.category ? String(req.query.category) : null;
    let sql = `
      SELECT m.*, u.name AS author_name, u.role AS author_role
      FROM memos m
      LEFT JOIN users u ON u.id = m.uploaded_by_user_id
      WHERE 1=1
    `;
    const params = [];
    if (category) {
      sql += ' AND m.category = ?';
      params.push(category);
    }
    sql += ' ORDER BY m.id DESC';

    const rows = db.prepare(sql).all(...params);
    const visible = rows.filter((m) => canViewMemo(req.user, m));
    return res.json({ memos: visible });
  });

  router.post('/', requireAuth, requirePermission('memos:upload'), upload.single('file'), (req, res) => {
    const title = String(req.body?.title || '').trim();
    const category = String(req.body?.category || 'Memo').trim();
    const content = String(req.body?.content || '').trim();
    const targetRole = String(req.body?.target_role || 'all').trim();
    const gradeLevel = String(req.body?.grade_level || 'All').trim();

    if (!title || !content) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(400).json({ error: 'Memo title and content are required' });
    }
    if (!VALID_CATEGORIES.includes(category) || !VALID_TARGETS.includes(targetRole)) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(400).json({ error: 'Invalid category or target audience' });
    }

    const attachmentName = req.file ? req.file.originalname : '';
    const attachmentPath = req.file ? req.file.filename : '';
    const attachmentMime = req.file ? req.file.mimetype : '';
    const attachmentSize = req.file ? req.file.size : 0;

    const result = db
      .prepare(
        `INSERT INTO memos
         (title, category, content, target_role, grade_level, attachment_name, attachment_path, attachment_mime, attachment_size, uploaded_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        title,
        category,
        content,
        targetRole,
        gradeLevel,
        attachmentName,
        attachmentPath,
        attachmentMime,
        attachmentSize,
        req.user.id
      );

    const memo = db
      .prepare(
        `SELECT m.*, u.name AS author_name, u.role AS author_role
         FROM memos m LEFT JOIN users u ON u.id = m.uploaded_by_user_id WHERE m.id = ?`
      )
      .get(result.lastInsertRowid);

    return res.status(201).json({ memo });
  });

  router.get('/:id/download', requireAuth, (req, res) => {
    const memo = db.prepare('SELECT * FROM memos WHERE id = ?').get(Number(req.params.id));
    if (!memo || !memo.attachment_path) {
      return res.status(404).json({ error: 'Attachment not found' });
    }
    if (!canViewMemo(req.user, memo)) {
      return res.status(403).json({ error: 'Forbidden: you do not have access to this memo' });
    }

    const fullPath = path.join(uploadDir, path.basename(memo.attachment_path));
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'File missing on server' });
    }
    return res.download(fullPath, memo.attachment_name || 'attachment');
  });

  router.delete('/:id', requireAuth, requirePermission('memos:upload'), (req, res) => {
    const memo = db.prepare('SELECT * FROM memos WHERE id = ?').get(Number(req.params.id));
    if (!memo) {
      return res.status(404).json({ error: 'Memo not found' });
    }
    if (req.user.role !== 'admin' && memo.uploaded_by_user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: only the uploader or an admin can delete this memo' });
    }

    db.prepare('DELETE FROM memos WHERE id = ?').run(memo.id);
    if (memo.attachment_path) {
      fs.rmSync(path.join(uploadDir, path.basename(memo.attachment_path)), { force: true });
    }
    return res.json({ message: 'Memo deleted' });
  });

  return router;
}
