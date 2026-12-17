import {
  Award,
  BookOpen,
  CalendarCheck,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Mail,
  Receipt,
  ShieldCheck,
  UserCheck,
  Users
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export function Layout({ activePage, onNavigate, children }) {
  const { user, logout, hasPermission } = useAuth();

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, show: true },
    {
      id: 'students',
      label: user.role === 'student' ? 'My Admission Profile' : user.role === 'parent' ? 'My Children' : 'Students',
      icon: Users,
      show: true
    },
    { id: 'teachers', label: 'Teachers', icon: UserCheck, show: user.role !== 'bursar' },
    { id: 'classes', label: 'Classes & Subjects', icon: BookOpen, show: user.role !== 'bursar' },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck, show: user.role !== 'bursar' },
    { id: 'grades', label: 'Results & Grades', icon: Award, show: user.role !== 'bursar' },
    { id: 'fee-structure', label: 'Fee Structure', icon: FileSpreadsheet, show: true },
    {
      id: 'fee-statements',
      label: 'Fee Statement',
      icon: Receipt,
      show: hasPermission('fees:read') || hasPermission('fees:read_own')
    },
    { id: 'memos', label: 'Memos & Uploads', icon: FileText, show: true },
    { id: 'messages', label: 'Messages', icon: Mail, show: true },
    { id: 'users', label: 'Users & Permissions', icon: ShieldCheck, show: user.role === 'admin' }
  ];

  const visibleNav = navItems.filter((item) => item.show);
  const currentNav = visibleNav.find((n) => n.id === activePage) || visibleNav[0];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <GraduationCap size={20} />
          </div>
          <div>
            <div className="brand-title">SchoolMax</div>
            <div className="brand-sub">Academic & Finance Portal</div>
          </div>
        </div>

        <nav className="nav-list">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-btn ${activePage === item.id ? 'active' : ''}`}
                onClick={() => onNavigate(item.id)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill">
            <div className="user-pill-name">{user.name}</div>
            <div className="user-pill-email">
              {user.student?.admission_number ? `${user.student.admission_number} · ` : ''}
              {user.email}
            </div>
            <div style={{ marginTop: 6 }}>
              <span className={`badge badge-${user.role}`}>{user.role}</span>
            </div>
          </div>
          <button
            type="button"
            className="nav-btn"
            style={{ width: '100%', color: '#fca5a5' }}
            onClick={logout}
          >
            <LogOut size={18} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <h1 className="topbar-title">{currentNav?.label}</h1>
          <div className="toolbar-group">
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Signed in as <strong>{user.name}</strong>
            </span>
            <span className={`badge badge-${user.role}`}>{user.role}</span>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
