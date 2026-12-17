import { useEffect, useState } from 'react';
import { KeyRound, Link2, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal } from '../components/Modal.jsx';

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [students, setStudents] = useState([]);
  const [permMeta, setPermMeta] = useState({ allPermissions: [], roleDefaults: {} });
  const [roleFilter, setRoleFilter] = useState('');
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [linkModalUser, setLinkModalUser] = useState(null);
  const [permModalUser, setPermModalUser] = useState(null);
  const [selectedPerms, setSelectedPerms] = useState([]);
  const [linkStudentId, setLinkStudentId] = useState('');
  const [linkRel, setLinkRel] = useState('Parent');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: 'Password123!',
    role: 'bursar',
    department: 'General Studies',
    gradeLevel: 'Grade 10',
    admissionNumber: ''
  });

  async function loadAll() {
    setError('');
    try {
      const qs = roleFilter ? `?role=${roleFilter}` : '';
      const [uData, sData, metaData] = await Promise.all([
        apiRequest(`/users${qs}`),
        apiRequest('/students'),
        apiRequest('/users/permissions-meta')
      ]);
      setUsers(uData.users);
      setStudents(sData.students);
      setPermMeta(metaData);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, [roleFilter]);

  async function handleCreateUser(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/users', {
        method: 'POST',
        body: JSON.stringify(form)
      });
      setCreateOpen(false);
      setForm({
        name: '',
        email: '',
        password: 'Password123!',
        role: 'bursar',
        department: 'General Studies',
        gradeLevel: 'Grade 10',
        admissionNumber: ''
      });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRoleChange(targetUser, newRole) {
    try {
      await apiRequest(`/users/${targetUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: newRole })
      });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleToggleActive(targetUser) {
    try {
      await apiRequest(`/users/${targetUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !targetUser.is_active })
      });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(targetUser) {
    if (!window.confirm(`Delete user ${targetUser.name}?`)) return;
    try {
      await apiRequest(`/users/${targetUser.id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function openPermissionsModal(u) {
    setPermModalUser(u);
    setSelectedPerms(u.effective_permissions || []);
  }

  async function handleSavePermissions(resetToDefault = false) {
    if (!permModalUser) return;
    try {
      await apiRequest(`/users/${permModalUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ permissions: resetToDefault ? null : selectedPerms })
      });
      setPermModalUser(null);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function togglePerm(perm) {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  }

  async function handleLinkStudent(e) {
    e.preventDefault();
    if (!linkModalUser || !linkStudentId) return;
    try {
      await apiRequest(`/users/${linkModalUser.id}/link-student`, {
        method: 'POST',
        body: JSON.stringify({ studentId: Number(linkStudentId), relationship: linkRel })
      });
      setLinkModalUser(null);
      setLinkStudentId('');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUnlinkStudent(parentUserId, studentId) {
    await apiRequest(`/users/${parentUserId}/link-student/${studentId}`, { method: 'DELETE' });
    await loadAll();
  }

  return (
    <div className="card">
      <div className="toolbar">
        <div className="toolbar-group">
          <h3 style={{ margin: 0 }}>Authorized Personnel & User Accounts</h3>
          <select className="select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="">All Roles</option>
            <option value="admin">Admin</option>
            <option value="bursar">Bursar (Finance)</option>
            <option value="teacher">Teacher</option>
            <option value="student">Student</option>
            <option value="parent">Parent</option>
          </select>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
          <Plus size={16} /> Create User
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Profile / Linked Students</th>
              <th>Data Access</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const isSelf = u.id === currentUser.id;
              return (
                <tr key={u.id}>
                  <td><strong>{u.name}</strong></td>
                  <td>{u.email}</td>
                  <td>
                    <select
                      className="select"
                      disabled={isSelf}
                      value={u.role}
                      onChange={(e) => handleRoleChange(u, e.target.value)}
                    >
                      <option value="admin">Admin</option>
                      <option value="bursar">Bursar</option>
                      <option value="teacher">Teacher</option>
                      <option value="student">Student</option>
                      <option value="parent">Parent</option>
                    </select>
                  </td>
                  <td>
                    {u.role === 'student' && (u.admission_number || u.student_code) &&
                      `${u.admission_number || u.student_code} (${u.grade_level})`}
                    {u.role === 'teacher' && u.employee_code && `${u.employee_code} (${u.department})`}
                    {u.role === 'bursar' && 'Finance & Fee Statements'}
                    {u.role === 'parent' && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        {u.linked_students?.map((ls) => (
                          <span key={ls.student_id} className="badge badge-parent" style={{ gap: 4 }}>
                            {ls.student_name}
                            <button
                              type="button"
                              onClick={() => handleUnlinkStudent(u.id, ls.student_id)}
                              style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, color: 'inherit' }}
                              title="Unlink"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setLinkModalUser(u)}
                        >
                          <Link2 size={12} /> Link Child
                        </button>
                      </div>
                    )}
                    {u.role === 'admin' && 'Full System Access'}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={u.role === 'admin'}
                      onClick={() => openPermissionsModal(u)}
                    >
                      <KeyRound size={13} />{' '}
                      {u.role === 'admin'
                        ? 'All Permissions'
                        : `${u.effective_permissions?.length || 0} perms${u.has_custom_permissions ? ' (custom)' : ''}`}
                    </button>
                  </td>
                  <td>
                    <span className={`badge ${u.is_active ? 'badge-active' : 'badge-inactive'}`}>
                      {u.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <div className="toolbar-group">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={isSelf}
                        onClick={() => handleToggleActive(u)}
                      >
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={isSelf}
                        onClick={() => handleDelete(u)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {createOpen && (
        <Modal title="Create User Account" onClose={() => setCreateOpen(false)}>
          <form onSubmit={handleCreateUser} className="form-grid">
            <div className="field">
              <label>Full Name</label>
              <input
                className="input"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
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
            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Role</label>
                <select
                  className="select"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                >
                  <option value="admin">Admin</option>
                  <option value="bursar">Bursar (Finance)</option>
                  <option value="teacher">Teacher</option>
                  <option value="student">Student</option>
                  <option value="parent">Parent</option>
                </select>
              </div>
              <div className="field">
                <label>Password</label>
                <input
                  type="password"
                  className="input"
                  required
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
            </div>
            {form.role === 'teacher' && (
              <div className="field">
                <label>Department</label>
                <input
                  className="input"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                />
              </div>
            )}
            {form.role === 'student' && (
              <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div className="field">
                  <label>Admission Number</label>
                  <input
                    className="input"
                    placeholder="Auto if blank"
                    value={form.admissionNumber}
                    onChange={(e) => setForm({ ...form, admissionNumber: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Grade Level</label>
                  <select
                    className="select"
                    value={form.gradeLevel}
                    onChange={(e) => setForm({ ...form, gradeLevel: e.target.value })}
                  >
                    <option>Grade 9</option>
                    <option>Grade 10</option>
                    <option>Grade 11</option>
                    <option>Grade 12</option>
                  </select>
                </div>
              </div>
            )}
            <div className="toolbar-group" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Create User
              </button>
            </div>
          </form>
        </Modal>
      )}

      {permModalUser && (
        <Modal title={`Data Permissions · ${permModalUser.name}`} onClose={() => setPermModalUser(null)}>
          <p style={{ margin: '0 0 12px', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            Configure specific data access permissions for <strong>{permModalUser.name}</strong> ({permModalUser.role}).
          </p>
          <div className="perm-grid" style={{ marginBottom: 16 }}>
            {permMeta.allPermissions.map((perm) => (
              <label key={perm} className="perm-item">
                <input
                  type="checkbox"
                  checked={selectedPerms.includes(perm)}
                  onChange={() => togglePerm(perm)}
                />
                <span>{perm}</span>
              </label>
            ))}
          </div>
          <div className="toolbar-group" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleSavePermissions(true)}>
              Reset to Role Default
            </button>
            <div className="toolbar-group">
              <button type="button" className="btn btn-secondary" onClick={() => setPermModalUser(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={() => handleSavePermissions(false)}>
                Save Permissions
              </button>
            </div>
          </div>
        </Modal>
      )}

      {linkModalUser && (
        <Modal title={`Link Student to ${linkModalUser.name}`} onClose={() => setLinkModalUser(null)}>
          <form onSubmit={handleLinkStudent} className="form-grid">
            <div className="field">
              <label>Student</label>
              <select
                className="select"
                required
                value={linkStudentId}
                onChange={(e) => setLinkStudentId(e.target.value)}
              >
                <option value="">Choose student...</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.admission_number || s.student_code})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Relationship</label>
              <input
                className="input"
                value={linkRel}
                onChange={(e) => setLinkRel(e.target.value)}
              />
            </div>
            <div className="toolbar-group" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setLinkModalUser(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Link Student
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
