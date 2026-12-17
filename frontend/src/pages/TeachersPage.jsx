import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal } from '../components/Modal.jsx';

const EMPTY_FORM = {
  name: '',
  email: '',
  password: 'Teacher123!',
  department: 'Mathematics',
  phone: ''
};

export function TeachersPage() {
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';

  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  async function loadTeachers() {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/teachers');
      setTeachers(data.teachers);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTeachers();
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(t) {
    setEditing(t);
    setForm({
      name: t.name || '',
      email: t.email || '',
      password: '',
      department: t.department || '',
      phone: t.phone || ''
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await apiRequest(`/teachers/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(form)
        });
      } else {
        await apiRequest('/teachers', {
          method: 'POST',
          body: JSON.stringify(form)
        });
      }
      setModalOpen(false);
      await loadTeachers();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(t) {
    if (!window.confirm(`Delete teacher ${t.name}?`)) return;
    try {
      await apiRequest(`/teachers/${t.id}`, { method: 'DELETE' });
      await loadTeachers();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="card">
      <div className="toolbar">
        <h3 style={{ margin: 0 }}>Faculty Directory</h3>
        {isAdmin && (
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} /> Add Teacher
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="empty-state">Loading teachers...</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Department</th>
                <th>Phone</th>
                <th>Classes</th>
                {isAdmin && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {teachers.map((t) => (
                <tr key={t.id}>
                  <td><strong>{t.employee_code}</strong></td>
                  <td>{t.name}</td>
                  <td>{t.email}</td>
                  <td>{t.department}</td>
                  <td>{t.phone || '—'}</td>
                  <td>{t.class_count}</td>
                  {isAdmin && (
                    <td>
                      <div className="toolbar-group">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(t)}>
                          <Pencil size={14} />
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(t)}>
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
        <Modal title={editing ? 'Edit Teacher' : 'Add Teacher'} onClose={() => setModalOpen(false)}>
          <form onSubmit={handleSave} className="form-grid">
            <div className="field">
              <label>Full Name</label>
              <input
                className="input"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            {!editing && (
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

            <div className="field">
              <label>Department</label>
              <input
                className="input"
                required
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Phone</label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>

            <div className="toolbar-group" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {editing ? 'Save Changes' : 'Create Teacher'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
