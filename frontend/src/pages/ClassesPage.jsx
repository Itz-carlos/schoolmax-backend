import { useEffect, useState } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal } from '../components/Modal.jsx';

export function ClassesPage() {
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';

  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [allStudents, setAllStudents] = useState([]);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [rosterClass, setRosterClass] = useState(null);
  const [rosterStudents, setRosterStudents] = useState([]);
  const [enrollStudentId, setEnrollStudentId] = useState('');
  const [form, setForm] = useState({
    code: '',
    name: '',
    subject: '',
    grade_level: 'Grade 10',
    schedule: 'Mon/Wed 10:00',
    room: 'Room 101',
    teacher_id: ''
  });

  async function loadClasses() {
    try {
      const data = await apiRequest('/classes');
      setClasses(data.classes);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadClasses();
    if (isAdmin) {
      apiRequest('/teachers').then((d) => setTeachers(d.teachers)).catch(() => {});
      apiRequest('/students').then((d) => setAllStudents(d.students)).catch(() => {});
    }
  }, [isAdmin]);

  async function openRoster(cls) {
    setRosterClass(cls);
    try {
      const data = await apiRequest(`/classes/${cls.id}/roster`);
      setRosterStudents(data.students);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateClass(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/classes', {
        method: 'POST',
        body: JSON.stringify(form)
      });
      setCreateOpen(false);
      setForm({
        code: '',
        name: '',
        subject: '',
        grade_level: 'Grade 10',
        schedule: 'Mon/Wed 10:00',
        room: 'Room 101',
        teacher_id: ''
      });
      await loadClasses();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleEnroll() {
    if (!enrollStudentId || !rosterClass) return;
    try {
      await apiRequest(`/classes/${rosterClass.id}/enroll`, {
        method: 'POST',
        body: JSON.stringify({ studentId: Number(enrollStudentId) })
      });
      setEnrollStudentId('');
      await openRoster(rosterClass);
      await loadClasses();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRemoveEnrollment(studentId) {
    if (!rosterClass) return;
    await apiRequest(`/classes/${rosterClass.id}/enroll/${studentId}`, { method: 'DELETE' });
    await openRoster(rosterClass);
    await loadClasses();
  }

  async function handleDeleteClass(cls) {
    if (!window.confirm(`Delete class ${cls.code} (${cls.name})?`)) return;
    await apiRequest(`/classes/${cls.id}`, { method: 'DELETE' });
    await loadClasses();
  }

  return (
    <div>
      <div className="toolbar">
        <h3 style={{ margin: 0 }}>Classes & Subjects</h3>
        {isAdmin && (
          <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <Plus size={16} /> Create Class
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {classes.length === 0 ? (
        <div className="card empty-state">No classes assigned or enrolled.</div>
      ) : (
        <div className="class-grid">
          {classes.map((c) => (
            <div key={c.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="badge badge-teacher">{c.code}</span>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{c.grade_level}</span>
              </div>
              <div>
                <h4 style={{ margin: '0 0 2px', fontSize: '1.05rem' }}>{c.name}</h4>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{c.subject}</div>
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                <div><strong>Teacher:</strong> {c.teacher_name || 'Unassigned'}</div>
                <div><strong>Schedule:</strong> {c.schedule} · {c.room}</div>
                <div><strong>Enrolled:</strong> {c.student_count} student(s)</div>
              </div>
              <div className="toolbar-group" style={{ marginTop: 'auto', paddingTop: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => openRoster(c)}>
                  <Users size={14} /> Roster
                </button>
                {isAdmin && (
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteClass(c)}>
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {createOpen && (
        <Modal title="Create New Class" onClose={() => setCreateOpen(false)}>
          <form onSubmit={handleCreateClass} className="form-grid">
            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Class Code</label>
                <input
                  className="input"
                  required
                  placeholder="ENG-101"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                />
              </div>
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
            </div>
            <div className="field">
              <label>Class Name</label>
              <input
                className="input"
                required
                placeholder="World Literature"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Subject</label>
              <input
                className="input"
                required
                placeholder="English"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
              />
            </div>
            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Schedule</label>
                <input
                  className="input"
                  required
                  value={form.schedule}
                  onChange={(e) => setForm({ ...form, schedule: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Room</label>
                <input
                  className="input"
                  required
                  value={form.room}
                  onChange={(e) => setForm({ ...form, room: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label>Assigned Teacher</label>
              <select
                className="select"
                value={form.teacher_id}
                onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.department})
                  </option>
                ))}
              </select>
            </div>
            <div className="toolbar-group" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Create Class
              </button>
            </div>
          </form>
        </Modal>
      )}

      {rosterClass && (
        <Modal title={`Roster · ${rosterClass.code} ${rosterClass.name}`} onClose={() => setRosterClass(null)}>
          {isAdmin && (
            <div className="toolbar" style={{ marginBottom: 14 }}>
              <select
                className="select"
                style={{ flex: 1 }}
                value={enrollStudentId}
                onChange={(e) => setEnrollStudentId(e.target.value)}
              >
                <option value="">Select student to enroll...</option>
                {allStudents.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.student_code})
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleEnroll}>
                Enroll
              </button>
            </div>
          )}

          {rosterStudents.length === 0 ? (
            <div className="empty-state">No students enrolled yet.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Grade</th>
                  {isAdmin && <th></th>}
                </tr>
              </thead>
              <tbody>
                {rosterStudents.map((st) => (
                  <tr key={st.id}>
                    <td>{st.student_code}</td>
                    <td>{st.name}</td>
                    <td>{st.grade_level} - {st.section}</td>
                    {isAdmin && (
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleRemoveEnrollment(st.id)}
                        >
                          Remove
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Modal>
      )}
    </div>
  );
}
