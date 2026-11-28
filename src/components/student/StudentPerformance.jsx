import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft, TrendingUp, TrendingDown, Award,
  Calendar, FileText, ArrowUpRight, CheckCircle2, XCircle
} from 'lucide-react';
import MobileDropdown from '../common/MobileDropdown';
import PerformanceLineGraph from '../common/PerformanceLineGraph';
import { getStoredStudents } from '../../lib/userAuthStore';
import { doesItemMatchStudentCourse, getStudentCourse } from '../../lib/noticeUtils';
import { useDataSync } from '../../lib/syncEvents';

const norm = (v) => String(v || '').trim().toLowerCase();

function getGradeLabel(pct, isAbsent) {
  if (isAbsent) return 'Absent';
  if (pct >= 90) return 'A+';
  if (pct >= 75) return 'A';
  if (pct >= 60) return 'B';
  if (pct >= 45) return 'C';
  if (pct >= 35) return 'Pass';
  return 'Needs Improvement';
}

function parseDateMs(dateStr) {
  if (!dateStr) return 0;
  const ms = Date.parse(dateStr);
  return isNaN(ms) ? 0 : ms;
}

export default function StudentPerformance({ user, onBack, onOpenTestPaper, onNavigate }) {
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [selectedTestPoint, setSelectedTestPoint] = useState(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useDataSync(['tests', 'marks', 'students'], () => {
    setRefreshTick((t) => t + 1);
  });

  useEffect(() => {
    const handleMarksUpdated = () => setRefreshTick((t) => t + 1);
    window.addEventListener('aspire:marks-updated', handleMarksUpdated);
    return () => window.removeEventListener('aspire:marks-updated', handleMarksUpdated);
  }, []);

  const { testsList, matchedStudent } = useMemo(() => {
    const storedStudents = getStoredStudents();
    const studentMatch = (storedStudents || []).find((st) => {
      if (!st) return false;
      if (user?.id && st.id && String(st.id) === String(user.id)) return true;
      if (user?.email && st.email && norm(st.email) === norm(user.email)) return true;
      if (user?.rollNumber && st.rollNumber && norm(st.rollNumber) === norm(user.rollNumber)) return true;
      if (user?.name && user.name !== 'Student' && norm(st.name) === norm(user.name)) return true;
      return false;
    });

    const studentIds = new Set(
      [user?.id, studentMatch?.id].filter(Boolean).map((id) => String(id))
    );

    let savedTests = [];
    try {
      const parsed = JSON.parse(localStorage.getItem('aspire_tests_list') || '[]');
      if (Array.isArray(parsed)) savedTests = parsed;
    } catch {}

    const results = [];

    savedTests.forEach((test) => {
      if (!test || !doesItemMatchStudentCourse(test.course, user)) return;

      let marksMap = null;
      try {
        marksMap = JSON.parse(localStorage.getItem(`aspire_marks_${test.id}`) || 'null');
      } catch {}

      let studentEntry = null;
      if (marksMap && typeof marksMap === 'object') {
        for (const sid of studentIds) {
          if (marksMap[sid]) {
            studentEntry = marksMap[sid];
            break;
          }
        }
      }

      const maxMarks = Number(test.maxMarks) || 100;
      const passingMarks = Number(test.passingMarks) || 35;

      if (studentEntry && (studentEntry.isAbsent || (studentEntry.score !== '' && !isNaN(Number(studentEntry.score))))) {
        const scoreNum = studentEntry.isAbsent ? 0 : Number(studentEntry.score);
        const pct = studentEntry.isAbsent ? 0 : Math.round((scoreNum / maxMarks) * 100);

        const gradedScores = Object.values(marksMap)
          .filter((e) => e && !e.isAbsent && e.score !== '' && !isNaN(Number(e.score)))
          .map((e) => Number(e.score));
        const rank = studentEntry.isAbsent
          ? null
          : gradedScores.filter((s) => s > scoreNum).length + 1;
        const classAvg = gradedScores.length > 0
          ? Math.round((gradedScores.reduce((a, b) => a + b, 0) / gradedScores.length / maxMarks) * 100)
          : null;

        results.push({
          id: test.id,
          title: test.title || test.code || 'Assessment Test',
          subject: test.subject || 'General',
          chapter: test.chapter || '',
          date: test.date || 'Recent',
          score: scoreNum,
          maxMarks,
          percentage: pct,
          isAbsent: Boolean(studentEntry.isAbsent),
          passed: !studentEntry.isAbsent && scoreNum >= passingMarks,
          grade: getGradeLabel(pct, studentEntry.isAbsent),
          rank,
          totalAppeared: gradedScores.length,
          classAvg,
          remarks: studentEntry.remarks || '',
          paperUrl: test.attachmentUrl || test.paperUrl || test.fileUrl || ''
        });
      } else if ((test.status || '').toLowerCase() === 'completed' && (test.marksObtained !== undefined || test.score !== undefined)) {
        const scoreNum = Number(test.marksObtained ?? test.score ?? 0);
        const pct = Number(test.percentage ?? Math.round((scoreNum / maxMarks) * 100));
        results.push({
          id: test.id,
          title: test.title || test.code || 'Assessment Test',
          subject: test.subject || 'General',
          chapter: test.chapter || '',
          date: test.date || 'Recent',
          score: scoreNum,
          maxMarks,
          percentage: pct,
          isAbsent: false,
          passed: scoreNum >= passingMarks,
          grade: getGradeLabel(pct, false),
          rank: test.rank || null,
          totalAppeared: null,
          classAvg: null,
          remarks: '',
          paperUrl: test.attachmentUrl || test.paperUrl || test.fileUrl || ''
        });
      }
    });

    const latest = studentMatch?.latestTest || user?.latestTest;
    if (latest && latest.percentage !== undefined) {
      const alreadyIncluded = results.some((r) => norm(r.title) === norm(latest.title));
      if (!alreadyIncluded) {
        const maxM = Number(latest.maxMarks) || 100;
        const scoreN = Number(latest.score ?? Math.round((Number(latest.percentage) / 100) * maxM));
        const pctN = Number(latest.percentage);
        const isAbs = norm(latest.status) === 'absent';
        results.unshift({
          id: `latest-${studentMatch?.id || user?.id || 'student'}`,
          title: latest.title || 'Latest Assessment',
          subject: latest.subject || 'Core Subject',
          chapter: '',
          date: latest.date || 'Recent',
          score: scoreN,
          maxMarks: maxM,
          percentage: pctN,
          isAbsent: isAbs,
          passed: !isAbs && norm(latest.status) !== 'failed',
          grade: latest.grade || getGradeLabel(pctN, isAbs),
          rank: latest.rank || null,
          totalAppeared: null,
          classAvg: null,
          remarks: '',
          paperUrl: ''
        });
      }
    }

    return { testsList: results, matchedStudent: studentMatch };
  }, [user, refreshTick]);

  const subjects = useMemo(() => {
    const set = new Set(['All']);
    testsList.forEach((t) => {
      if (t.subject) set.add(t.subject);
    });
    return Array.from(set);
  }, [testsList]);

  const filteredTests = useMemo(() => {
    if (subjectFilter === 'All') return testsList;
    return testsList.filter((t) => t.subject === subjectFilter);
  }, [testsList, subjectFilter]);

  // Chronological timeline (oldest -> newest) for the SVG Trend Line Graph & deltas
  const chronologicalTimeline = useMemo(() => {
    const sorted = [...filteredTests].sort((a, b) => {
      const da = parseDateMs(a.date);
      const db = parseDateMs(b.date);
      if (da && db && da !== db) return da - db;
      return 0;
    });
    // If dates weren't parseable and list came newest-first, preserve chronological order when reversed
    const ordered = sorted.every((t) => !parseDateMs(t.date)) ? [...filteredTests].reverse() : sorted;

    return ordered.map((test, index, arr) => {
      let delta = 0;
      if (index > 0 && !test.isAbsent && !arr[index - 1].isAbsent) {
        delta = test.percentage - arr[index - 1].percentage;
      }
      return {
        ...test,
        testIndex: index + 1,
        delta,
        deltaFormatted: delta > 0 ? `+${delta}%` : `${delta}%`
      };
    });
  }, [filteredTests]);

  useEffect(() => {
    setSelectedTestPoint(null);
  }, [subjectFilter, refreshTick]);

  const profileScoreFallback = useMemo(() => {
    const raw = matchedStudent?.score ?? user?.score ?? user?.overallPerformance;
    if (raw === undefined || raw === null || raw === '') return null;
    const parsed = parseInt(String(raw), 10);
    return isNaN(parsed) ? null : parsed;
  }, [matchedStudent, user]);

  const stats = useMemo(() => {
    const valid = chronologicalTimeline.filter((t) => !t.isAbsent);
    if (valid.length === 0) {
      return {
        overall: profileScoreFallback ?? 0,
        highest: profileScoreFallback ?? 0,
        lowest: profileScoreFallback ?? 0,
        testCount: chronologicalTimeline.length,
        trendDelta: 0,
        trendDeltaFormatted: '0%'
      };
    }
    const percentages = valid.map((t) => t.percentage);
    const overall = Math.round(percentages.reduce((a, b) => a + b, 0) / percentages.length);
    const highest = Math.max(...percentages);
    const lowest = Math.min(...percentages);
    const trendDelta = percentages.length >= 2 ? percentages[percentages.length - 1] - percentages[0] : 0;

    return {
      overall,
      highest,
      lowest,
      testCount: chronologicalTimeline.length,
      trendDelta,
      trendDeltaFormatted: trendDelta > 0 ? `+${trendDelta}%` : `${trendDelta}%`
    };
  }, [chronologicalTimeline, profileScoreFallback]);

  const studentCourse = getStudentCourse(user) || matchedStudent?.course || 'Course';

  return (
    <div className="view-transition-enter" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px', paddingBottom: '90px' }}>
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
              Academic Performance
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.name || 'Student'} • {studentCourse}
            </span>
          </div>
        </div>

        <span className="badge badge-info" style={{ flexShrink: 0 }}>
          <Award size={12} /> {stats.testCount > 0 ? `${stats.overall}% AVG` : 'TRACKER'}
        </span>
      </div>

      {/* Detailed Progress KPI Card (matching Admin Student Performance view) */}
      <div
        className="card"
        style={{
          padding: '16px',
          background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
          borderRadius: '16px',
          border: '1.5px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
          <div>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontWeight: 700, textTransform: 'uppercase', display: 'block' }}>
              OVERALL STANDING
            </span>
            <strong style={{ fontSize: '15px', fontWeight: 800, color: 'var(--brand-900)' }}>
              {stats.overall >= 85 ? 'Distinction Cohort' : stats.overall >= 70 ? 'Consistent Scholar' : stats.testCount > 0 ? 'Active Progress' : 'Awaiting Evaluations'}
            </strong>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{
              background: '#ecfdf5',
              border: '1.5px solid #86efac',
              color: '#15803d',
              padding: '4px 10px',
              borderRadius: '10px',
              fontWeight: 900,
              fontSize: '15px',
              fontFamily: 'var(--font-mono)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              <TrendingUp size={14} />
              <span>{stats.testCount > 0 || profileScoreFallback !== null ? `${stats.overall}%` : '—'}</span>
            </div>
          </div>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '8px',
          paddingTop: '10px',
          borderTop: '1px solid var(--border-subtle)'
        }}>
          <div style={{
            background: stats.trendDelta >= 0 ? '#f0fdf4' : '#fef2f2',
            border: `1px solid ${stats.trendDelta >= 0 ? '#bbf7d0' : '#fecaca'}`,
            borderRadius: '10px',
            padding: '8px 4px',
            textAlign: 'center'
          }}>
            <span style={{ fontSize: '9px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 800, display: 'block' }}>
              Progression
            </span>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '2px', marginTop: '2px' }}>
              {stats.trendDelta >= 0 ? <TrendingUp size={12} color="#16a34a" /> : <TrendingDown size={12} color="#dc2626" />}
              <span style={{ fontSize: '12.5px', fontWeight: 900, color: stats.trendDelta >= 0 ? '#16a34a' : '#dc2626', fontFamily: 'var(--font-mono)' }}>
                {stats.trendDeltaFormatted}
              </span>
            </div>
          </div>

          <div style={{ background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: '10px', padding: '8px 4px', textAlign: 'center' }}>
            <span style={{ fontSize: '9px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 800, display: 'block' }}>
              Highest
            </span>
            <span style={{ fontSize: '12.5px', fontWeight: 900, color: 'var(--brand-900)', fontFamily: 'var(--font-mono)', display: 'block', marginTop: '2px' }}>
              {stats.testCount > 0 ? `${stats.highest}%` : '—'}
            </span>
          </div>

          <div style={{ background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: '10px', padding: '8px 4px', textAlign: 'center' }}>
            <span style={{ fontSize: '9px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 800, display: 'block' }}>
              Baseline
            </span>
            <span style={{ fontSize: '12.5px', fontWeight: 900, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', display: 'block', marginTop: '2px' }}>
              {stats.testCount > 0 ? `${stats.lowest}%` : '—'}
            </span>
          </div>

          <div style={{ background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: '10px', padding: '8px 4px', textAlign: 'center' }}>
            <span style={{ fontSize: '9px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 800, display: 'block' }}>
              Tests
            </span>
            <span style={{ fontSize: '12.5px', fontWeight: 900, color: 'var(--brand-900)', fontFamily: 'var(--font-mono)', display: 'block', marginTop: '2px' }}>
              {stats.testCount}
            </span>
          </div>
        </div>
      </div>

      {/* Subject Filter */}
      {subjects.length > 2 && (
        <MobileDropdown
          title="Filter by Subject"
          options={subjects.map((subj) => ({
            value: subj,
            label: subj === 'All'
              ? `All Subjects (${testsList.length})`
              : `${subj} (${testsList.filter((t) => t.subject === subj).length})`
          }))}
          value={subjectFilter}
          onChange={setSubjectFilter}
          placeholder="Filter by Subject"
        />
      )}

      {/* Interactive Performance Trend Line Graph (from Admin Portal) */}
      {chronologicalTimeline.length > 0 && (
        <div
          className="card"
          style={{
            padding: '16px 14px',
            background: 'var(--surface)',
            borderRadius: '16px',
            border: '1px solid var(--border)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', padding: '0 4px', gap: '8px' }}>
            <div>
              <h4 style={{ fontSize: '14.5px', fontWeight: 800, color: 'var(--brand-900)', margin: '0 0 2px 0' }}>
                Performance Trend Line Graph
              </h4>
              <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                Tap any node to inspect test score & change
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10px', color: '#16a34a', fontWeight: 700 }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#16a34a' }} />
                <span>Up</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10px', color: '#dc2626', fontWeight: 700 }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#dc2626' }} />
                <span>Down</span>
              </div>
            </div>
          </div>

          <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <PerformanceLineGraph
              timeline={chronologicalTimeline}
              selectedPoint={selectedTestPoint}
              onSelectPoint={(point) => setSelectedTestPoint(point)}
            />
          </div>

          {selectedTestPoint && (
            <div
              style={{
                marginTop: '12px',
                padding: '12px',
                borderRadius: '12px',
                background: 'var(--surface-alt)',
                border: '1.5px solid var(--brand-200)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                animation: 'fadeIn 0.2s ease'
              }}
            >
              <div style={{ minWidth: 0 }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', display: 'block' }}>
                  INSPECTED EVALUATION (T{selectedTestPoint.testIndex})
                </span>
                <strong style={{ fontSize: '13px', color: 'var(--brand-900)', display: 'block' }}>
                  {selectedTestPoint.title}
                </strong>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'block', marginTop: '2px' }}>
                  {selectedTestPoint.date} • Score: <strong>{selectedTestPoint.isAbsent ? 'AB' : `${selectedTestPoint.score}/${selectedTestPoint.maxMarks}`}</strong>
                </span>
              </div>

              <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
                <span style={{ fontSize: '15px', fontWeight: 900, color: 'var(--brand-900)', fontFamily: 'var(--font-mono)' }}>
                  {selectedTestPoint.percentage}%
                </span>
                <span style={{
                  fontSize: '10.5px',
                  padding: '2px 6px',
                  borderRadius: '6px',
                  fontWeight: 800,
                  fontFamily: 'var(--font-mono)',
                  background: selectedTestPoint.delta >= 0 ? '#dcfce7' : '#fee2e2',
                  color: selectedTestPoint.delta >= 0 ? '#15803d' : '#b91c1c'
                }}>
                  {selectedTestPoint.delta >= 0 ? `▲ +${selectedTestPoint.delta}%` : `▼ ${selectedTestPoint.delta}%`}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Evaluated Tests Breakdown */}
      {chronologicalTimeline.length === 0 ? (
        <div className="card" style={{ padding: '28px 20px', textAlign: 'center', borderRadius: '14px' }}>
          <TrendingUp size={34} color="var(--brand-700)" style={{ margin: '0 auto 10px auto', opacity: 0.6 }} />
          <h4 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--brand-900)', margin: '0 0 6px 0' }}>
            No Evaluated Tests Published Yet
          </h4>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '0 0 14px 0', lineHeight: 1.5 }}>
            Once faculty or institute admin publishes marks for your tests, your performance trend graph, scores, and batch rank will appear here.
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('tests')}
              className="btn-secondary"
              style={{ fontSize: '12px', padding: '9px 16px', borderRadius: '10px' }}
            >
              View Scheduled Tests
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', fontFamily: 'var(--font-mono)' }}>
            Chronological Test Breakdown ({chronologicalTimeline.length})
          </span>

          {[...chronologicalTimeline].reverse().map((test) => (
            <div
              key={test.id}
              className="card"
              style={{
                padding: '16px',
                borderRadius: '16px',
                borderLeft: `4px solid ${test.isAbsent ? 'var(--danger)' : test.percentage >= 85 ? 'var(--success)' : test.percentage >= 60 ? 'var(--brand-700)' : 'var(--warning)'}`
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{
                    fontSize: '10px',
                    fontWeight: 800,
                    padding: '2px 6px',
                    borderRadius: '5px',
                    background: 'var(--surface-alt)',
                    color: 'var(--brand-900)',
                    fontFamily: 'var(--font-mono)'
                  }}>
                    T{test.testIndex}
                  </span>
                  <span className="badge badge-info" style={{ fontSize: '10px' }}>
                    {test.subject}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  <Calendar size={12} />
                  <span>{test.date}</span>
                </div>
              </div>

              <h4 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--brand-900)', margin: '0 0 2px 0' }}>
                {test.title}
              </h4>
              {test.chapter && (
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'block', marginBottom: '8px' }}>
                  {test.chapter}
                </span>
              )}

              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '10px 12px',
                background: 'var(--surface-alt)',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                marginTop: '8px'
              }}>
                <div>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700, display: 'block', textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>
                    Score
                  </span>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                    <strong style={{ fontSize: '18px', color: test.isAbsent ? 'var(--danger)' : 'var(--brand-900)', fontFamily: 'var(--font-mono)' }}>
                      {test.isAbsent ? 'AB' : test.score}
                    </strong>
                    {!test.isAbsent && (
                      <>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          /{test.maxMarks}
                        </span>
                        <span style={{ fontSize: '11.5px', fontWeight: 800, color: test.percentage >= 75 ? 'var(--success)' : 'var(--brand-700)', fontFamily: 'var(--font-mono)', marginLeft: '4px' }}>
                          ({test.percentage}%)
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700, display: 'block', textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>
                    {test.rank ? 'Batch Rank' : 'Grade'}
                  </span>
                  <strong style={{ fontSize: '14.5px', color: 'var(--brand-800)', fontFamily: 'var(--font-mono)' }}>
                    {test.rank ? `#${test.rank}${test.totalAppeared ? `/${test.totalAppeared}` : ''}` : test.grade}
                  </strong>
                  {test.rank && (
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block' }}>
                      Grade {test.grade}
                    </span>
                  )}
                </div>
              </div>

              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '10px',
                paddingTop: '8px',
                borderTop: '1px solid var(--border-subtle)',
                fontSize: '11px'
              }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700, color: test.passed ? 'var(--success)' : 'var(--danger)' }}>
                  {test.passed ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                  {test.isAbsent ? 'Absent' : test.passed ? 'Passed' : 'Below Passing'}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-mono)' }}>
                  {test.classAvg !== null && (
                    <span style={{ color: 'var(--text-muted)' }}>Avg: {test.classAvg}%</span>
                  )}
                  {test.testIndex > 1 && (
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '2px',
                      fontWeight: 800,
                      padding: '2px 6px',
                      borderRadius: '6px',
                      background: test.delta > 0 ? '#dcfce7' : test.delta < 0 ? '#fee2e2' : 'var(--surface-alt)',
                      color: test.delta > 0 ? '#15803d' : test.delta < 0 ? '#b91c1c' : 'var(--text-muted)'
                    }}>
                      {test.delta > 0 ? <TrendingUp size={11} /> : test.delta < 0 ? <TrendingDown size={11} /> : null}
                      {test.deltaFormatted}
                    </span>
                  )}
                </div>
              </div>

              {test.remarks && (
                <div style={{ marginTop: '6px', fontSize: '11px', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                  Note: {test.remarks}
                </div>
              )}

              {test.paperUrl && onOpenTestPaper && (
                <button
                  type="button"
                  onClick={() => onOpenTestPaper({ title: test.title, subtitle: `${test.subject} • ${test.date}`, attachmentUrl: test.paperUrl })}
                  style={{
                    marginTop: '10px',
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-alt)',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: 'var(--brand-800)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <FileText size={13} />
                  <span>View Test Paper</span>
                  <ArrowUpRight size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
