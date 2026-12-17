import { hasPermission } from '../middleware/auth.js';

/**
 * Shared RBAC data-scoping helpers so each route consistently restricts
 * what a bursar, teacher, student, or parent is allowed to view or modify.
 */
export function createAccessHelpers(db) {
  function getTeacherByUserId(userId) {
    return db.prepare('SELECT * FROM teachers WHERE user_id = ?').get(userId) || null;
  }

  function getStudentByUserId(userId) {
    return db.prepare('SELECT * FROM students WHERE user_id = ?').get(userId) || null;
  }

  function getParentStudentIds(parentUserId) {
    return db
      .prepare('SELECT student_id FROM parent_students WHERE parent_user_id = ?')
      .all(parentUserId)
      .map((row) => row.student_id);
  }

  function getAccessibleStudentIds(user) {
    if (user.role === 'admin' || user.role === 'bursar' || hasPermission(user, 'fees:read')) {
      return null; // unrestricted across students
    }
    if (user.role === 'student') {
      const st = getStudentByUserId(user.id);
      return st ? [st.id] : [];
    }
    if (user.role === 'parent') {
      return getParentStudentIds(user.id);
    }
    if (user.role === 'teacher') {
      const teacher = getTeacherByUserId(user.id);
      if (!teacher) return [];
      return db
        .prepare(
          `SELECT DISTINCT e.student_id
           FROM enrollments e
           JOIN classes c ON c.id = e.class_id
           WHERE c.teacher_id = ?`
        )
        .all(teacher.id)
        .map((row) => row.student_id);
    }
    return [];
  }

  function canAccessStudent(user, studentId) {
    const ids = getAccessibleStudentIds(user);
    if (ids === null) return true;
    return ids.includes(Number(studentId));
  }

  function canAccessStudentFees(user, studentId) {
    if (user.role === 'admin' || hasPermission(user, 'fees:read')) return true;
    if (user.role === 'student') {
      const st = getStudentByUserId(user.id);
      return Boolean(st && st.id === Number(studentId));
    }
    if (user.role === 'parent') {
      return getParentStudentIds(user.id).includes(Number(studentId));
    }
    return false;
  }

  function canManageClass(user, classId) {
    if (user.role === 'admin' || hasPermission(user, 'classes:write')) return true;
    if (user.role !== 'teacher') return false;
    const teacher = getTeacherByUserId(user.id);
    if (!teacher) return false;
    const cls = db.prepare('SELECT teacher_id FROM classes WHERE id = ?').get(classId);
    return Boolean(cls && cls.teacher_id === teacher.id);
  }

  return {
    getTeacherByUserId,
    getStudentByUserId,
    getParentStudentIds,
    getAccessibleStudentIds,
    canAccessStudent,
    canAccessStudentFees,
    canManageClass
  };
}
