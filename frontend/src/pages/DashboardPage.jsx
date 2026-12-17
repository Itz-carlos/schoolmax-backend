import { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarCheck,
  DollarSign,
  FileText,
  Mail,
  Receipt,
  ShieldCheck,
  UserCheck,
  Users
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export function DashboardPage({ onNavigate }) {
  const { user, hasPermission } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <div className="card">Loading dashboard...</div>;

  const { stats } = data;

  return (
    <div>
      <div
        className="card"
        style={{
          marginBottom: 18,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: '1.25rem' }}>Welcome, {user.name}</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            {user.role === 'admin' && 'Full administrative control across academics, finance, memos, and RBAC permissions.'}
            {user.role === 'bursar' && 'Authorized Finance Personnel: manage fee structures, student statements, receipts, and notices.'}
            {user.role === 'teacher' && 'Manage assigned classes, attendance, exam results, memos, and messages.'}
            {user.role === 'student' &&
              `Admission No: ${user.student?.admission_number || '—'} · Check your results, fee statement, fee structure, memos, and messages.`}
            {user.role === 'parent' &&
              `Monitoring ${user.children?.length || 0} linked student(s): results, fee statements, attendance, and school memos.`}
          </p>
        </div>

        <div className="toolbar-group">
          {(hasPermission('fees:read') || hasPermission('fees:read_own')) && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('fee-statements')}>
              <Receipt size={15} /> Fee Statement
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('memos')}>
            <FileText size={15} /> Memos
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('messages')}>
            <Mail size={15} /> Messages {stats.unreadMessages > 0 ? `(${stats.unreadMessages})` : ''}
          </button>
          {user.role === 'admin' && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('users')}>
              <ShieldCheck size={15} /> Users & Permissions
            </button>
          )}
        </div>
      </div>

      {(user.role === 'admin' || user.role === 'bursar') && (
        <div className="stats-grid">
          <StatCard label="Total Students" value={stats.totalStudents} icon={Users} />
          {user.role === 'admin' && <StatCard label="Teachers" value={stats.totalTeachers} icon={UserCheck} />}
          <StatCard label="Fees Collected" value={`$${stats.totalPaid.toLocaleString()}`} icon={DollarSign} />
          <StatCard label="Outstanding Balance" value={`$${stats.outstandingFees.toLocaleString()}`} icon={Receipt} />
          <StatCard label="Unread Messages" value={stats.unreadMessages} icon={Mail} />
        </div>
      )}

      {user.role === 'teacher' && (
        <div className="stats-grid">
          <StatCard label="Assigned Classes" value={stats.assignedClasses} icon={BookOpen} />
          <StatCard label="Enrolled Students" value={stats.totalStudents} icon={Users} />
          <StatCard label="Results Recorded" value={stats.gradesRecorded} icon={Award} />
          <StatCard label="Unread Messages" value={stats.unreadMessages} icon={Mail} />
        </div>
      )}

      {(user.role === 'student' || user.role === 'parent') && (
        <div className="stats-grid">
          {user.role === 'parent' && (
            <StatCard label="Linked Children" value={stats.linkedStudents} icon={Users} />
          )}
          <StatCard label="Enrolled Classes" value={stats.enrolledClasses} icon={BookOpen} />
          <StatCard label="Average Result" value={`${stats.averageScore}%`} icon={Award} />
          <StatCard label="Attendance Rate" value={`${stats.attendanceRate}%`} icon={CalendarCheck} />
          <StatCard label="Fee Balance Due" value={`$${stats.feeBalance.toLocaleString()}`} icon={Receipt} />
        </div>
      )}

      {user.role === 'bursar' && (
        <div className="card">
          <div className="toolbar">
            <h3 style={{ margin: 0 }}>Recent Fee Payments</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('fee-statements')}>
              Open Fee Ledger
            </button>
          </div>
          {data.recentPayments.length === 0 ? (
            <div className="empty-state">No payments recorded yet.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Receipt #</th>
                    <th>Admission No.</th>
                    <th>Student</th>
                    <th>Method</th>
                    <th>Amount</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentPayments.map((p) => (
                    <tr key={p.id}>
                      <td><strong>{p.receipt_number}</strong></td>
                      <td>{p.admission_number}</td>
                      <td>{p.student_name}</td>
                      <td>{p.payment_method}</td>
                      <td style={{ color: 'var(--success)' }}><strong>${p.amount_paid.toLocaleString()}</strong></td>
                      <td>{p.paid_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {user.role === 'teacher' && (
        <div className="card">
          <div className="toolbar">
            <h3 style={{ margin: 0 }}>Your Assigned Classes</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('attendance')}>
              Mark Attendance
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Class</th>
                  <th>Grade Level</th>
                  <th>Schedule</th>
                  <th>Room</th>
                  <th>Students</th>
                </tr>
              </thead>
              <tbody>
                {data.classes.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.code}</strong></td>
                    <td>{c.name}</td>
                    <td>{c.grade_level}</td>
                    <td>{c.schedule}</td>
                    <td>{c.room}</td>
                    <td>{c.student_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {user.role !== 'teacher' && user.role !== 'bursar' && (
        <div className="two-col">
          <div className="card">
            <div className="toolbar">
              <h3 style={{ margin: 0 }}>Recent Results</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('grades')}>
                View Report Card
              </button>
            </div>
            {data.recentGrades.length === 0 ? (
              <div className="empty-state">No results recorded yet.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Assessment</th>
                      <th>Class</th>
                      <th>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentGrades.map((g) => (
                      <tr key={g.id}>
                        <td>{g.student_name}</td>
                        <td>{g.title}</td>
                        <td>{g.class_code}</td>
                        <td>
                          <strong>{g.score}</strong> / {g.max_score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div className="toolbar">
              <h3 style={{ margin: 0 }}>Recent Attendance</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('attendance')}>
                View All
              </button>
            </div>
            {data.recentAttendance.length === 0 ? (
              <div className="empty-state">No attendance entries yet.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Student</th>
                      <th>Class</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentAttendance.map((a) => (
                      <tr key={a.id}>
                        <td>{a.date}</td>
                        <td>{a.student_name}</td>
                        <td>{a.class_code}</td>
                        <td>
                          <span className={`badge badge-${a.status}`}>{a.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, icon: Icon }) {
  return (
    <div className="stat-card">
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
      </div>
      <div className="stat-icon">
        <Icon size={22} />
      </div>
    </div>
  );
}
