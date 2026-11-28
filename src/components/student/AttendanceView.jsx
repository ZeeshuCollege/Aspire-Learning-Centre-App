import React, { useState, useEffect, useMemo } from 'react';
import { Calendar } from 'lucide-react';
import FullAttendanceReportModal from './FullAttendanceReportModal';
import { useDataSync } from '../../lib/syncEvents';

const STORAGE_KEY = 'aspire_attendance_records_v1';
const SUBJECT_COLORS = ['#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];
const norm = (v) => String(v || '').trim().toLowerCase();

function loadStudentAttendanceRecords(user) {
  let raw = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(parsed)) raw = parsed;
  } catch {}

  if (!user) return raw;

  const uId = user?.id ? String(user.id) : '';
  const uRoll = norm(user?.rollNumber || user?.roll);
  const uName = user?.name && user.name !== 'Student' ? norm(user.name) : '';

  if (!uId && !uRoll && !uName) return [];

  return raw.filter((rec) => {
    if (!rec) return false;
    if (uId && rec.student_id && String(rec.student_id) === uId) return true;
    if (uRoll && rec.roll && norm(rec.roll) === uRoll) return true;
    if (uName && rec.student_name && norm(rec.student_name) === uName) return true;
    return false;
  });
}

export default function AttendanceView({ user }) {
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [records, setRecords] = useState(() => loadStudentAttendanceRecords(user));

  const refresh = () => setRecords(loadStudentAttendanceRecords(user));

  useDataSync(['attendance', 'students'], refresh);

  useEffect(() => {
    refresh();
    window.addEventListener('aspire:attendance-updated', refresh);
    window.addEventListener('aspire:cloud-notices-synced', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('aspire:attendance-updated', refresh);
      window.removeEventListener('aspire:cloud-notices-synced', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [user?.id, user?.name, user?.rollNumber]);

  const { totalLectures, attendedLectures, overallPct, subjects } = useMemo(() => {
    const total = records.length;
    const attended = records.filter((r) => r.status === 'Present').length;
    const pct = total > 0 ? Math.round((attended / total) * 100) : 0;

    const bySubject = new Map();
    records.forEach((r) => {
      const subj = r.subject || 'General';
      const entry = bySubject.get(subj) || { present: 0, total: 0 };
      entry.total += 1;
      if (r.status === 'Present') entry.present += 1;
      bySubject.set(subj, entry);
    });

    const subjectList = Array.from(bySubject.entries()).map(([name, stats], idx) => ({
      name,
      percent: stats.total > 0 ? Math.round((stats.present / stats.total) * 100) : 0,
      attended: stats.present,
      total: stats.total,
      color: SUBJECT_COLORS[idx % SUBJECT_COLORS.length]
    }));

    return {
      totalLectures: total,
      attendedLectures: attended,
      overallPct: pct,
      subjects: subjectList
    };
  }, [records]);

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (overallPct / 100) * circumference;

  return (
    <div className="view-transition-enter" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '90px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--brand-900)', margin: 0, letterSpacing: '-0.02em' }}>
            Attendance Telemetry
          </h3>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            METRIC_ID // ATT-LIVE
          </span>
        </div>
        <span className={`badge ${totalLectures === 0 ? 'badge-info' : overallPct >= 75 ? 'badge-success' : 'badge-warning'}`} style={{ borderRadius: '9999px' }}>
          {totalLectures === 0 ? 'NO RECORDS' : 'VERIFIED RECORD'}
        </span>
      </div>

      {/* Radial Attendance Gauge Card */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px 20px', textAlign: 'center' }}>
        <div style={{ position: 'relative', width: '140px', height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="140" height="140" style={{ transform: 'rotate(-90deg)' }}>
            <circle
              cx="70"
              cy="70"
              r={radius}
              stroke="var(--surface-alt)"
              strokeWidth="10"
              fill="transparent"
            />
            <circle
              cx="70"
              cy="70"
              r={radius}
              stroke={totalLectures === 0 ? 'var(--border)' : overallPct >= 75 ? 'var(--success)' : 'var(--warning)'}
              strokeWidth="10"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              fill="transparent"
              style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.25, 1, 0.5, 1)' }}
            />
          </svg>

          <div style={{ position: 'absolute', textAlign: 'center' }}>
            <span style={{ fontSize: '32px', fontWeight: 900, color: 'var(--brand-900)', lineHeight: 1, fontFamily: 'var(--font-mono)' }}>
              {totalLectures > 0 ? `${overallPct}%` : '—'}
            </span>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block', marginTop: '2px', fontWeight: 700, fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>
              Cumulative
            </span>
          </div>
        </div>

        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '14px', maxWidth: '300px' }}>
          {totalLectures > 0 ? (
            <>You have attended <strong>{attendedLectures} of {totalLectures}</strong> offline lectures. Minimum required: 75%.</>
          ) : (
            <>No lecture attendance has been recorded yet. Minimum required: 75%.</>
          )}
        </p>
      </div>

      {/* Subject-Wise Breakdown List */}
      {subjects.length === 0 ? (
        <div className="card" style={{ padding: '24px 18px', textAlign: 'center', borderRadius: '14px' }}>
          <Calendar size={30} color="var(--text-muted)" style={{ margin: '0 auto 8px auto', opacity: 0.45 }} />
          <h4 style={{ fontSize: '14px', fontWeight: 800, color: 'var(--brand-900)', margin: '0 0 4px 0' }}>
            No Attendance Reports Yet
          </h4>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
            Once faculty or admin marks your lecture attendance, subject-wise reports will appear here.
          </p>
        </div>
      ) : (
        <div>
          <h4 style={{ fontSize: '13px', fontWeight: 800, color: 'var(--brand-900)', marginBottom: '10px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Course Breakdown // {subjects.length} {subjects.length === 1 ? 'Subject' : 'Subjects'}
          </h4>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {subjects.map((sub) => (
              <div key={sub.name} className="card" style={{ padding: '12px 14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-primary)' }}>
                    {sub.name} <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>({sub.attended}/{sub.total})</span>
                  </span>
                  <span style={{ fontSize: '12.5px', fontWeight: 800, color: sub.color, fontFamily: 'var(--font-mono)' }}>{sub.percent}%</span>
                </div>
                <div style={{ width: '100%', height: '8px', background: 'var(--surface-alt)', borderRadius: '9999px', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ width: `${sub.percent}%`, height: '100%', background: sub.color, borderRadius: '9999px', transition: 'width 0.8s cubic-bezier(0.25, 1, 0.5, 1)' }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        onClick={() => setIsReportOpen(true)}
        className="btn-primary"
        style={{ width: '100%', marginTop: '4px' }}
      >
        View Full Attendance Ledger
      </button>

      <FullAttendanceReportModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        user={user}
      />
    </div>
  );
}
