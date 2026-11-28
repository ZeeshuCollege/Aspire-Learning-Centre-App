import React from 'react';
import { Bell, ChevronRight, AlertTriangle, Clock } from 'lucide-react';

export default function DashboardNoticeBoard({
  notices = [],
  onNoticeClick,
  onOpenAll,
  subtitle = 'Latest announcements & alerts for you'
}) {
  const unreadCount = notices.filter((n) => !n.read).length;
  const previewNotices = notices.slice(0, 3);

  return (
    <div
      className="card"
      style={{
        padding: '16px',
        borderRadius: '16px',
        borderLeft: '4px solid var(--brand-800)',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px'
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div style={{
            width: '34px',
            height: '34px',
            borderRadius: '10px',
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            color: 'var(--brand-700)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <Bell size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <h4 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--brand-900)', margin: 0 }}>
                Notice Board
              </h4>
              {unreadCount > 0 && (
                <span style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  padding: '2px 7px',
                  borderRadius: '9999px',
                  background: '#ef4444',
                  color: '#ffffff'
                }}>
                  {unreadCount} New
                </span>
              )}
            </div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>
              {subtitle}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAll}
          style={{
            background: 'var(--surface-alt)',
            border: '1px solid var(--border)',
            borderRadius: '9999px',
            padding: '5px 10px',
            fontSize: '11px',
            fontWeight: 700,
            color: 'var(--brand-800)',
            display: 'flex',
            alignItems: 'center',
            gap: '3px',
            cursor: 'pointer',
            flexShrink: 0
          }}
        >
          View All <ChevronRight size={13} />
        </button>
      </div>

      {/* Notices List or Empty State */}
      {previewNotices.length === 0 ? (
        <div
          onClick={onOpenAll}
          style={{
            padding: '14px',
            borderRadius: '12px',
            background: 'var(--surface-alt)',
            border: '1px dashed var(--border)',
            textAlign: 'center',
            fontSize: '12px',
            color: 'var(--text-muted)',
            cursor: 'pointer'
          }}
        >
          No notices for you right now. Tap to open full Notice Board.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {previewNotices.map((notice) => (
            <div
              key={notice.id}
              onClick={() => onNoticeClick && onNoticeClick(notice.id, notice)}
              style={{
                padding: '11px 12px',
                borderRadius: '12px',
                background: notice.read ? 'var(--surface-alt)' : '#fff7ed',
                border: `1px solid ${notice.read ? 'var(--border-subtle)' : '#fed7aa'}`,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                transition: 'var(--transition-smooth)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <span style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  color: notice.priority === 'high' ? '#dc2626' : 'var(--brand-700)',
                  letterSpacing: '0.04em'
                }}>
                  {notice.category || 'General'}
                  {notice.priority === 'high' && (
                    <span style={{ marginLeft: '6px', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                      <AlertTriangle size={10} /> Urgent
                    </span>
                  )}
                </span>
                <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '3px' }}>
                  <Clock size={10} /> {notice.timestamp || notice.date}
                  {!notice.read && (
                    <span style={{ width: '7px', height: '7px', borderRadius: '9999px', background: '#ea580c', display: 'inline-block', marginLeft: '4px' }} />
                  )}
                </span>
              </div>

              <div style={{ fontSize: '13px', fontWeight: notice.read ? 600 : 800, color: 'var(--text-primary)', lineHeight: 1.3 }}>
                {notice.title}
              </div>

              <div style={{
                fontSize: '11.5px',
                color: 'var(--text-secondary)',
                lineHeight: 1.4,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden'
              }}>
                {notice.message}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
