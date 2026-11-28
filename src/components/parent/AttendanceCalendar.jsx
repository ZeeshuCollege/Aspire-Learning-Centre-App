import React, { useState, useEffect } from 'react';
import { 
  CheckCircle2, XCircle, Check, X, 
  Clock, BookOpen, User, Calendar
} from 'lucide-react';
import MobileDropdown from '../common/MobileDropdown';
import { getStudentTodayAttendance } from '../../lib/attendanceService';
import { useDataSync } from '../../lib/syncEvents';

export const mock30Lectures = [];

function loadStoredLectures() {
  try {
    const raw = JSON.parse(localStorage.getItem('aspire_attendance_records_v1') || '[]');
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((r, idx) => ({
        id: r.id || idx + 1,
        number: idx + 1,
        subject: r.subject || 'Lecture',
        topic: r.batch_name || r.subject || 'Class Lecture',
        date: r.date || 'Recent',
        time: r.time || '—',
        faculty: r.teacher_name || 'Department Faculty',
        status: r.status || 'Present'
      }));
    }
  } catch {}
  return [];
}

export default function AttendanceCalendar() {
  const [filter, setFilter] = useState('all'); // 'all' | 'present' | 'absent'
  const [allLectures, setAllLectures] = useState(loadStoredLectures);
  const [selectedLecture, setSelectedLecture] = useState(() => loadStoredLectures()[0] || null);

  useEffect(() => {
    const refresh = () => {
      const next = loadStoredLectures();
      setAllLectures(next);
      setSelectedLecture((prev) => prev && next.some((l) => l.id === prev.id) ? prev : (next[0] || null));
    };
    refresh();
    window.addEventListener('aspire:attendance-updated', refresh);
    window.addEventListener('aspire:cloud-notices-synced', refresh);
    return () => {
      window.removeEventListener('aspire:attendance-updated', refresh);
      window.removeEventListener('aspire:cloud-notices-synced', refresh);
    };
  }, []);

  useDataSync(['attendance'], () => {
    const next = loadStoredLectures();
    setAllLectures(next);
    setSelectedLecture((prev) => prev && next.some((l) => l.id === prev.id) ? prev : (next[0] || null));
  });

  const presentCount = allLectures.filter(l => l.status === 'Present').length;
  const absentCount = allLectures.length - presentCount;
  const attendanceRate = allLectures.length > 0 ? Math.round((presentCount / allLectures.length) * 100) : 0;

  const displayedLectures = allLectures.filter(l => {
    if (filter === 'present') return l.status === 'Present';
    if (filter === 'absent') return l.status === 'Absent';
    return true;
  });

  return (
    <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '90px' }}>
      {/* Screen Header */}
      <div>
        <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--brand-900)', margin: '0 0 4px 0' }}>
          Attendance History
        </h3>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
          Lecture-wise attendance breakdown ({allLectures.length} recorded lectures)
        </p>
      </div>

      {/* KPI Overview Card */}
      <div className="card" style={{ padding: '16px', background: 'var(--surface)', borderRadius: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>Recorded Lectures</span>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginTop: '2px' }}>
              <span style={{ fontSize: '24px', fontWeight: 900, color: 'var(--brand-900)', fontFamily: 'JetBrains Mono, monospace' }}>
                {attendanceRate}%
              </span>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                ({presentCount} / {allLectures.length} Attended)
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 12px',
              background: '#ecfdf5',
              color: '#15803d',
              borderRadius: '9999px',
              fontSize: '11px',
              fontWeight: 700,
              border: '1px solid #bbf7d0',
              fontFamily: 'JetBrains Mono, monospace'
            }}>
              <Check size={12} strokeWidth={2.5} />
              {presentCount} Present
            </span>
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 12px',
              background: '#fef2f2',
              color: '#b91c1c',
              borderRadius: '9999px',
              fontSize: '11px',
              fontWeight: 700,
              border: '1px solid #fecaca',
              fontFamily: 'JetBrains Mono, monospace'
            }}>
              <X size={12} strokeWidth={2.5} />
              {absentCount} Absent
            </span>
          </div>
        </div>

        {/* Progress Bar */}
        <div style={{ width: '100%', height: '8px', background: 'var(--surface-alt)', borderRadius: '9999px', overflow: 'hidden' }}>
          <div style={{
            width: `${attendanceRate}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #10b981, #059669)',
            borderRadius: '9999px',
            transition: 'width 0.6s cubic-bezier(0.25, 1, 0.5, 1)'
          }} />
        </div>
      </div>

      {/* Filter Mobile Dropdown */}
      <div>
        <MobileDropdown
          title="Filter Lectures by Attendance"
          options={[
            { value: 'all', label: `All Lectures (${allLectures.length})` },
            { value: 'present', label: `Present (${presentCount})` },
            { value: 'absent', label: `Absent (${absentCount})` }
          ]}
          value={filter}
          onChange={val => setFilter(val)}
          placeholder="Filter Attendance"
        />
      </div>

      {/* 30 Lecture Blocks Card */}
      <div className="card" style={{ padding: '16px', background: 'var(--surface)', borderRadius: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h4 style={{ fontSize: '14px', fontWeight: 800, color: 'var(--brand-900)', margin: 0 }}>
            Lecture Matrix ({allLectures.length} Lectures)
          </h4>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            Tap any block to inspect
          </span>
        </div>

        {/* 6-Column Responsive Blocks Grid */}
        {displayedLectures.length === 0 ? (
          <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
            No attendance reports recorded yet.
          </div>
        ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(6, 1fr)',
          gap: '8px'
        }}>
          {displayedLectures.map(lec => {
            const isPresent = lec.status === 'Present';
            const isSelected = selectedLecture?.id === lec.id;

            return (
              <button
                key={lec.id}
                type="button"
                onClick={() => setSelectedLecture(lec)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '9px 2px',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  border: isSelected 
                    ? '2px solid var(--brand-900)' 
                    : isPresent 
                    ? '1px solid #86efac' 
                    : '1px solid #fca5a5',
                  background: isPresent ? '#ecfdf5' : '#fef2f2',
                  boxShadow: isSelected ? '0 0 0 2px rgba(15, 45, 89, 0.25)' : 'none',
                  transition: 'var(--transition-smooth)',
                  transform: isSelected ? 'scale(1.05)' : 'none',
                  position: 'relative'
                }}
                title={`Lecture #${lec.number} (${lec.subject}) - ${lec.status}`}
              >
                <span style={{
                  fontSize: '9.5px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  lineHeight: 1,
                  fontFamily: 'JetBrains Mono, monospace'
                }}>
                  L{lec.number < 10 ? `0${lec.number}` : lec.number}
                </span>

                <div style={{
                  marginTop: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '20px',
                  height: '20px',
                  borderRadius: '9999px',
                  background: isPresent ? '#10b981' : '#ef4444',
                  color: '#ffffff'
                }}>
                  {isPresent ? (
                    <Check size={11} strokeWidth={3} />
                  ) : (
                    <X size={11} strokeWidth={3} />
                  )}
                </div>

                <span style={{
                  fontSize: '9px',
                  fontWeight: 800,
                  marginTop: '3px',
                  color: isPresent ? '#15803d' : '#b91c1c',
                  fontFamily: 'JetBrains Mono, monospace'
                }}>
                  {isPresent ? 'P' : 'A'}
                </span>
              </button>
            );
          })}
        </div>
        )}

        {/* Legend */}
        <div style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '20px',
          marginTop: '16px',
          paddingTop: '12px',
          borderTop: '1px solid var(--border)',
          fontSize: '11px',
          fontWeight: 700
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{
              width: '20px',
              height: '20px',
              borderRadius: '6px',
              background: '#ecfdf5',
              border: '1px solid #86efac',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#15803d',
              fontSize: '10px',
              fontWeight: 800,
              fontFamily: 'JetBrains Mono, monospace'
            }}>
              P
            </span>
            <span style={{ color: '#15803d' }}>Present ({presentCount} Lectures)</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{
              width: '20px',
              height: '20px',
              borderRadius: '6px',
              background: '#fef2f2',
              border: '1px solid #fca5a5',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#b91c1c',
              fontSize: '10px',
              fontWeight: 800,
              fontFamily: 'JetBrains Mono, monospace'
            }}>
              A
            </span>
            <span style={{ color: '#b91c1c' }}>Absent ({absentCount} Lectures)</span>
          </div>
        </div>
      </div>

      {/* Selected Lecture Details Card */}
      {selectedLecture && (
        <div className="card" style={{
          padding: '16px',
          background: 'var(--surface)',
          borderRadius: '16px',
          borderLeft: `4px solid ${selectedLecture.status === 'Present' ? '#10b981' : '#ef4444'}`
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
            <div>
              <span style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--accent-500)', fontWeight: 800, fontFamily: 'JetBrains Mono, monospace' }}>
                Lecture #{selectedLecture.number} • {selectedLecture.subject}
              </span>
              <h4 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--brand-900)', margin: '2px 0 0 0' }}>
                {selectedLecture.topic}
              </h4>
            </div>

            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '3px 12px',
              borderRadius: '9999px',
              fontSize: '11px',
              fontWeight: 800,
              background: selectedLecture.status === 'Present' ? '#ecfdf5' : '#fef2f2',
              color: selectedLecture.status === 'Present' ? '#15803d' : '#b91c1c',
              border: `1px solid ${selectedLecture.status === 'Present' ? '#86efac' : '#fca5a5'}`
            }}>
              {selectedLecture.status === 'Present' ? (
                <>
                  <CheckCircle2 size={13} />
                  <span>Verified Present</span>
                </>
              ) : (
                <>
                  <XCircle size={13} />
                  <span>Unexcused Absent</span>
                </>
              )}
            </span>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: '8px',
            paddingTop: '10px',
            borderTop: '1px solid var(--border)',
            fontSize: '11px',
            color: 'var(--text-muted)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Calendar size={13} color="var(--brand-800)" />
              <span>{selectedLecture.date}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Clock size={13} color="var(--accent-500)" />
              <span>{selectedLecture.time}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <User size={13} color="var(--text-secondary)" />
              <span>{selectedLecture.faculty}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <BookOpen size={13} color="#8b5cf6" />
              <span>JEE (Mains + Adv) Batch</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
