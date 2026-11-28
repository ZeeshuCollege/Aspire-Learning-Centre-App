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

export function doesRecipientMatchNotice(recipient, notice) {
  if (!recipient || !notice) return false;
  const role = String(recipient.role || '').toLowerCase();

  // Admins do not get broadcast popups for admin posts
  if (role === 'admin') return false;

  if (Array.isArray(notice.targetRoles) && notice.targetRoles.length > 0) {
    if (!notice.targetRoles.map(r => String(r).toLowerCase()).includes(role)) {
      return false;
    }
  }

  // Individual student/parent targeting
  if (notice.targetStudentId !== undefined || notice.targetStudentEmail || notice.targetStudentName) {
    const targetId = notice.targetStudentId !== undefined ? String(notice.targetStudentId) : '';
    const targetEmail = String(notice.targetStudentEmail || '').trim().toLowerCase();
    const targetName = String(notice.targetStudentName || '').trim().toLowerCase();

    if (role === 'student') {
      return Boolean(
        (targetId && recipient.userId && targetId === recipient.userId) ||
        (targetEmail && recipient.email && targetEmail === recipient.email) ||
        (targetName && recipient.name && targetName === recipient.name.toLowerCase())
      );
    }

    if (role === 'parent') {
      const childId = recipient.linkedChild?.id || '';
      const childEmail = recipient.linkedChild?.email || '';
      const childName = String(recipient.linkedChild?.name || '').toLowerCase();
      if (childId || childEmail || childName) {
        return Boolean(
          (targetId && childId && targetId === childId) ||
          (targetEmail && childEmail && targetEmail === childEmail) ||
          (targetName && childName && targetName === childName)
        );
      }
    }

    if (role === 'teacher') return false;
  }

  if (role === 'teacher') return true;

  const targetCourses = notice.courses || notice.targetCourses;
  if (!Array.isArray(targetCourses) || targetCourses.length === 0) return true;
  if (targetCourses.some(c => {
    const s = String(c).trim().toLowerCase();
    return s === 'all' || s === 'all courses' || s === 'all batches';
  })) {
    return true;
  }

  const recipientCourse = role === 'parent'
    ? (recipient.linkedChild?.course || recipient.course)
    : recipient.course;
  const normRecipientCourse = normalizeCourse(recipientCourse);
  if (!normRecipientCourse) return false;

  return targetCourses.some(c => normalizeCourse(String(c)) === normRecipientCourse);
}
