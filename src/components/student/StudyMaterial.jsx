import React, { useState, useEffect } from 'react';
import { Search, FileText, Video, ChevronRight, Lightbulb } from 'lucide-react';
import MobileDropdown from '../common/MobileDropdown';
import { useDataSync } from '../../lib/syncEvents';
import { doesItemMatchStudentCourse, getStudentCourse } from '../../lib/noticeUtils';

function loadAllMaterialsAndSolutions() {
  let materials = [];
  let solutions = [];
  try {
    const rawMat = JSON.parse(localStorage.getItem('aspire_study_materials') || '[]');
    if (Array.isArray(rawMat)) materials = rawMat;
  } catch {}
  try {
    const rawSol = JSON.parse(localStorage.getItem('aspire_solutions_list') || '[]');
    if (Array.isArray(rawSol)) {
      solutions = rawSol.map((s) => ({
        ...s,
        isSolution: true,
        type: s.type || 'PDF',
        chapter: s.chapter || s.relatedPaper || 'Solution Key'
      }));
    }
  } catch {}

  const seen = new Set();
  const combined = [];
  for (const item of [...materials, ...solutions]) {
    if (!item) continue;
    const key = item.id || `${item.title}-${item.course}-${item.subject}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(item);
  }
  return combined;
}

export default function StudyMaterial({ user, onOpenViewer }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [materialsList, setMaterialsList] = useState(loadAllMaterialsAndSolutions);

  useDataSync(['materials', 'tests'], () => {
    setMaterialsList(loadAllMaterialsAndSolutions());
  });

  useEffect(() => {
    const refresh = () => setMaterialsList(loadAllMaterialsAndSolutions());
    refresh();
    window.addEventListener('aspire:cloud-notices-synced', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('aspire:cloud-notices-synced', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [user?.course, user?.enrolledCourse]);

  const studentCourse = getStudentCourse(user);
  const classMaterials = materialsList.filter((m) => doesItemMatchStudentCourse(m?.course, user));

  const filtered = classMaterials.filter((m) => {
    const matchesFilter =
      selectedFilter === 'All' ||
      (selectedFilter === 'Solution' ? Boolean(m.isSolution) : (m.type || '').toLowerCase() === selectedFilter.toLowerCase());
    const q = searchTerm.toLowerCase().trim();
    const matchesSearch =
      !q ||
      (m.title || '').toLowerCase().includes(q) ||
      (m.subject || '').toLowerCase().includes(q) ||
      (m.chapter || '').toLowerCase().includes(q) ||
      (m.course || '').toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="view-transition-enter" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '90px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--brand-900)', margin: 0, letterSpacing: '-0.02em' }}>
            Study Repository
          </h3>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            {studentCourse ? `CLASS: ${String(studentCourse).toUpperCase()} // SECURE VIEWER` : 'DIGITAL_ASSETS // SECURE VIEWER'}
          </span>
        </div>
        <span className="badge badge-accent">
          {filtered.length} Files
        </span>
      </div>

      {/* Search Input - Smooth Pill Box */}
      <div style={{ position: 'relative' }}>
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search materials, subjects, chapters..."
          style={{
            width: '100%',
            padding: '12px 14px 12px 38px',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            fontSize: '13px',
            outline: 'none',
            background: 'var(--surface)',
            boxShadow: 'var(--shadow-sm)',
            transition: 'var(--transition-smooth)'
          }}
          onFocus={(e) => {
            e.currentTarget.style.borderColor = 'var(--accent-500)';
            e.currentTarget.style.boxShadow = '0 0 0 3px rgba(249, 115, 22, 0.12)';
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = 'var(--border)';
            e.currentTarget.style.boxShadow = 'var(--shadow-sm)';
          }}
        />
        <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)' }} />
      </div>

      {/* Filter Mobile Dropdown */}
      <div>
        <MobileDropdown
          title="Filter by Material Type"
          options={[
            { value: 'All', label: 'All Formats' },
            { value: 'PDF', label: 'PDF Documents' },
            { value: 'Video', label: 'Video Lectures' },
            { value: 'Solution', label: 'Solutions & Keys' }
          ]}
          value={selectedFilter}
          onChange={(val) => setSelectedFilter(val)}
          placeholder="Filter by Type"
        />
      </div>

      {/* Material List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {filtered.length === 0 ? (
          <div className="card" style={{ padding: '36px 20px', textAlign: 'center', borderRadius: '12px' }}>
            <FileText size={36} color="var(--text-muted)" style={{ margin: '0 auto 10px auto', opacity: 0.5 }} />
            <h4 style={{ fontSize: '14.5px', fontWeight: 800, color: 'var(--brand-900)', margin: 0 }}>
              {studentCourse ? `No Study Materials for ${studentCourse}` : 'No Study Materials Available'}
            </h4>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
              Your faculty will upload class notes, solutions, and lecture materials for your class here.
            </p>
          </div>
        ) : (
          filtered.map((mat) => (
            <div
              key={mat.id}
              onClick={() => onOpenViewer({ title: mat.title, subtitle: `${mat.subject} • ${mat.chapter} (${mat.size})`, attachmentUrl: mat.attachmentUrl || mat.paperUrl || mat.fileUrl || mat.url })}
              className="card card-hover"
              style={{ padding: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', borderRadius: '12px' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  background: mat.isSolution ? '#eef2ff' : (mat.type === 'PDF' ? '#fff7ed' : 'var(--brand-50)'),
                  color: mat.isSolution ? '#4f46e5' : (mat.type === 'PDF' ? 'var(--accent-600)' : 'var(--brand-600)'),
                  border: mat.isSolution ? '1px solid #c7d2fe' : (mat.type === 'PDF' ? '1px solid #fed7aa' : '1px solid var(--brand-200)'),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  transition: 'var(--transition-smooth)'
                }}>
                  {mat.isSolution ? <Lightbulb size={20} /> : (mat.type === 'PDF' ? <FileText size={20} /> : <Video size={20} />)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <h4 style={{ fontSize: '14px', fontWeight: 800, color: 'var(--brand-900)', margin: 0 }}>{mat.title}</h4>
                    {mat.course && (
                      <span className="badge" style={{ fontSize: '9.5px', padding: '1px 6px', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}>
                        {mat.course}
                      </span>
                    )}
                  </div>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0 0', fontFamily: 'var(--font-mono)' }}>
                    {mat.subject} • {mat.chapter} • {mat.size}
                  </p>
                </div>
              </div>
              <ChevronRight size={16} color="var(--brand-700)" style={{ flexShrink: 0 }} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
