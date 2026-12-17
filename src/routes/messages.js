import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';

export function createMessagesRouter(db, authMiddleware, uploadDir) {
  const router = Router();
  const { requireAuth } = authMiddleware;

  fs.mkdirSync(uploadDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `msg-${Date.now()}-${Math.round(Math.random() * 1e6)}-${safeName}`);
    }
  });

  const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }
  });

  router.get('/recipients', requireAuth, (req, res) => {
    // Students and parents message authorized school personnel; personnel can message any active user
    let sql = `
      SELECT id, name, email, role
      FROM users
      WHERE is_active = 1 AND id != ?
    `;
    if (req.user.role === 'student' || req.user.role === 'parent') {
      sql += " AND role IN ('admin', 'bursar', 'teacher')";
    }
    sql += ' ORDER BY role, name';
    const recipients = db.prepare(sql).all(req.user.id);
    return res.json({ recipients });
  });

  router.get('/', requireAuth, (req, res) => {
    const box = req.query.box === 'sent' ? 'sent' : 'inbox';

    const sql =
      box === 'sent'
        ? `SELECT m.*, r.name AS counterparty_name, r.email AS counterparty_email, r.role AS counterparty_role
           FROM messages m
           JOIN users r ON r.id = m.recipient_user_id
           WHERE m.sender_user_id = ?
           ORDER BY m.id DESC`
        : `SELECT m.*, s.name AS counterparty_name, s.email AS counterparty_email, s.role AS counterparty_role
           FROM messages m
           JOIN users s ON s.id = m.sender_user_id
           WHERE m.recipient_user_id = ?
           ORDER BY m.id DESC`;

    const messages = db.prepare(sql).all(req.user.id);
    const unreadCount = db
      .prepare('SELECT COUNT(*) AS count FROM messages WHERE recipient_user_id = ? AND is_read = 0')
      .get(req.user.id).count;

    return res.json({ messages, unreadCount });
  });

  router.post('/', requireAuth, upload.single('file'), (req, res) => {
    const recipientUserId = Number(req.body?.recipientUserId);
    const subject = String(req.body?.subject || '').trim();
    const body = String(req.body?.body || '').trim();

    if (!recipientUserId || !subject || !body) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(400).json({ error: 'Recipient, subject, and message body are required' });
    }

    const recipient = db.prepare('SELECT id, role, is_active FROM users WHERE id = ?').get(recipientUserId);
    if (!recipient || !recipient.is_active) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(404).json({ error: 'Recipient not found or inactive' });
    }

    if (
      (req.user.role === 'student' || req.user.role === 'parent') &&
      !['admin', 'bursar', 'teacher'].includes(recipient.role)
    ) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(403).json({ error: 'Students and parents may only message school personnel' });
    }

    const attachmentName = req.file ? req.file.originalname : '';
    const attachmentPath = req.file ? req.file.filename : '';
    const attachmentMime = req.file ? req.file.mimetype : '';

    const result = db
      .prepare(
        `INSERT INTO messages
         (sender_user_id, recipient_user_id, subject, body, attachment_name, attachment_path, attachment_mime)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(req.user.id, recipientUserId, subject, body, attachmentName, attachmentPath, attachmentMime);

    const created = db.prepare('SELECT * FROM messages WHERE id = ?').get(result.lastInsertRowid);
    return res.status(201).json({ message: created });
  });

  router.patch('/:id/read', requireAuth, (req, res) => {
    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(req.params.id));
    if (!msg) return res.status(404).json({ error: 'Message not found' });
    if (msg.recipient_user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    db.prepare('UPDATE messages SET is_read = 1 WHERE id = ?').run(msg.id);
    return res.json({ message: 'Marked as read' });
  });

  router.get('/:id/download', requireAuth, (req, res) => {
    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(req.params.id));
    if (!msg || !msg.attachment_path) {
      return res.status(404).json({ error: 'Attachment not found' });
    }
    if (msg.sender_user_id !== req.user.id && msg.recipient_user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you are not a participant in this message' });
    }
    const fullPath = path.join(uploadDir, path.basename(msg.attachment_path));
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'File missing on server' });
    }
    return res.download(fullPath, msg.attachment_name || 'attachment');
  });

  return router;
}
