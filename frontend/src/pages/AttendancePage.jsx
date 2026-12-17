import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export function AttendancePage() {
  const { user } = useAuth();
  const canMark = user.role === 'admin' || user.role === 'teacher';

  const [classes, setClasses] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [roster, setRoster] = useState([]);
  const [entries, setEntries] = useState({});
  const [records, setRecords] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadHistory(classId) {
    const params = new URLSearchParams();
    if (classId) params.set('classId', classId);
    const data = await apiRequest(`/attendance?${params.toString()}`);
    setRecords(data.records);
  }

  useEffect(() => {
    apiRequest('/classes')
      .then((d) => {
        setClasses(d.classes);
        if (d.classes.length > 0) {
          setSelectedClassId(String(d.classes[0].id));
        }
      })
      .catch((err) => setError(err.message));

    loadHistory('').catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!canMark || !selectedClassId) return;
    Promise.all([
      apiRequest(`/classes/${selectedClassId}/roster`),
      apiRequest(`/attendance?classId=${selectedClassId}&date=${date}`)
    ])
      .then(([rosterData, attData]) => {
        setRoster(rosterData.students);
        const existingMap = {};
        for (const r of attData.records) {
          existingMap[r.student_id] = { status: r.status, notes: r.notes || '' };
        }
        const nextEntries = {};
        for (const st of rosterData.students) {
          nextEntries[st.id] = existingMap[st.id] || { status: 'present', notes: '' };
        }
        setEntries(nextEntries);
      })
      .catch((err) => setError(err.message));
  }, [canMark, selectedClassId, date]);

  async function handleSaveAttendance(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const payload = {
        classId: Number(selectedClassId),
        date,
        entries: roster.map((st) => ({
          studentId: st.id,
          status: entries[st.id]?.status || 'present',
          notes: entries[st.id]?.notes || ''
        }))
      };
      const res = await apiRequest('/attendance/mark', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setMessage(res.message);
      await loadHistory('');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="form-grid" style={{ gap: 20 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      {canMark && (
        <form onSubmit={handleSaveAttendance} className="card">
          <div className="toolbar">
            <h3 style={{ margin: 0 }}>Take Daily Attendance</h3>
            <div className="toolbar-group">
              <select
                className="select"
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                className="input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={roster.length === 0}>
                <Save size={16} /> Save Roll Call
              </button>
            </div>
          </div>

          {roster.length === 0 ? (
            <div className="empty-state">No students enrolled in this class.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student Code</th>
                    <th>Student Name</th>
                    <th>Status</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {roster.map((st) => (
                    <tr key={st.id}>
                      <td><strong>{st.student_code}</strong></td>
                      <td>{st.name}</td>
                      <td>
                        <select
                          className="select"
                          value={entries[st.id]?.status || 'present'}
                          onChange={(e) =>
                            setEntries((prev) => ({
                              ...prev,
                              [st.id]: { ...prev[st.id], status: e.target.value }
                            }))
                          }
                        >
                          <option value="present">Present</option>
                          <option value="late">Late</option>
                          <option value="absent">Absent</option>
                          <option value="excused">Excused</option>
                        </select>
                      </td>
                      <td>
                        <input
                          className="input"
                          style={{ width: '100%' }}
                          placeholder="Optional remarks..."
                          value={entries[st.id]?.notes || ''}
                          onChange={(e) =>
                            setEntries((prev) => ({
                              ...prev,
                              [st.id]: { ...prev[st.id], notes: e.target.value }
                            }))
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </form>
      )}

      <div className="card">
        <h3 style={{ margin: '0 0 14px' }}>Attendance Log</h3>
        {records.length === 0 ? (
          <div className="empty-state">No attendance records found.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Student</th>
                  <th>Class</th>
                  <th>Status</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id}>
                    <td>{r.date}</td>
                    <td>{r.student_name} ({r.student_code})</td>
                    <td>{r.class_code} — {r.class_name}</td>
                    <td>
                      <span className={`badge badge-${r.status}`}>{r.status}</span>
                    </td>
                    <td>{r.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
