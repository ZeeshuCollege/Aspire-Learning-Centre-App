/**
 * ASPIRE Learning Centre - Fee Management Service
 * Manages student fee records, progress calculations, amount formatting (k and L),
 * persistent local storage, and alerts dispatch.
 */

import { getStoredStudents } from './userAuthStore.js';
import { broadcastDataChange } from './syncEvents.js';

export const FEES_STORAGE_KEY = 'aspire_fees_records_v1';

/**
 * Format amounts according to ASPIRE rules:
 * - Use 'L' for Lakh (>= 1,00,000) e.g., 100000 -> 1L, 150000 -> 1.5L
 * - Use 'k' for Thousands (>= 1,000) e.g., 11000 -> 11k, 20000 -> 20k
 * - Pure numbers for < 1000
 */
export function formatFeeAmount(val) {
  const num = Number(val);
  if (isNaN(num) || num === 0) return '0';

  if (num >= 100000) {
    const inLakhs = num / 100000;
    const formatted = Number.isInteger(inLakhs)
      ? inLakhs.toString()
      : parseFloat(inLakhs.toFixed(2)).toString();
    return `${formatted}L`;
  }

  if (num >= 1000) {
    const inThousands = num / 1000;
    const formatted = Number.isInteger(inThousands)
      ? inThousands.toString()
      : parseFloat(inThousands.toFixed(1)).toString();
    return `${formatted}k`;
  }

  return num.toString();
}

/**
 * Format paid and total into "11k/20k" or "1.5L/2L"
 */
export function formatFeeFraction(paid, total) {
  return `${formatFeeAmount(paid)}/${formatFeeAmount(total)}`;
}

export const COURSE_DEFAULT_FEES_STORAGE_KEY = 'aspire_course_default_fees_v1';

export const INITIAL_COURSE_DEFAULT_FEES = {
  'JEE (Mains + Adv)': 60000,
  'JEE': 60000,
  'NEET': 50000,
  'MHT-CET': 35000,
  '12th Science': 40000,
  '11th Science': 35000,
  'Std 10th': 25000,
  '10th': 25000,
  'Std 9th': 20000,
  '9th': 20000
};

/**
 * Retrieve saved default course fees with fallback to initial defaults
 */
export function getCourseDefaultFees() {
  try {
    const raw = localStorage.getItem(COURSE_DEFAULT_FEES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { ...INITIAL_COURSE_DEFAULT_FEES, ...parsed };
      }
    }
  } catch (e) {}
  return { ...INITIAL_COURSE_DEFAULT_FEES };
}

/**
 * Save updated default fees per course
 */
export function saveCourseDefaultFees(feesMap) {
  try {
    localStorage.setItem(COURSE_DEFAULT_FEES_STORAGE_KEY, JSON.stringify(feesMap));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aspire:course-fees-updated', { detail: feesMap }));
    }
    broadcastDataChange('fees', { type: 'course-defaults', feesMap });
  } catch (e) {}
}

/**
 * Update a specific course default fee
 */
export function updateCourseDefaultFee(courseName, amount) {
  const current = getCourseDefaultFees();
  current[courseName] = Math.max(0, Number(amount) || 0);
  saveCourseDefaultFees(current);
  return current;
}

/**
 * Resolve the default fee for a course with intelligent name matching
 */
export function getDefaultFeeForCourse(courseName) {
  if (!courseName) return 25000;
  const feesMap = getCourseDefaultFees();

  if (feesMap[courseName] !== undefined) {
    return Number(feesMap[courseName]) || 0;
  }

  const clean = courseName.toLowerCase().trim();
  for (const [key, val] of Object.entries(feesMap)) {
    const kClean = key.toLowerCase().trim();
    if (clean === kClean || clean.includes(kClean) || kClean.includes(clean)) {
      return Number(val) || 0;
    }
  }

  return 25000;
}

/**
 * Default Seed Records
 */
export const DEFAULT_FEE_RECORDS = [];

// In-memory runtime cache for snappy zero-latency UI rendering
let runtimeFeeCache = null;

/**
 * Sync local fee ledger with locally registered students
 */
export async function syncStoredFeesWithStudents() {
  const map = new Map();

  DEFAULT_FEE_RECORDS.forEach(item => {
    map.set(item.id || item.name, { ...item });
  });

  const existingFees = getStoredFees();
  existingFees.forEach(item => {
    if (item) {
      map.set(item.id || item.name, { ...item });
    }
  });

  try {
    const stored = getStoredStudents();
    if (Array.isArray(stored)) {
      stored.forEach(std => {
        const key = std.id || std.name;
        if (!map.has(key)) {
          const defaultTotal = getDefaultFeeForCourse(std.course || 'JEE');
          map.set(key, {
            id: std.id,
            name: std.name,
            roll: std.roll || std.rollNumber || '—',
            rollNumber: std.rollNumber || std.roll || '—',
            course: std.course || 'JEE',
            totalFee: defaultTotal,
            paidFee: 0,
            isFullyPaid: false,
            lastPaymentDate: '—',
            remarks: 'New Student'
          });
        }
      });
    }
  } catch (e) {}

  const list = Array.from(map.values());
  runtimeFeeCache = list;
  try { localStorage.setItem(FEES_STORAGE_KEY, JSON.stringify(list)); } catch (e) {}
  return list;
}

/**
 * Synchronous getter: Returns in-memory cache / persistent snapshot
 */
export function getStoredFees() {
  if (runtimeFeeCache && runtimeFeeCache.length > 0) {
    return runtimeFeeCache;
  }
  try {
    const raw = localStorage.getItem(FEES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        runtimeFeeCache = parsed;
        return parsed;
      }
    }
  } catch (e) {}

  runtimeFeeCache = [];
  return [];
}

/**
 * Save fee list to runtime cache and persistent local storage
 */
export function saveStoredFees(feesList) {
  runtimeFeeCache = feesList;
  try {
    localStorage.setItem(FEES_STORAGE_KEY, JSON.stringify(feesList || []));
    broadcastDataChange('fees', { count: (feesList || []).length });
  } catch (e) {}
}

/**
 * Update a student's fees details (e.g. edit paid fees from 11k to 15k out of 20k)
 */
export function updateStudentFeeRecord(studentId, updates) {
  const current = getStoredFees();

  const updatedList = current.map(item => {
    if (item.id === studentId || item.name === studentId) {
      const newTotal = updates.totalFee !== undefined ? Math.max(0, Number(updates.totalFee)) : item.totalFee;
      let newPaid = updates.paidFee !== undefined ? Math.max(0, Number(updates.paidFee)) : item.paidFee;
      if (newPaid > newTotal) {
        newPaid = newTotal;
      }
      const fullPaid = updates.isFullyPaid !== undefined
        ? updates.isFullyPaid
        : (newPaid >= newTotal && newTotal > 0);

      return {
        ...item,
        ...updates,
        totalFee: newTotal,
        paidFee: newPaid,
        isFullyPaid: fullPaid,
        lastPaymentDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      };
    }
    return item;
  });

  saveStoredFees(updatedList);
  return updatedList;
}

/**
 * Mark a student's fees as Full Paid
 */
export function markStudentAsFullPaid(studentId) {
  const current = getStoredFees();

  const updatedList = current.map(item => {
    if (item.id === studentId || item.name === studentId) {
      return {
        ...item,
        paidFee: item.totalFee,
        isFullyPaid: true,
        lastPaymentDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
        remarks: 'Marked Fully Paid by Admin'
      };
    }
    return item;
  });

  saveStoredFees(updatedList);
  return updatedList;
}

/**
 * Add a new manual fee entry by Admin
 */
export function addManualFeeRecord(record) {
  const fees = getStoredFees();
  const total = Math.max(0, Number(record.totalFee) || 0);
  const rawPaid = Math.max(0, Number(record.paidFee) || 0);
  const paid = Math.min(total, rawPaid);
  const isFull = paid >= total && total > 0;

  const newEntry = {
    id: record.id || `fee-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    name: record.name.trim(),
    roll: record.roll || record.rollNumber || '—',
    rollNumber: record.rollNumber || record.roll || '—',
    course: record.course || 'JEE',
    totalFee: total,
    paidFee: paid,
    isFullyPaid: isFull,
    lastPaymentDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    remarks: record.remarks || 'Manual Admin Entry'
  };

  const updatedList = [newEntry, ...fees];
  saveStoredFees(updatedList);

  return { updatedList, newEntry };
}

/**
 * Send Fee Alert to Student and Parent
 * Dispatches notice & broadcasts custom events
 */
export function sendFeeNotificationAlert(student) {
  const total = Number(student.totalFee) || 0;
  const paid = Number(student.paidFee) || 0;
  const remaining = Math.max(0, total - paid);
  const isCleared = student.isFullyPaid || paid >= total;
  const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const totalFormatted = formatFeeAmount(total);
  const paidFormatted = formatFeeAmount(paid);
  const remainingFormatted = formatFeeAmount(remaining);
  const fractionStr = formatFeeFraction(paid, total);

  const notice = {
    id: `fee-alert-${student.id}-${Date.now()}`,
    title: isCleared
      ? `✅ Fee Clearance Receipt: ${student.name}`
      : `⚠️ Fee Account Alert: ${student.name}`,
    message: isCleared
      ? `Full Fee Notification for ${student.name} (${student.course}): All fees totaling ₹${total.toLocaleString('en-IN')} (${totalFormatted}) have been fully settled (${fractionStr}). Account is in good standing.`
      : `Institute Fee Notice for ${student.name} (${student.course}): Total Fee: ₹${total.toLocaleString('en-IN')} (${totalFormatted}), Paid: ₹${paid.toLocaleString('en-IN')} (${paidFormatted}), Outstanding Balance: ₹${remaining.toLocaleString('en-IN')} (${remainingFormatted}). Status: ${fractionStr} Paid. Kindly clear the pending balance at institute desk or via online portal.`,
    category: 'Fee',
    priority: isCleared ? 'normal' : 'high',
    timestamp: 'Just now',
    date: today,
    read: false,
    studentId: student.id,
    studentName: student.name,
    targetStudentId: student.id,
    targetStudentName: student.name,
    targetStudentEmail: student.email,
    targetRoles: ['student', 'parent'],
    courses: student.course ? [student.course] : ['All Courses'],
    feeDetails: {
      totalFee: total,
      paidFee: paid,
      remainingFee: remaining,
      fraction: fractionStr,
      isFullyPaid: isCleared
    }
  };

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aspire:fee-alert', {
      detail: { notice, student }
    }));
  }

  return notice;
}

/**
 * Automatically create or update student fee ledger entry when enrolled
 */
export function createOrUpdateStudentFeeRecord(studentData) {
  if (!studentData || !studentData.name) return null;
  const currentFees = getStoredFees();

  const total = studentData.totalFee !== undefined && Number(studentData.totalFee) > 0
    ? Number(studentData.totalFee)
    : getDefaultFeeForCourse(studentData.course);

  const rawPaid = Number(studentData.paidFee) || 0;
  const paid = Math.min(total, Math.max(0, rawPaid));
  const isFull = (paid >= total && total > 0) || Boolean(studentData.isFullyPaid);

  const existingIdx = currentFees.findIndex(f =>
    (studentData.id && f.id === studentData.id) ||
    (studentData.roll && (f.roll === studentData.roll || f.rollNumber === studentData.roll)) ||
    f.name.toLowerCase().trim() === studentData.name.toLowerCase().trim()
  );

  let newOrUpdatedRecord;
  let updatedList;

  if (existingIdx >= 0) {
    newOrUpdatedRecord = {
      ...currentFees[existingIdx],
      name: studentData.name.trim(),
      roll: studentData.roll || studentData.rollNumber || currentFees[existingIdx].roll || '—',
      rollNumber: studentData.rollNumber || studentData.roll || currentFees[existingIdx].rollNumber || '—',
      course: studentData.course || currentFees[existingIdx].course || 'JEE',
      totalFee: total,
      paidFee: paid,
      isFullyPaid: isFull,
      lastPaymentDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      remarks: studentData.remarks || currentFees[existingIdx].remarks || 'Student Enrollment'
    };
    updatedList = [...currentFees];
    updatedList[existingIdx] = newOrUpdatedRecord;
  } else {
    newOrUpdatedRecord = {
      id: studentData.id || `fee-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name: studentData.name.trim(),
      roll: studentData.roll || studentData.rollNumber || '—',
      rollNumber: studentData.rollNumber || studentData.roll || '—',
      course: studentData.course || 'JEE',
      totalFee: total,
      paidFee: paid,
      isFullyPaid: isFull,
      lastPaymentDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      remarks: studentData.remarks || 'New Student Enrollment'
    };
    updatedList = [newOrUpdatedRecord, ...currentFees];
  }

  saveStoredFees(updatedList);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aspire:fee-alert', { detail: { record: newOrUpdatedRecord } }));
    window.dispatchEvent(new Event('storage'));
  }

  return newOrUpdatedRecord;
}
