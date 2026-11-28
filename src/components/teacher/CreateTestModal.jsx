import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Upload, CheckCircle2 } from 'lucide-react';
import MobileDropdown from '../common/MobileDropdown';
import { COURSE_OPTIONS } from '../admin/AdminStudyMaterialsModal';
import { broadcastDataChange } from '../../lib/syncEvents';
import { uploadFileToCloudinary } from '../../lib/cloudinaryStorage';
import { publishTargetedNotice } from '../../lib/notificationService';

export default function CreateTestModal({ isOpen, onClose, onCreated }) {
  const [testName, setTestName] = useState('');
  const [course, setCourse] = useState('All Courses');
  const [subject, setSubject] = useState('Physics');
  const [chapter, setChapter] = useState('Laws of Motion');
  const [date, setDate] = useState('2025-04-18');
  const [duration, setDuration] = useState('1 hr 30 min');
  const [fileUploaded, setFileUploaded] = useState(false);
  const [fileName, setFileName] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [cloudMeta, setCloudMeta] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [isClosing, setIsClosing] = useState(false);

  if (!isOpen) return null;

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      onClose();
      setIsClosing(false);
    }, 380);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setIsUploading(true);
    setUploadProgress(0);
    try {
      const uploaded = await uploadFileToCloudinary(file, {
        folder: 'question-papers',
        onProgress: (evt) => {
          if (typeof evt?.progress === 'number') setUploadProgress(Math.round(evt.progress));
        }
      });
      setAttachmentUrl(uploaded.url);
      setCloudMeta({
        publicId: uploaded.publicId,
        resourceType: uploaded.resourceType,
        size: uploaded.bytes ? `${Math.max(1, Math.round(uploaded.bytes / 1024))} KB` : 'PDF Paper'
      });
      setFileName(file.name);
      setFileUploaded(true);
      setUploadProgress(100);
    } catch (err) {
      setUploadError(err?.message || 'Failed to upload test paper to Cloudinary.');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!testName || isUploading) return;

    const newTest = {
      id: `t-${Date.now()}`,
      code: testName,
      title: testName,
      course: course === 'All Courses' ? 'All' : course,
      subject,
      chapter,
      date,
      duration,
      maxMarks: 100,
      status: 'Upcoming',
      size: cloudMeta?.size || 'PDF Paper',
      attachmentUrl: attachmentUrl || '',
      paperUrl: attachmentUrl || '',
      ...(cloudMeta ? { cloudinaryPublicId: cloudMeta.publicId, cloudinaryResourceType: cloudMeta.resourceType } : {})
    };

    try {
      const saved = localStorage.getItem('aspire_tests_list');
      const list = saved ? JSON.parse(saved) : [];
      list.push(newTest);
      localStorage.setItem('aspire_tests_list', JSON.stringify(list));
      broadcastDataChange('tests', { test: newTest });
    } catch (err) {}

    publishTargetedNotice({
      title: `📝 New Test Scheduled: ${newTest.title}`,
      message: `${newTest.subject} (${newTest.chapter}) test scheduled for ${course} on ${newTest.date} (${newTest.duration}).`,
      category: 'Test',
      courses: course === 'All Courses' ? ['All Courses'] : [course],
      targetRoles: ['student', 'parent', 'teacher'],
      priority: 'high'
    });

    if (onCreated) {
      onCreated(newTest);
    }
    handleClose();
  };

  const modalContent = (
    <div
      className={`modal-backdrop-05s ${isClosing ? 'closing' : ''}`}
      onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
    >
      <div className={`modal-sheet-05s ${isClosing ? 'closing' : ''}`}>
        <div className="sheet-drag-handle" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 24px', borderBottom: '1px solid var(--border)' }}>
          <h3 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--brand-900)' }}>Create Test</h3>
          <button onClick={handleClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
              Test Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Unit Test 1 - Mechanics"
              value={testName}
              onChange={e => setTestName(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 14px',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                outline: 'none'
              }}
            />
          </div>

          <MobileDropdown
            label="Target Course"
            title="Select Target Course"
            options={['All Courses', ...COURSE_OPTIONS]}
            value={course}
            onChange={val => setCourse(val)}
            placeholder="Select Target Course"
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <MobileDropdown
              label="Subject"
              title="Select Subject"
              options={[
                { value: 'Physics', label: 'Physics' },
                { value: 'Chemistry', label: 'Chemistry' },
                { value: 'Mathematics', label: 'Mathematics' },
                { value: 'Biology', label: 'Biology' }
              ]}
              value={subject}
              onChange={val => setSubject(val)}
              placeholder="Select Subject"
            />

            <MobileDropdown
              label="Duration"
              title="Select Test Duration"
              options={[
                { value: '45 mins', label: '45 mins' },
                { value: '1 hr', label: '1 hour' },
                { value: '1 hr 30 min', label: '1 hr 30 min' },
                { value: '2 hrs', label: '2 hours' },
                { value: '3 hrs', label: '3 hours (Full Test)' }
              ]}
              value={duration}
              onChange={val => setDuration(val)}
              placeholder="Select Duration"
            />
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
              Chapter / Topic
            </label>
            <input
              type="text"
              value={chapter}
              onChange={e => setChapter(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 14px',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px'
              }}
            />
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
              Test Date
            </label>
            <input
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 14px',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px'
              }}
            />
          </div>

          {/* Test Paper Upload Dropzone (Cloudinary) */}
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
              Upload Test Paper (PDF / Doc / Image to Cloudinary)
            </label>
            <label
              style={{
                display: 'block',
                border: '2px dashed var(--border)',
                borderRadius: 'var(--radius-md)',
                padding: '16px',
                textAlign: 'center',
                cursor: isUploading ? 'wait' : 'pointer',
                background: fileUploaded ? 'var(--success-tint)' : 'var(--surface-alt)'
              }}
            >
              <input
                type="file"
                accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                disabled={isUploading}
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
              {isUploading ? (
                <div style={{ color: 'var(--brand-800)', fontSize: '12px', fontWeight: 700 }}>
                  Uploading to Cloudinary... {uploadProgress}%
                </div>
              ) : fileUploaded ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: 'var(--success)', fontSize: '12px', fontWeight: 600 }}>
                  <CheckCircle2 size={16} />
                  <span>{fileName} (Stored in Cloudinary)</span>
                </div>
              ) : (
                <div style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
                  <Upload size={20} style={{ margin: '0 auto 4px auto', display: 'block', color: 'var(--brand-800)' }} />
                  <span>Tap to select question paper (PDF, max 10MB)</span>
                </div>
              )}
            </label>
            {uploadError && (
              <span style={{ fontSize: '11px', color: '#dc2626', display: 'block', marginTop: '4px', fontWeight: 600 }}>
                {uploadError}
              </span>
            )}
          </div>

          <button type="submit" disabled={isUploading} className="btn-primary" style={{ width: '100%', marginTop: '6px', opacity: isUploading ? 0.7 : 1 }}>
            {isUploading ? 'Uploading Paper...' : 'Schedule & Publish Test'}
          </button>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
