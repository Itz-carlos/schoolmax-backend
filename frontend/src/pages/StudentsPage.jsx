import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal } from '../components/Modal.jsx';

const EMPTY_FORM = {
  createPortalAccount: true,
  admission_number: '',
  name: '',
  email: '',
  password: 'Student123!',
  grade_level: 'Grade 10',
  section: 'A',
  guardian_name: '',
  guardian_phone: '',
  date_of_birth: '',
  status: 'active'
};

export function StudentsPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('students:write');

  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  async function loadStudents() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (gradeFilter) params.set('gradeLevel', gradeFilter);
      const data = await apiRequest(`/students?${params.toString()}`);
      setStudents(data.students);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStudents();
  }, [gradeFilter]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(st) {
    setEditing(st);
    setForm({
      createPortalAccount: Boolean(st.user_id),
      admission_number: st.admission_number || '',
      name: st.name || '',
      email: st.email || '',
      password: '',
      grade_level: st.grade_level || 'Grade 10',
      section: st.section || 'A',
      guardian_name: st.guardian_name || '',
      guardian_phone: st.guardian_phone || '',
      date_of_birth: st.date_of_birth || '',
      status: st.status || 'active'
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await apiRequest(`/students/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(form)
        });
      } else {
        await apiRequest('/students', {
          method: 'POST',
          body: JSON.stringify(form)
        });
      }
      setModalOpen(false);
      await loadStudents();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(st) {
    if (!window.confirm(`Delete student ${st.name} (${st.admission_number})?`)) return;
    try {
      await apiRequest(`/students/${st.id}`, { method: 'DELETE' });
      await loadStudents();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="card">
      <div className="toolbar">
        <div className="toolbar-group">
          <input
            className="input"
            placeholder="Search admission no., name, email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadStudents()}
          />
          <select className="select" value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)}>
            <option value="">All Grades</option>
            <option value="Grade 9">Grade 9</option>
            <option value="Grade 10">Grade 10</option>
            <option value="Grade 11">Grade 11</option>
            <option value="Grade 12">Grade 12</option>
          </select>
          <button type="button" className="btn btn-secondary" onClick={loadStudents}>
            Filter
          </button>
        </div>

        {canWrite && (
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} /> Admit Student
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="empty-state">Loading students...</div>
      ) : students.length === 0 ? (
        <div className="empty-state">No students found for your role scope.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Admission No.</th>
                <th>Name</th>
                <th>Email</th>
                <th>Grade / Sec</th>
                <th>Guardian</th>
                <th>Status</th>
                {canWrite && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {students.map((st) => (
                <tr key={st.id}>
                  <td><strong>{st.admission_number || st.student_code}</strong></td>
                  <td>{st.name}</td>
                  <td>{st.email || <span style={{ color: 'var(--text-muted)' }}>Not activated</span>}</td>
                  <td>{st.grade_level} - {st.section}</td>
                  <td>
                    {st.guardian_name || '—'}
                    {st.guardian_phone ? ` (${st.guardian_phone})` : ''}
                  </td>
                  <td>
                    <span className={`badge badge-${st.status}`}>{st.status}</span>
                  </td>
                  {canWrite && (
                    <td>
                      <div className="toolbar-group">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(st)}>
                          <Pencil size={14} />
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(st)}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <Modal title={editing ? 'Edit Student' : 'Admit Student'} onClose={() => setModalOpen(false)}>
          <form onSubmit={handleSave} className="form-grid">
            <div className="field">
              <label>School Admission Number (leave blank to auto-generate)</label>
              <input
                className="input"
                placeholder="e.g. ADM-2026-006"
                value={form.admission_number}
                onChange={(e) => setForm({ ...form, admission_number: e.target.value })}
              />
            </div>

            {!editing && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem' }}>
                <input
                  type="checkbox"
                  checked={form.createPortalAccount}
                  onChange={(e) => setForm({ ...form, createPortalAccount: e.target.checked })}
                />
                Create portal login now (uncheck to let student claim account later using Admission No.)
              </label>
            )}

            {(editing || form.createPortalAccount) && (
              <div className="field">
                <label>Full Name</label>
                <input
                  className="input"
                  required={form.createPortalAccount}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
            )}

            {!editing && form.createPortalAccount && (
              <>
                <div className="field">
                  <label>Email</label>
                  <input
                    type="email"
                    className="input"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Initial Password</label>
                  <input
                    type="password"
                    className="input"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                </div>
              </>
            )}

            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Grade Level</label>
                <select
                  className="select"
                  value={form.grade_level}
                  onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
                >
                  <option>Grade 9</option>
                  <option>Grade 10</option>
                  <option>Grade 11</option>
                  <option>Grade 12</option>
                </select>
              </div>
              <div className="field">
                <label>Section</label>
                <input
                  className="input"
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                />
              </div>
            </div>

            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Guardian Name</label>
                <input
                  className="input"
                  value={form.guardian_name}
                  onChange={(e) => setForm({ ...form, guardian_name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Guardian Phone</label>
                <input
                  className="input"
                  value={form.guardian_phone}
                  onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })}
                />
              </div>
            </div>

            {editing && (
              <div className="field">
                <label>Status</label>
                <select
                  className="select"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="graduated">Graduated</option>
                </select>
              </div>
            )}

            <div className="toolbar-group" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {editing ? 'Save Changes' : 'Save Student'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
