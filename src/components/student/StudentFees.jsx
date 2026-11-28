import React, { useState, useEffect } from 'react';
import { ArrowLeft, CheckCircle2, Clock, IndianRupee, Receipt, AlertCircle } from 'lucide-react';
import {
  getStoredFees,
  formatFeeAmount,
  formatFeeFraction,
  getDefaultFeeForCourse
} from '../../lib/feeService';
import { getStoredStudents } from '../../lib/userAuthStore';
import { getStoredNotices } from '../../lib/notificationService';
import { getStudentCourse, isNoticeForUser } from '../../lib/noticeUtils';
import { useDataSync } from '../../lib/syncEvents';

const norm = (v) => String(v || '').trim().toLowerCase();

export default function StudentFees({ user, onBack }) {
  const [feeRecord, setFeeRecord] = useState(null);
  const [feeNotices, setFeeNotices] = useState([]);

  const loadStudentFeeData = () => {
    const fees = getStoredFees();
    const students = getStoredStudents();

    const matchedStudent = (students || []).find((st) => {
      if (!st) return false;
      if (user?.id && st.id && String(st.id) === String(user.id)) return true;
      if (user?.email && st.email && norm(st.email) === norm(user.email)) return true;
      if (user?.rollNumber && st.rollNumber && norm(st.rollNumber) === norm(user.rollNumber)) return true;
      if (user?.name && user.name !== 'Student' && norm(st.name) === norm(user.name)) return true;
      return false;
    });

    const targetId = user?.id || matchedStudent?.id;
    const targetEmail = user?.email || matchedStudent?.email;
    const targetRoll = user?.rollNumber || user?.roll || matchedStudent?.rollNumber || matchedStudent?.roll;
    const targetName = (user?.name && user.name !== 'Student') ? user.name : matchedStudent?.name;
    const resolvedCourse = getStudentCourse(user) || matchedStudent?.course || 'JEE';

    const match = (fees || []).find((f) => {
      if (!f) return false;
      if (targetId && f.id && String(f.id) === String(targetId)) return true;
      if (targetEmail && f.email && norm(f.email) === norm(targetEmail)) return true;
      if (targetRoll && ((f.rollNumber && norm(f.rollNumber) === norm(targetRoll)) || (f.roll && norm(f.roll) === norm(targetRoll)))) return true;
      if (targetName && f.name && norm(f.name) === norm(targetName)) return true;
      return false;
    });

    if (match) {
      setFeeRecord({
        ...match,
        course: match.course || resolvedCourse,
        rollNumber: match.rollNumber || match.roll || targetRoll || '—'
      });
    } else {
      const defaultTotal = Number(user?.totalFee) || Number(matchedStudent?.totalFee) || getDefaultFeeForCourse(resolvedCourse);
      const defaultPaid = Number(user?.paidFee) || Number(matchedStudent?.paidFee) || 0;
      setFeeRecord({
        id: targetId,
        name: targetName || user?.name || 'Student',
        rollNumber: targetRoll || '—',
        course: resolvedCourse,
        totalFee: defaultTotal,
        paidFee: defaultPaid,
        isFullyPaid: defaultPaid >= defaultTotal && defaultTotal > 0,
        lastPaymentDate: '—',
        remarks: 'Standard Course Fee Structure'
      });
    }

    const allNotices = getStoredNotices();
    const matchedNotices = (allNotices || []).filter(
      (n) => norm(n?.category) === 'fee' && isNoticeForUser(n, user, 'student')
    );
    setFeeNotices(matchedNotices);
  };

  useDataSync(['fees', 'students', 'notices'], loadStudentFeeData);

  useEffect(() => {
    loadStudentFeeData();
    const handleFeeEvent = () => loadStudentFeeData();
    window.addEventListener('aspire:fee-alert', handleFeeEvent);
    window.addEventListener('aspire:course-fees-updated', handleFeeEvent);
    return () => {
      window.removeEventListener('aspire:fee-alert', handleFeeEvent);
      window.removeEventListener('aspire:course-fees-updated', handleFeeEvent);
    };
  }, [user?.id, user?.name, user?.email, user?.course, user?.rollNumber]);

  const total = Math.max(0, Number(feeRecord?.totalFee) || 0);
  const paid = Math.min(total || Number.MAX_SAFE_INTEGER, Math.max(0, Number(feeRecord?.paidFee) || 0));
  const pending = Math.max(0, total - paid);
  const isFull = Boolean(feeRecord?.isFullyPaid || (total > 0 && paid >= total));
  const paidPct = total > 0 ? Math.min(100, Math.max(0, Math.round((paid / total) * 100))) : 0;
  const remainingPct = Math.max(0, 100 - paidPct);

  // Donut SVG geometry for Paid vs Remaining fee graph
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const paidArc = (paidPct / 100) * circumference;

  return (
    <div className="view-transition-enter" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '90px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Home"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--brand-900)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <div style={{ minWidth: 0 }}>
            <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--brand-900)', margin: 0, letterSpacing: '-0.02em' }}>
              Fees Information
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {feeRecord?.name || user?.name || 'Student'} • {feeRecord?.course || 'Course'}
            </span>
          </div>
        </div>

        {isFull ? (
          <span className="badge badge-success" style={{ flexShrink: 0 }}>
            <CheckCircle2 size={12} /> Full Paid
          </span>
        ) : (
          <span className="badge badge-warning" style={{ flexShrink: 0 }}>
            <AlertCircle size={12} /> {paidPct}% Paid
          </span>
        )}
      </div>

      {/* Admin-Style 3-Column Fee Breakdown + Visual Fee Bar & Donut Graph */}
      <div className="card" style={{ padding: '16px', borderLeft: isFull ? '4px solid #16a34a' : '4px solid #2563eb', borderRadius: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {/* 3 Breakdown Cards matching AdminFeesModal */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
          <div style={{ background: '#f8fafc', padding: '10px 6px', borderRadius: '10px', border: '1px solid var(--border)', textAlign: 'center' }}>
            <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: 600, display: 'block' }}>Total Fee</span>
            <span style={{ fontSize: '13.5px', fontWeight: 800, color: 'var(--brand-900)', marginTop: '2px', display: 'block', fontFamily: 'var(--font-mono)' }}>
              ₹{total.toLocaleString('en-IN')}
            </span>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>({formatFeeAmount(total)})</span>
          </div>

          <div style={{ background: '#eff6ff', padding: '10px 6px', borderRadius: '10px', border: '1px solid #bfdbfe', textAlign: 'center' }}>
            <span style={{ fontSize: '10.5px', color: '#1d4ed8', fontWeight: 600, display: 'block' }}>Paid Fee</span>
            <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#1d4ed8', marginTop: '2px', display: 'block', fontFamily: 'var(--font-mono)' }}>
              ₹{paid.toLocaleString('en-IN')}
            </span>
            <span style={{ fontSize: '10px', color: '#1d4ed8' }}>({formatFeeAmount(paid)})</span>
          </div>

          <div style={{ background: isFull ? '#ecfdf5' : '#fef2f2', padding: '10px 6px', borderRadius: '10px', border: `1px solid ${isFull ? '#bbf7d0' : '#fecaca'}`, textAlign: 'center' }}>
            <span style={{ fontSize: '10.5px', color: isFull ? '#15803d' : '#b91c1c', fontWeight: 600, display: 'block' }}>Remaining</span>
            <span style={{ fontSize: '13.5px', fontWeight: 800, color: isFull ? '#15803d' : '#b91c1c', marginTop: '2px', display: 'block', fontFamily: 'var(--font-mono)' }}>
              ₹{pending.toLocaleString('en-IN')}
            </span>
            <span style={{ fontSize: '10px', color: isFull ? '#15803d' : '#b91c1c' }}>({formatFeeAmount(pending)})</span>
          </div>
        </div>

        {/* Visual Fee Bar matching AdminFeesModal (Blue = Paid, Gray = Remaining) */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '12.5px', fontWeight: 800, color: 'var(--brand-900)', fontFamily: 'var(--font-mono)' }}>
              {formatFeeFraction(paid, total)}
            </span>
            <span style={{ fontSize: '11px', fontWeight: 700, color: isFull ? '#16a34a' : 'var(--text-muted)' }}>
              {isFull ? 'Full Paid' : `${paidPct}% Paid`}
            </span>
          </div>

          <div style={{
            width: '100%',
            height: '12px',
            background: '#e2e8f0',
            borderRadius: '999px',
            overflow: 'hidden'
          }}>
            <div style={{
              width: `${paidPct}%`,
              height: '100%',
              background: isFull ? '#16a34a' : '#2563eb',
              borderRadius: '999px',
              transition: 'width 0.4s ease'
            }} />
          </div>
        </div>

        {/* Fee Settlement Distribution Graph (Donut Chart + Legend) */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          padding: '12px',
          background: 'var(--surface-alt)',
          borderRadius: '12px',
          border: '1px solid var(--border)'
        }}>
          <div style={{ position: 'relative', width: '104px', height: '104px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="104" height="104" viewBox="0 0 104 104" style={{ transform: 'rotate(-90deg)' }}>
              <circle
                cx="52"
                cy="52"
                r={radius}
                stroke="#e2e8f0"
                strokeWidth="11"
                fill="transparent"
              />
              <circle
                cx="52"
                cy="52"
                r={radius}
                stroke={isFull ? '#16a34a' : '#2563eb'}
                strokeWidth="11"
                strokeDasharray={`${paidArc} ${circumference}`}
                strokeLinecap={paidPct > 0 ? 'round' : 'butt'}
                fill="transparent"
                style={{ transition: 'stroke-dasharray 0.5s ease' }}
              />
            </svg>
            <div style={{ position: 'absolute', textAlign: 'center' }}>
              <strong style={{ fontSize: '17px', fontWeight: 900, color: 'var(--brand-900)', fontFamily: 'var(--font-mono)', display: 'block', lineHeight: 1 }}>
                {paidPct}%
              </strong>
              <span style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                Paid
              </span>
            </div>
          </div>

          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
            <span style={{ fontSize: '10.5px', fontWeight: 800, color: 'var(--brand-900)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>
              Fee Settlement Graph
            </span>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: isFull ? '#16a34a' : '#2563eb' }} />
                Paid ({paidPct}%)
              </span>
              <strong style={{ fontFamily: 'var(--font-mono)', color: isFull ? '#15803d' : '#1d4ed8' }}>
                ₹{paid.toLocaleString('en-IN')}
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: '#cbd5e1' }} />
                Pending ({remainingPct}%)
              </span>
              <strong style={{ fontFamily: 'var(--font-mono)', color: isFull ? '#15803d' : '#b91c1c' }}>
                ₹{pending.toLocaleString('en-IN')}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Account Details Breakdown */}
      <div className="card" style={{ padding: '14px 16px', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '8px', borderBottom: '1px solid var(--border-subtle)' }}>
          <Receipt size={15} color="var(--brand-700)" />
          <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--brand-900)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>
            Fee Record Details
          </span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px' }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Roll / Student ID</span>
          <strong style={{ color: 'var(--brand-900)', fontFamily: 'var(--font-mono)' }}>{feeRecord?.rollNumber || '—'}</strong>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px' }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Enrolled Course</span>
          <strong style={{ color: 'var(--brand-800)' }}>{feeRecord?.course || '—'}</strong>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px' }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Clock size={13} color="var(--text-muted)" /> Last Payment Date
          </span>
          <strong style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>{feeRecord?.lastPaymentDate || '—'}</strong>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px', gap: '12px' }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Status Note</span>
          <strong style={{ color: 'var(--text-secondary)', textAlign: 'right' }}>{feeRecord?.remarks || 'Active Account'}</strong>
        </div>
      </div>

      {/* Fee Notices / Alerts */}
      {feeNotices.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <span style={{ fontSize: '11.5px', fontWeight: 800, color: 'var(--brand-900)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Fee Alerts & Receipts ({feeNotices.length})
          </span>
          {feeNotices.map((notice) => (
            <div
              key={notice.id}
              className="card"
              style={{
                padding: '12px 14px',
                borderRadius: '12px',
                borderLeft: `3px solid ${notice.priority === 'high' ? 'var(--warning)' : 'var(--success)'}`
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <strong style={{ fontSize: '13px', color: 'var(--brand-900)' }}>{notice.title}</strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                  {notice.date || notice.timestamp}
                </span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.45 }}>
                {notice.message}
              </p>
            </div>
          ))}
        </div>
      )}

      {!isFull && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '12px 14px',
          borderRadius: '12px',
          background: '#fffbeb',
          border: '1px solid #fde68a',
          color: '#92400e',
          fontSize: '12px',
          fontWeight: 600
        }}>
          <IndianRupee size={16} style={{ flexShrink: 0 }} />
          <span>Please contact the institute office desk for fee installment payments or receipt updates.</span>
        </div>
      )}
    </div>
  );
}
