import { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { Layout } from './components/Layout.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { StudentsPage } from './pages/StudentsPage.jsx';
import { TeachersPage } from './pages/TeachersPage.jsx';
import { ClassesPage } from './pages/ClassesPage.jsx';
import { AttendancePage } from './pages/AttendancePage.jsx';
import { GradesPage } from './pages/GradesPage.jsx';
import { UsersPage } from './pages/UsersPage.jsx';
import { FeeStructurePage } from './pages/FeeStructurePage.jsx';
import { FeeStatementPage } from './pages/FeeStatementPage.jsx';
import { MemosPage } from './pages/MemosPage.jsx';
import { MessagesPage } from './pages/MessagesPage.jsx';

function AppShell() {
  const { user, loading, hasPermission } = useAuth();
  const [activePage, setActivePage] = useState('dashboard');

  if (loading) {
    return (
      <div className="auth-page">
        <div className="card">Loading SchoolMax...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  let page = activePage;
  if (page === 'users' && user.role !== 'admin') page = 'dashboard';
  if (page === 'fee-statements' && !hasPermission('fees:read') && !hasPermission('fees:read_own')) {
    page = 'dashboard';
  }
  if (['teachers', 'classes', 'attendance', 'grades'].includes(page) && user.role === 'bursar') {
    page = 'dashboard';
  }

  return (
    <Layout activePage={page} onNavigate={setActivePage}>
      {page === 'dashboard' && <DashboardPage onNavigate={setActivePage} />}
      {page === 'students' && <StudentsPage />}
      {page === 'teachers' && <TeachersPage />}
      {page === 'classes' && <ClassesPage />}
      {page === 'attendance' && <AttendancePage />}
      {page === 'grades' && <GradesPage />}
      {page === 'fee-structure' && <FeeStructurePage />}
      {page === 'fee-statements' && <FeeStatementPage />}
      {page === 'memos' && <MemosPage />}
      {page === 'messages' && <MessagesPage />}
      {page === 'users' && user.role === 'admin' && <UsersPage />}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
