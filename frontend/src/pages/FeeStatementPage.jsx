import { useEffect, useState } from 'react';
import { CreditCard, Plus, Printer, Receipt } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal } from '../components/Modal.jsx';

export function FeeStatementPage() {
  const { hasPermission } = useAuth();
  const canWriteFees = hasPermission('fees:write');
  const canReadAllFees = hasPermission('fees:read');

  const [statements, setStatements] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [invoiceModal, setInvoiceModal] = useState(false);
  const [paymentModal, setPaymentModal] = useState(false);
  const [invForm, setInvForm] = useState({
    studentId: '',
    academic_term: 'Fall 2026',
    description: '',
    amount_due: '',
    discount_amount: '0',
    due_date: '2026-10-15'
  });
  const [payForm, setPayForm] = useState({
    studentId: '',
    amount_paid: '',
    payment_method: 'Bank Transfer',
    reference: '',
    notes: ''
  });

  async function loadStatements() {
    setError('');
    try {
      const data = await apiRequest('/fees/statements');
      setStatements(data.statements);
      if (data.statements.length > 0 && !selectedStudentId) {
        setSelectedStudentId(String(data.statements[0].student.id));
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadStatements();
  }, []);

  const currentStatement =
    statements.find((s) => String(s.student.id) === String(selectedStudentId)) || statements[0];

  async function handleCreateInvoice(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiRequest('/fees/invoices', {
        method: 'POST',
        body: JSON.stringify({
          ...invForm,
          studentId: Number(invForm.studentId || currentStatement?.student.id),
          amount_due: Number(invForm.amount_due),
          discount_amount: Number(invForm.discount_amount || 0)
        })
      });
      setInvoiceModal(false);
      setMessage('Invoice added to student statement');
      await loadStatements();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRecordPayment(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiRequest('/fees/payments', {
        method: 'POST',
        body: JSON.stringify({
          ...payForm,
          studentId: Number(payForm.studentId || currentStatement?.student.id),
          amount_paid: Number(payForm.amount_paid)
        })
      });
      setPaymentModal(false);
      setMessage(`Payment recorded (Receipt: ${res.payment.receipt_number})`);
      await loadStatements();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="form-grid" style={{ gap: 18 }}>
      <div className="card no-print">
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div className="toolbar-group">
            <Receipt size={18} color="var(--primary)" />
            <h3 style={{ margin: 0 }}>Fee Statement</h3>
            {statements.length > 1 && (
              <select
                className="select"
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
              >
                {statements.map((st) => (
                  <option key={st.student.id} value={st.student.id}>
                    {st.student.student_name} ({st.student.admission_number}) — Balance: ${st.summary.balance}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="toolbar-group">
            {canWriteFees && currentStatement && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setInvForm({
                      studentId: String(currentStatement.student.id),
                      academic_term: 'Fall 2026',
                      description: '',
                      amount_due: '',
                      discount_amount: '0',
                      due_date: '2026-10-15'
                    });
                    setInvoiceModal(true);
                  }}
                >
                  <Plus size={15} /> Add Charge
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setPayForm({
                      studentId: String(currentStatement.student.id),
                      amount_paid: String(currentStatement.summary.balance || ''),
                      payment_method: 'Bank Transfer',
                      reference: '',
                      notes: ''
                    });
                    setPaymentModal(true);
                  }}
                >
                  <CreditCard size={15} /> Record Payment
                </button>
              </>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
              <Printer size={15} /> Print Statement
            </button>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      {canReadAllFees && statements.length > 1 && (
        <div className="card no-print">
          <h4 style={{ margin: '0 0 12px' }}>All Students Fee Ledger Overview</h4>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Admission No.</th>
                  <th>Student</th>
                  <th>Grade</th>
                  <th>Net Billed</th>
                  <th>Total Paid</th>
                  <th>Balance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {statements.map((st) => (
                  <tr
                    key={st.student.id}
                    onClick={() => setSelectedStudentId(String(st.student.id))}
                    style={{
                      cursor: 'pointer',
                      background:
                        String(st.student.id) === String(currentStatement?.student.id)
                          ? 'var(--primary-soft)'
                          : 'transparent'
                    }}
                  >
                    <td><strong>{st.student.admission_number}</strong></td>
                    <td>{st.student.student_name}</td>
                    <td>{st.student.grade_level}</td>
                    <td>${st.summary.netPayable.toLocaleString()}</td>
                    <td>${st.summary.totalPaid.toLocaleString()}</td>
                    <td><strong>${st.summary.balance.toLocaleString()}</strong></td>
                    <td>
                      <span className={`badge badge-${st.summary.status}`}>
                        {st.summary.status.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!currentStatement ? (
        <div className="card empty-state">No fee statement records available.</div>
      ) : (
        <>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
              <div>
                <h2 style={{ margin: '0 0 4px', fontSize: '1.25rem' }}>
                  {currentStatement.student.student_name}
                </h2>
                <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                  Admission No: <strong>{currentStatement.student.admission_number}</strong> ·{' '}
                  {currentStatement.student.grade_level} - {currentStatement.student.section}
                </div>
              </div>
              <span className={`badge badge-${currentStatement.summary.status}`} style={{ height: 'fit-content', fontSize: '0.85rem', padding: '5px 12px' }}>
                {currentStatement.summary.status.replace('_', ' ')}
              </span>
            </div>

            <div className="stats-grid" style={{ marginBottom: 0 }}>
              <div className="stat-card">
                <div>
                  <div className="stat-label">Total Billed</div>
                  <div className="stat-value">${currentStatement.summary.totalBilled.toLocaleString()}</div>
                </div>
              </div>
              <div className="stat-card">
                <div>
                  <div className="stat-label">Scholarships / Waivers</div>
                  <div className="stat-value">${currentStatement.summary.totalDiscount.toLocaleString()}</div>
                </div>
              </div>
              <div className="stat-card">
                <div>
                  <div className="stat-label">Total Paid</div>
                  <div className="stat-value" style={{ color: 'var(--success)' }}>
                    ${currentStatement.summary.totalPaid.toLocaleString()}
                  </div>
                </div>
              </div>
              <div className="stat-card">
                <div>
                  <div className="stat-label">Balance Due</div>
                  <div
                    className="stat-value"
                    style={{ color: currentStatement.summary.balance > 0 ? 'var(--danger)' : 'var(--success)' }}
                  >
                    ${currentStatement.summary.balance.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="two-col">
            <div className="card">
              <h3 style={{ margin: '0 0 12px' }}>Invoices & Charges</h3>
              {currentStatement.invoices.length === 0 ? (
                <div className="empty-state">No invoices billed.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Term</th>
                        <th>Description</th>
                        <th>Billed</th>
                        <th>Discount</th>
                        <th>Due Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentStatement.invoices.map((inv) => (
                        <tr key={inv.id}>
                          <td>{inv.academic_term}</td>
                          <td>{inv.description}</td>
                          <td>${inv.amount_due.toLocaleString()}</td>
                          <td>${(inv.discount_amount || 0).toLocaleString()}</td>
                          <td>{inv.due_date}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <h3 style={{ margin: '0 0 12px' }}>Payment Receipts</h3>
              {currentStatement.payments.length === 0 ? (
                <div className="empty-state">No payments recorded yet.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Receipt #</th>
                        <th>Date</th>
                        <th>Method</th>
                        <th>Amount</th>
                        <th>Ref</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentStatement.payments.map((pay) => (
                        <tr key={pay.id}>
                          <td><strong>{pay.receipt_number}</strong></td>
                          <td>{pay.paid_at}</td>
                          <td>{pay.payment_method}</td>
                          <td style={{ color: 'var(--success)' }}><strong>${pay.amount_paid.toLocaleString()}</strong></td>
                          <td>{pay.reference || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {invoiceModal && (
        <Modal title="Add Fee Charge / Invoice" onClose={() => setInvoiceModal(false)}>
          <form onSubmit={handleCreateInvoice} className="form-grid">
            <div className="field">
              <label>Description</label>
              <input
                className="input"
                required
                placeholder="e.g. Science Excursion Fee"
                value={invForm.description}
                onChange={(e) => setInvForm({ ...invForm, description: e.target.value })}
              />
            </div>
            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Amount Due ($)</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  className="input"
                  required
                  value={invForm.amount_due}
                  onChange={(e) => setInvForm({ ...invForm, amount_due: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Discount / Waiver ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="input"
                  value={invForm.discount_amount}
                  onChange={(e) => setInvForm({ ...invForm, discount_amount: e.target.value })}
                />
              </div>
            </div>
            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Academic Term</label>
                <input
                  className="input"
                  value={invForm.academic_term}
                  onChange={(e) => setInvForm({ ...invForm, academic_term: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Due Date</label>
                <input
                  type="date"
                  className="input"
                  value={invForm.due_date}
                  onChange={(e) => setInvForm({ ...invForm, due_date: e.target.value })}
                />
              </div>
            </div>
            <div className="toolbar-group" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setInvoiceModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Add Invoice
              </button>
            </div>
          </form>
        </Modal>
      )}

      {paymentModal && (
        <Modal title="Record Fee Payment" onClose={() => setPaymentModal(false)}>
          <form onSubmit={handleRecordPayment} className="form-grid">
            <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label>Amount Paid ($)</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  className="input"
                  required
                  value={payForm.amount_paid}
                  onChange={(e) => setPayForm({ ...payForm, amount_paid: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Payment Method</label>
                <select
                  className="select"
                  value={payForm.payment_method}
                  onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                >
                  <option>Bank Transfer</option>
                  <option>Card</option>
                  <option>Mobile Money</option>
                  <option>Cash</option>
                  <option>Cheque</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label>Transaction Reference</label>
              <input
                className="input"
                placeholder="e.g. TXN-90211"
                value={payForm.reference}
                onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Notes</label>
              <input
                className="input"
                value={payForm.notes}
                onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
              />
            </div>
            <div className="toolbar-group" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setPaymentModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save Payment & Generate Receipt
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
