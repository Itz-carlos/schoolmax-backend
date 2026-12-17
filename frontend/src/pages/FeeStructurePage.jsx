import { useEffect, useState } from 'react';
import { FileSpreadsheet, Plus, Receipt, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal } from '../components/Modal.jsx';

const EMPTY_FORM = {
  academic_term: 'Fall 2026',
  grade_level: 'Grade 10',
  tuition_fee: '1600',
  lab_fee: '150',
  library_fee: '60',
  sports_fee: '80',
  exam_fee: '100',
  other_fee: '50',
  due_date: '2026-10-15',
  notes: ''
};

export function FeeStructurePage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('fees:write');

  const [structures, setStructures] = useState([]);
  const [gradeFilter, setGradeFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadStructures() {
    setError('');
    try {
      const qs = gradeFilter ? `?gradeLevel=${encodeURIComponent(gradeFilter)}` : '';
      const data = await apiRequest(`/fees/structures${qs}`);
      setStructures(data.structures);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadStructures();
  }, [gradeFilter]);

  function openEdit(s) {
    setForm({
      academic_term: s.academic_term,
      grade_level: s.grade_level,
      tuition_fee: String(s.tuition_fee),
      lab_fee: String(s.lab_fee),
      library_fee: String(s.library_fee),
      sports_fee: String(s.sports_fee),
      exam_fee: String(s.exam_fee),
      other_fee: String(s.other_fee),
      due_date: s.due_date,
      notes: s.notes || ''
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiRequest('/fees/structures', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          tuition_fee: Number(form.tuition_fee),
          lab_fee: Number(form.lab_fee),
          library_fee: Number(form.library_fee),
          sports_fee: Number(form.sports_fee),
          exam_fee: Number(form.exam_fee),
          other_fee: Number(form.other_fee)
        })
      });
      setModalOpen(false);
      setMessage(`Fee structure saved for ${form.grade_level} (${form.academic_term})`);
      await loadStructures();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleBillGrade(s) {
    if (!window.confirm(`Generate fee invoices ($${s.total_amount}) for all active ${s.grade_level} students?`)) {
      return;
    }
    setError('');
    setMessage('');
    try {
      const res = await apiRequest('/fees/invoices', {
        method: 'POST',
        body: JSON.stringify({
          academic_term: s.academic_term,
          grade_level: s.grade_level
        })
      });
      setMessage(res.message);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(s) {
    if (!window.confirm(`Delete fee structure for ${s.grade_level} (${s.academic_term})?`)) return;
    try {
      await apiRequest(`/fees/structures/${s.id}`, { method: 'DELETE' });
      await loadStructures();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="card">
      <div className="toolbar">
        <div className="toolbar-group">
          <FileSpreadsheet size={18} color="var(--primary)" />
          <h3 style={{ margin: 0 }}>School Fee Structure</h3>
          <select className="select" value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)}>
            <option value="">All Grades</option>
            <option value="Grade 9">Grade 9</option>
            <option value="Grade 10">Grade 10</option>
            <option value="Grade 11">Grade 11</option>
            <option value="Grade 12">Grade 12</option>
          </select>
        </div>

        {canEdit && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setForm(EMPTY_FORM);
              setModalOpen(true);
            }}
          >
            <Plus size={16} /> Add / Update Fee Structure
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      {structures.length === 0 ? (
        <div className="empty-state">No fee structures published yet.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Term</th>
                <th>Grade</th>
                <th>Tuition</th>
                <th>Lab</th>
                <th>Library</th>
                <th>Sports</th>
                <th>Exam</th>
                <th>Other</th>
                <th>Total Fee</th>
                <th>Due Date</th>
                {canEdit && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {structures.map((s) => (
                <tr key={s.id}>
                  <td>{s.academic_term}</td>
                  <td><strong>{s.grade_level}</strong></td>
                  <td>${s.tuition_fee.toLocaleString()}</td>
                  <td>${s.lab_fee.toLocaleString()}</td>
                  <td>${s.library_fee.toLocaleString()}</td>
                  <td>${s.sports_fee.toLocaleString()}</td>
                  <td>${s.exam_fee.toLocaleString()}</td>
                  <td>${s.other_fee.toLocaleString()}</td>
                  <td><strong style={{ color: 'var(--primary)' }}>${s.total_amount.toLocaleString()}</strong></td>
                  <td>{s.due_date}</td>
                  {canEdit && (
                    <td>
                      <div className="toolbar-group">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(s)}>
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          title="Generate invoices for grade"
                          onClick={() => handleBillGrade(s)}
                        >
                          <Receipt size={14} /> Bill Grade
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(s)}>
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
        <Modal title="Configure Fee Structure" onClose={() => setModalOpen(false)}>
          <form onSubmit={handleSave} className="form-grid">
            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Academic Term</label>
                <input
                  className="input"
                  required
                  value={form.academic_term}
                  onChange={(e) => setForm({ ...form, academic_term: e.target.value })}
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

            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Tuition Fee ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="input"
                  value={form.tuition_fee}
                  onChange={(e) => setForm({ ...form, tuition_fee: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Lab Fee ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="input"
                  value={form.lab_fee}
                  onChange={(e) => setForm({ ...form, lab_fee: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Library Fee ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="input"
                  value={form.library_fee}
                  onChange={(e) => setForm({ ...form, library_fee: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Sports Fee ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="input"
                  value={form.sports_fee}
                  onChange={(e) => setForm({ ...form, sports_fee: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Exam Fee ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="input"
                  value={form.exam_fee}
                  onChange={(e) => setForm({ ...form, exam_fee: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Other Fee ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="input"
                  value={form.other_fee}
                  onChange={(e) => setForm({ ...form, other_fee: e.target.value })}
                />
              </div>
            </div>

            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Due Date</label>
                <input
                  type="date"
                  className="input"
                  value={form.due_date}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Notes</label>
                <input
                  className="input"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
            </div>

            <div className="toolbar-group" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save Fee Structure
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
