import { useEffect, useState } from 'react';
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import { apiDownload, apiRequest, apiUpload } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal } from '../components/Modal.jsx';

export function MemosPage() {
  const { user, hasPermission } = useAuth();
  const canUpload = hasPermission('memos:upload');

  const [memos, setMemos] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({
    title: '',
    category: 'Memo',
    content: '',
    target_role: 'all',
    grade_level: 'All'
  });

  async function loadMemos() {
    setError('');
    try {
      const qs = categoryFilter ? `?category=${encodeURIComponent(categoryFilter)}` : '';
      const data = await apiRequest(`/memos${qs}`);
      setMemos(data.memos);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadMemos();
  }, [categoryFilter]);

  async function handleUpload(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const fd = new FormData();
      fd.append('title', form.title);
      fd.append('category', form.category);
      fd.append('content', form.content);
      fd.append('target_role', form.target_role);
      fd.append('grade_level', form.grade_level);
      if (file) {
        fd.append('file', file);
      }

      await apiUpload('/memos', fd);
      setModalOpen(false);
      setFile(null);
      setForm({ title: '', category: 'Memo', content: '', target_role: 'all', grade_level: 'All' });
      setMessage('Memo published successfully');
      await loadMemos();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDownload(memo) {
    try {
      await apiDownload(`/memos/${memo.id}/download`, memo.attachment_name || 'memo-attachment');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(memo) {
    if (!window.confirm(`Delete memo "${memo.title}"?`)) return;
    try {
      await apiRequest(`/memos/${memo.id}`, { method: 'DELETE' });
      await loadMemos();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div className="toolbar-group">
            <FileText size={18} color="var(--primary)" />
            <h3 style={{ margin: 0 }}>Memos, Circulars & Uploads</h3>
            <select
              className="select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All Categories</option>
              <option value="Memo">Memo</option>
              <option value="Circular">Circular</option>
              <option value="Fee Notice">Fee Notice</option>
              <option value="Exam Schedule">Exam Schedule</option>
              <option value="Timetable">Timetable</option>
              <option value="Resource">Resource</option>
            </select>
          </div>

          {canUpload && (
            <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
              <Upload size={16} /> Upload Memo / File
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      {memos.length === 0 ? (
        <div className="card empty-state">No memos or circulars posted for your role yet.</div>
      ) : (
        <div className="memo-list">
          {memos.map((m) => (
            <div key={m.id} className="memo-card">
              <div className="toolbar" style={{ marginBottom: 8 }}>
                <div className="toolbar-group">
                  <span className="badge badge-teacher">{m.category}</span>
                  <span className="badge badge-student">Audience: {m.target_role}</span>
                  {m.grade_level !== 'All' && <span className="badge badge-parent">{m.grade_level}</span>}
                </div>
                <div className="toolbar-group" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  <span>By {m.author_name || 'School Office'} · {m.created_at}</span>
                  {(user.role === 'admin' || m.uploaded_by_user_id === user.id) && canUpload && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDelete(m)}
                      title="Delete memo"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              <h3 style={{ margin: '0 0 6px', fontSize: '1.08rem' }}>{m.title}</h3>
              <p style={{ margin: 0, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{m.content}</p>

              {m.attachment_name && (
                <div style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleDownload(m)}
                  >
                    <Download size={14} /> {m.attachment_name}{' '}
                    {m.attachment_size ? `(${Math.max(1, Math.round(m.attachment_size / 1024))} KB)` : ''}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <Modal title="Publish Memo & Upload Attachment" onClose={() => setModalOpen(false)}>
          <form onSubmit={handleUpload} className="form-grid">
            <div className="field">
              <label>Title</label>
              <input
                className="input"
                required
                placeholder="e.g. Science Fair Circular"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>

            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
              <div className="field">
                <label>Category</label>
                <select
                  className="select"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  <option value="Memo">Memo</option>
                  <option value="Circular">Circular</option>
                  <option value="Fee Notice">Fee Notice</option>
                  <option value="Exam Schedule">Exam Schedule</option>
                  <option value="Timetable">Timetable</option>
                  <option value="Resource">Resource</option>
                </select>
              </div>
              <div className="field">
                <label>Audience</label>
                <select
                  className="select"
                  value={form.target_role}
                  onChange={(e) => setForm({ ...form, target_role: e.target.value })}
                >
                  <option value="all">Everyone</option>
                  <option value="student">Students</option>
                  <option value="parent">Parents</option>
                  <option value="teacher">Teachers</option>
                  <option value="bursar">Finance / Bursar</option>
                </select>
              </div>
              <div className="field">
                <label>Grade Scope</label>
                <select
                  className="select"
                  value={form.grade_level}
                  onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
                >
                  <option value="All">All Grades</option>
                  <option value="Grade 9">Grade 9</option>
                  <option value="Grade 10">Grade 10</option>
                  <option value="Grade 11">Grade 11</option>
                  <option value="Grade 12">Grade 12</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label>Message / Memo Details</label>
              <textarea
                className="textarea"
                required
                placeholder="Write memo content..."
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Attachment (PDF, Image, Doc — max 10MB, optional)</label>
              <input
                type="file"
                className="input"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </div>

            <div className="toolbar-group" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Publish Memo
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
