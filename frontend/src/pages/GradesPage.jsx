import { useEffect, useState } from 'react';
import { Plus, Printer, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal } from '../components/Modal.jsx';

export function GradesPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('results:write');

  const [grades, setGrades] = useState([]);
  const [classes, setClasses] = useState([]);
  const [roster, setRoster] = useState([]);
  const [filterClassId, setFilterClassId] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    classId: '',
    studentId: '',
    title: '',
    category: 'Exam',
    score: '90',
    maxScore: '100',
    remarks: ''
  });

  async function loadGrades(classId = filterClassId) {
    try {
      const qs = classId ? `?classId=${classId}` : '';
      const data = await apiRequest(`/grades${qs}`);
      setGrades(data.grades);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadGrades('');
    apiRequest('/classes')
      .then((d) => {
        setClasses(d.classes);
        if (d.classes.length > 0) {
          setForm((prev) => ({ ...prev, classId: String(d.classes[0].id) }));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!canEdit || !form.classId) return;
    apiRequest(`/classes/${form.classId}/roster`)
      .then((d) => {
        setRoster(d.students);
        if (d.students.length > 0) {
          setForm((prev) => ({ ...prev, studentId: String(d.students[0].id) }));
        } else {
          setForm((prev) => ({ ...prev, studentId: '' }));
        }
      })
      .catch(() => {});
  }, [canEdit, form.classId]);

  async function handleCreateGrade(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/grades', {
        method: 'POST',
        body: JSON.stringify({
          classId: Number(form.classId),
          studentId: Number(form.studentId),
          title: form.title,
          category: form.category,
          score: Number(form.score),
          maxScore: Number(form.maxScore),
          remarks: form.remarks
        })
      });
      setModalOpen(false);
      setForm((prev) => ({ ...prev, title: '', remarks: '' }));
      await loadGrades();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this result record?')) return;
    try {
      await apiRequest(`/grades/${id}`, { method: 'DELETE' });
      await loadGrades();
    } catch (err) {
      setError(err.message);
    }
  }

  const avgPct =
    grades.length > 0
      ? Math.round(
          (grades.reduce((sum, g) => sum + (g.score / g.max_score) * 100, 0) / grades.length) * 10
        ) / 10
      : 0;

  return (
    <div className="card">
      <div className="toolbar no-print">
        <div className="toolbar-group">
          <select
            className="select"
            value={filterClassId}
            onChange={(e) => {
              setFilterClassId(e.target.value);
              loadGrades(e.target.value);
            }}
          >
            <option value="">All Subjects / Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
          <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            Overall Average: <strong>{avgPct}%</strong> ({grades.length} result{grades.length === 1 ? '' : 's'})
          </span>
        </div>

        <div className="toolbar-group">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
            <Printer size={15} /> Print Results
          </button>
          {canEdit && (
            <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
              <Plus size={16} /> Record Result
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {grades.length === 0 ? (
        <div className="empty-state">No exam or assessment results recorded yet.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Admission No.</th>
                <th>Student</th>
                <th>Subject / Class</th>
                <th>Assessment</th>
                <th>Score</th>
                <th>Grade</th>
                <th>Remarks</th>
                {canEdit && <th className="no-print"></th>}
              </tr>
            </thead>
            <tbody>
              {grades.map((g) => {
                const pct = g.percentage ?? Math.round((g.score / g.max_score) * 100);
                return (
                  <tr key={g.id}>
                    <td>{g.graded_at}</td>
                    <td>{g.admission_number || g.student_code}</td>
                    <td>{g.student_name}</td>
                    <td>
                      <strong>{g.subject || g.class_name}</strong> ({g.class_code})
                    </td>
                    <td>
                      {g.title} <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>· {g.category}</span>
                    </td>
                    <td>
                      <strong>{g.score}</strong> / {g.max_score} ({pct}%)
                    </td>
                    <td>
                      <span className={`badge ${pct >= 70 ? 'badge-paid' : pct >= 50 ? 'badge-partial' : 'badge-unpaid'}`}>
                        {g.letter_grade || '—'}
                      </span>
                    </td>
                    <td>{g.remarks || '—'}</td>
                    {canEdit && (
                      <td className="no-print">
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(g.id)}>
                          <Trash2 size={14} />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <Modal title="Record Assessment Result" onClose={() => setModalOpen(false)}>
          <form onSubmit={handleCreateGrade} className="form-grid">
            <div className="field">
              <label>Class</label>
              <select
                className="select"
                value={form.classId}
                onChange={(e) => setForm({ ...form, classId: e.target.value })}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Student</label>
              <select
                className="select"
                required
                value={form.studentId}
                onChange={(e) => setForm({ ...form, studentId: e.target.value })}
              >
                {roster.length === 0 && <option value="">No enrolled students</option>}
                {roster.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.student_code})
                  </option>
                ))}
              </select>
            </div>
            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Assessment Title</label>
                <input
                  className="input"
                  required
                  placeholder="Unit 3 Quiz"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Category</label>
                <select
                  className="select"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  <option value="Exam">Exam</option>
                  <option value="Quiz">Quiz</option>
                  <option value="Assignment">Assignment</option>
                  <option value="Project">Project</option>
                </select>
              </div>
            </div>
            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Score</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  className="input"
                  required
                  value={form.score}
                  onChange={(e) => setForm({ ...form, score: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Max Score</label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  className="input"
                  required
                  value={form.maxScore}
                  onChange={(e) => setForm({ ...form, maxScore: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label>Remarks</label>
              <input
                className="input"
                placeholder="Optional teacher comment..."
                value={form.remarks}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              />
            </div>
            <div className="toolbar-group" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={!form.studentId}>
                Save Result
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
