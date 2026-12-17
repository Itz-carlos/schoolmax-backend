import { useState } from 'react';
import { CheckCircle2, GraduationCap, LogIn, UserPlus } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

const DEMO_ACCOUNTS = [
  { role: 'Admin', id: 'admin@schoolmax.edu', pass: 'Admin123!', desc: 'Full system & RBAC control' },
  { role: 'Bursar (Finance)', id: 'bursar@schoolmax.edu', pass: 'Bursar123!', desc: 'Fee structures, statements & receipts' },
  { role: 'Teacher', id: 'teacher@schoolmax.edu', pass: 'Teacher123!', desc: 'Classes, attendance & results' },
  { role: 'Student (Admission)', id: 'ADM-2026-001', pass: 'Student123!', desc: 'Sign in with Admission No.' },
  { role: 'Parent', id: 'parent@schoolmax.edu', pass: 'Parent123!', desc: 'Children fees, results & memos' }
];

export function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [identifier, setIdentifier] = useState('ADM-2026-001');
  const [password, setPassword] = useState('Student123!');

  // Registration fields
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [admissionStatus, setAdmissionStatus] = useState(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [gradeLevel, setGradeLevel] = useState('Grade 10');

  const [error, setError] = useState('');
  const [accountExistsError, setAccountExistsError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleCheckAdmission() {
    if (!admissionNumber.trim()) return;
    setError('');
    setAccountExistsError(false);
    try {
      const res = await apiRequest('/auth/check-admission', {
        method: 'POST',
        body: JSON.stringify({ admissionNumber: admissionNumber.trim() })
      });
      setAdmissionStatus(res);
      if (res.found && res.gradeLevel) {
        setGradeLevel(res.gradeLevel);
      }
      if (res.hasAccount) {
        setAccountExistsError(true);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setAccountExistsError(false);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(identifier, password);
      } else {
        await register({
          admissionNumber: admissionNumber.trim(),
          name,
          email,
          password,
          gradeLevel
        });
      }
    } catch (err) {
      setError(err.message);
      if (err.data?.accountExists) {
        setAccountExistsError(true);
      }
      if (err.data?.needsRegistration) {
        setAdmissionNumber(identifier);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin(acc) {
    setMode('login');
    setIdentifier(acc.id);
    setPassword(acc.pass);
    setError('');
    setAccountExistsError(false);
    setSubmitting(true);
    try {
      await login(acc.id, acc.pass);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-hero">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
              <div className="brand-icon" style={{ background: 'rgba(255,255,255,0.18)' }}>
                <GraduationCap size={22} />
              </div>
              <span style={{ fontSize: '1.25rem', fontWeight: 700 }}>SchoolMax Portal</span>
            </div>
            <h2 style={{ fontSize: '1.65rem', margin: '0 0 10px', lineHeight: 1.2 }}>
              Student, Parent & Authorized Staff Portal
            </h2>
            <p style={{ color: '#c7d2fe', fontSize: '0.92rem', margin: 0 }}>
              Sign in with your <strong>School Admission Number</strong> or email to check fee
              statements, fee structures, exam results, memos, and direct messages.
            </p>
            <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.1)', fontSize: '0.8rem', color: '#e0e7ff' }}>
              <strong>Test Admission Account Claim:</strong> Switch to <em>Create Account</em> and
              enter pre-admitted number <code>ADM-2026-005</code> to activate a student portal account.
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#c7d2fe' }}>
              Quick Demo Sign-In
            </div>
            <div className="demo-grid">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  className="demo-btn"
                  disabled={submitting}
                  onClick={() => handleDemoLogin(acc)}
                >
                  <div style={{ fontWeight: 700 }}>{acc.role}</div>
                  <div style={{ opacity: 0.85, fontSize: '0.73rem' }}>{acc.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="auth-form-panel">
          <div className="toolbar-group" style={{ marginBottom: 20 }}>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setMode('login');
                setError('');
                setAccountExistsError(false);
              }}
            >
              <LogIn size={15} /> Sign In
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'register' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setMode('register');
                setPassword('');
                setError('');
                setAccountExistsError(false);
              }}
            >
              <UserPlus size={15} /> Create Account
            </button>
          </div>

          <h2 style={{ margin: '0 0 6px', fontSize: '1.35rem' }}>
            {mode === 'login' ? 'Sign In to SchoolMax' : 'Create Student Portal Account'}
          </h2>
          <p style={{ margin: '0 0 18px', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {mode === 'login'
              ? 'Use your School Admission Number (e.g. ADM-2026-001) or school email.'
              : 'Enter your School Admission Number to activate your admitted profile, or register as a new student.'}
          </p>

          {error && (
            <div className="alert alert-error">
              <div>{error}</div>
              {accountExistsError && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: 8 }}
                  onClick={() => {
                    setMode('login');
                    setIdentifier(admissionNumber || email);
                    setError('');
                    setAccountExistsError(false);
                  }}
                >
                  Switch to Sign In with {admissionNumber || email}
                </button>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="form-grid">
            {mode === 'login' ? (
              <div className="field">
                <label htmlFor="identifier">School Admission Number or Email</label>
                <input
                  id="identifier"
                  className="input"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ADM-2026-001 or you@schoolmax.edu"
                />
              </div>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="adm">School Admission Number (optional for new applicant)</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      id="adm"
                      className="input"
                      style={{ flex: 1 }}
                      value={admissionNumber}
                      onChange={(e) => {
                        setAdmissionNumber(e.target.value);
                        setAdmissionStatus(null);
                      }}
                      placeholder="e.g. ADM-2026-005"
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleCheckAdmission}
                    >
                      Verify
                    </button>
                  </div>
                  {admissionStatus && (
                    <div style={{ fontSize: '0.8rem', marginTop: 4 }}>
                      {admissionStatus.found && !admissionStatus.hasAccount && (
                        <span style={{ color: 'var(--success)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <CheckCircle2 size={14} /> Admitted ({admissionStatus.gradeLevel} - {admissionStatus.section}). Ready to create account!
                        </span>
                      )}
                      {admissionStatus.found && admissionStatus.hasAccount && (
                        <span style={{ color: 'var(--danger)' }}>
                          Account already exists for {admissionStatus.admissionNumber}. Please sign in.
                        </span>
                      )}
                      {!admissionStatus.found && (
                        <span style={{ color: 'var(--text-muted)' }}>
                          Not pre-listed; a new student admission profile will be created.
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="name">Full Name</label>
                  <input
                    id="name"
                    className="input"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Brian Kiptoo"
                  />
                </div>

                <div className="two-col" style={{ gridTemplateColumns: '1.2fr 0.8fr' }}>
                  <div className="field">
                    <label htmlFor="reg-email">Email Address</label>
                    <input
                      id="reg-email"
                      type="email"
                      className="input"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@schoolmax.edu"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="grade">Grade Level</label>
                    <select
                      id="grade"
                      className="select"
                      value={gradeLevel}
                      onChange={(e) => setGradeLevel(e.target.value)}
                    >
                      <option>Grade 9</option>
                      <option>Grade 10</option>
                      <option>Grade 11</option>
                      <option>Grade 12</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                className="input"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting} style={{ marginTop: 6 }}>
              {submitting ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
