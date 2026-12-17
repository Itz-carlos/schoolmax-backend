import { useEffect, useState } from 'react';
import { Download, Inbox, Mail, Send } from 'lucide-react';
import { apiDownload, apiRequest, apiUpload } from '../api/client.js';
import { Modal } from '../components/Modal.jsx';

export function MessagesPage() {
  const [box, setBox] = useState('inbox');
  const [messages, setMessages] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recipients, setRecipients] = useState([]);
  const [selected, setSelected] = useState(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    recipientUserId: '',
    subject: '',
    body: ''
  });

  async function loadMessages(targetBox = box) {
    setError('');
    try {
      const data = await apiRequest(`/messages?box=${targetBox}`);
      setMessages(data.messages);
      setUnreadCount(data.unreadCount);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadMessages(box);
  }, [box]);

  useEffect(() => {
    apiRequest('/messages/recipients')
      .then((d) => {
        setRecipients(d.recipients);
        if (d.recipients.length > 0) {
          setForm((prev) => ({ ...prev, recipientUserId: String(d.recipients[0].id) }));
        }
      })
      .catch(() => {});
  }, []);

  async function openMessage(msg) {
    setSelected(msg);
    if (box === 'inbox' && !msg.is_read) {
      await apiRequest(`/messages/${msg.id}/read`, { method: 'PATCH' }).catch(() => {});
      await loadMessages('inbox');
    }
  }

  async function handleSend(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const fd = new FormData();
      fd.append('recipientUserId', form.recipientUserId);
      fd.append('subject', form.subject);
      fd.append('body', form.body);
      if (file) fd.append('file', file);

      await apiUpload('/messages', fd);
      setComposeOpen(false);
      setFile(null);
      setForm((prev) => ({ ...prev, subject: '', body: '' }));
      setNotice('Message sent');
      if (box === 'sent') {
        await loadMessages('sent');
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDownload(msg) {
    try {
      await apiDownload(`/messages/${msg.id}/download`, msg.attachment_name || 'attachment');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="form-grid" style={{ gap: 18 }}>
      <div className="card">
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div className="toolbar-group">
            <button
              type="button"
              className={`btn btn-sm ${box === 'inbox' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setBox('inbox');
                setSelected(null);
              }}
            >
              <Inbox size={15} /> Inbox {unreadCount > 0 ? `(${unreadCount})` : ''}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${box === 'sent' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setBox('sent');
                setSelected(null);
              }}
            >
              <Send size={15} /> Sent
            </button>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setComposeOpen(true)}>
            <Mail size={16} /> New Message
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <div className="two-col">
        <div className="card">
          <h3 style={{ margin: '0 0 12px' }}>{box === 'inbox' ? 'Received Messages' : 'Sent Messages'}</h3>
          {messages.length === 0 ? (
            <div className="empty-state">No messages in {box}.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{box === 'inbox' ? 'From' : 'To'}</th>
                    <th>Subject</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {messages.map((m) => (
                    <tr
                      key={m.id}
                      onClick={() => openMessage(m)}
                      style={{
                        cursor: 'pointer',
                        fontWeight: box === 'inbox' && !m.is_read ? 700 : 400,
                        background: selected?.id === m.id ? 'var(--primary-soft)' : 'transparent'
                      }}
                    >
                      <td>
                        {m.counterparty_name}{' '}
                        <span className={`badge badge-${m.counterparty_role}`} style={{ marginLeft: 4 }}>
                          {m.counterparty_role}
                        </span>
                      </td>
                      <td>{m.subject}</td>
                      <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{m.created_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          {!selected ? (
            <div className="empty-state">Select a message to read its contents.</div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span className={`badge badge-${selected.counterparty_role}`}>{selected.counterparty_role}</span>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{selected.created_at}</span>
              </div>
              <h3 style={{ margin: '0 0 6px' }}>{selected.subject}</h3>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 14 }}>
                {box === 'inbox' ? 'From' : 'To'}: <strong>{selected.counterparty_name}</strong> ({selected.counterparty_email})
              </div>
              <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{selected.body}</p>
              {selected.attachment_name && (
                <div style={{ marginTop: 16 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleDownload(selected)}
                  >
                    <Download size={14} /> {selected.attachment_name}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {composeOpen && (
        <Modal title="Send Message" onClose={() => setComposeOpen(false)}>
          <form onSubmit={handleSend} className="form-grid">
            <div className="field">
              <label>Recipient</label>
              <select
                className="select"
                required
                value={form.recipientUserId}
                onChange={(e) => setForm({ ...form, recipientUserId: e.target.value })}
              >
                {recipients.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.role}) — {r.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Subject</label>
              <input
                className="input"
                required
                placeholder="e.g. Fee Statement Inquiry"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Message</label>
              <textarea
                className="textarea"
                required
                placeholder="Write your message..."
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Attachment (optional)</label>
              <input
                type="file"
                className="input"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </div>
            <div className="toolbar-group" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setComposeOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={!form.recipientUserId}>
                Send Message
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
