import { getStoredStudents } from './userAuthStore';

/**
 * Normalize course strings across variations (JEE, NEET, MHT-CET, 9th, 10th, 11th, 12th)
 */
export function normalizeCourse(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const s = raw.trim().toLowerCase();

  if (s.includes('jee')) return 'jee';
  if (s.includes('neet')) return 'neet';
  if (s.includes('mht') || s.includes('cet')) return 'mht-cet';

  if (s.includes('9th') || s === '9' || s.includes('std 9') || s.includes('class 9')) return '9th';
  if (s.includes('10th') || s === '10' || s.includes('std 10') || s.includes('class 10')) return '10th';
  if (s.includes('11th') || s === '11' || s.includes('std 11') || s.includes('class 11')) return '11th';
  if (s.includes('12th') || s === '12' || s.includes('std 12') || s.includes('class 12')) return '12th';

  return s.replace(/[^a-z0-9]/g, '');
}

const normStr = (v) => String(v || '').trim().toLowerCase();

/**
 * Resolve the enrolled course/class for the currently active student user.
 */
export function getStudentCourse(user) {
  let userCourse = user?.course || user?.enrolledCourse || '';
  if (!userCourse && typeof localStorage !== 'undefined') {
    try {
      const savedProfile = JSON.parse(localStorage.getItem('aspire_student_profile') || '{}');
      userCourse = savedProfile.course || savedProfile.enrolledCourse || '';
    } catch {}
  }
  if (!userCourse && typeof localStorage !== 'undefined') {
    userCourse = localStorage.getItem('aspire_user_course') || '';
  }
  return userCourse;
}

/**
 * Return true when an academic item (study material, test, solution, timetable)
 * applies to the student's enrolled class/course.
 */
export function doesItemMatchStudentCourse(itemCourse, user) {
  const itemCourses = Array.isArray(itemCourse) ? itemCourse : [itemCourse];
  const cleaned = itemCourses.map((c) => String(c || '').trim()).filter(Boolean);
  if (cleaned.length === 0) return true;
  if (cleaned.some((c) => {
    const s = c.toLowerCase();
    return s === 'all' || s === 'all courses' || s === 'all batches';
  })) {
    return true;
  }

  const studentCourse = getStudentCourse(user);
  if (!studentCourse) return false;

  const studentCourses = Array.isArray(studentCourse)
    ? studentCourse
    : String(studentCourse).split(',');
  const normStudent = studentCourses.map(normalizeCourse).filter(Boolean);
  if (normStudent.length === 0) return false;

  return cleaned.some((c) => normStudent.includes(normalizeCourse(c)));
}

/**
 * Filter notices strictly based on role, personal targeting, and enrolled course.
 */
export function isNoticeForUser(notice, user, role) {
  if (!notice) return false;
  const activeRole = String(role || user?.role || 'student').trim().toLowerCase();
  if (activeRole === 'admin') return true;

  // Optional role targeting (e.g. ['student', 'parent'] or ['student', 'parent', 'teacher'])
  if (Array.isArray(notice.targetRoles) && notice.targetRoles.length > 0) {
    const allowedRoles = notice.targetRoles.map((r) => String(r).trim().toLowerCase());
    if (!allowedRoles.includes(activeRole)) return false;
  }

  // Individual student targeting (for personal attendance & fee alerts)
  if (notice.targetStudentId !== undefined || notice.targetStudentEmail || notice.targetStudentName) {
    const targetId = notice.targetStudentId !== undefined ? String(notice.targetStudentId) : '';
    const targetEmail = normStr(notice.targetStudentEmail);
    const targetName = normStr(notice.targetStudentName);

    if (activeRole === 'student') {
      const uId = user?.id !== undefined ? String(user.id) : '';
      const uEmail = normStr(user?.email);
      const uName = normStr(user?.name);
      return Boolean(
        (targetId && uId && targetId === uId) ||
        (targetEmail && uEmail && targetEmail === uEmail) ||
        (targetName && uName && targetName === uName)
      );
    }

    if (activeRole === 'teacher') {
      return false;
    }
  }

  // Teachers see general, test, timetable & study material notices
  if (activeRole === 'teacher') return true;

  const targetCourses = notice.courses || notice.targetCourses;
  if (!targetCourses || !Array.isArray(targetCourses) || targetCourses.length === 0) return true;
  if (targetCourses.some((t) => {
    const s = String(t).trim().toLowerCase();
    return s === 'all' || s === 'all courses' || s === 'all batches';
  })) {
    return true;
  }

  let userCourse = null;
  if (activeRole === 'student') {
    userCourse = user?.course || user?.enrolledCourse;
    if (!userCourse && typeof localStorage !== 'undefined') {
      try {
        const savedProfile = JSON.parse(localStorage.getItem('aspire_student_profile') || '{}');
        userCourse = savedProfile.course || savedProfile.enrolledCourse;
      } catch {}
    }
    if (!userCourse && typeof localStorage !== 'undefined') {
      userCourse = localStorage.getItem('aspire_user_course') || null;
    }
  }

  if (!userCourse) return false;

  const userCoursesArray = Array.isArray(userCourse) ? userCourse : [userCourse];
  const normalizedUserCourses = userCoursesArray.map(normalizeCourse).filter(Boolean);
  if (normalizedUserCourses.length === 0) return false;

  return targetCourses.some((target) => {
    const normTarget = normalizeCourse(String(target));
    return normalizedUserCourses.includes(normTarget);
  });
}
