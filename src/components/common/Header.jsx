import React, { useState, useRef, useEffect } from 'react';
import { Bell, ChevronDown, Check } from 'lucide-react';

const ROLE_OPTIONS = [
  { id: 'student', label: 'Student' },
  { id: 'admin', label: 'Admin' },
  { id: 'teacher', label: 'Teacher' },
  { id: 'parent', label: 'Parent' }
];

export default function Header({ currentRole, onRoleChange, onOpenNotifications, unreadCount = 0 }) {
  const [isRoleMenuOpen, setIsRoleMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!isRoleMenuOpen) return;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsRoleMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsRoleMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isRoleMenuOpen]);

  const activeRoleLabel = ROLE_OPTIONS.find(r => r.id === currentRole)?.label || currentRole?.toUpperCase() || 'Student';

  return (
    <header style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '12px 16px',
      paddingTop: 'calc(12px + var(--safe-area-top, env(safe-area-inset-top, 0px)))',
      background: 'var(--surface)',
      borderBottom: '1px solid var(--border)',
      position: 'sticky',
      top: 0,
      zIndex: 50,
      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)'
    }}>
      {/* Brand & Logo */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div style={{
          width: '38px',
          height: '38px',
          borderRadius: '10px',
          border: '1px solid var(--border)',
          background: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          boxShadow: '0 2px 6px rgba(10, 31, 61, 0.08)'
        }}>
          <img
            src="/logo.png"
            alt="ASPIRE Learning Centre emblem"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain'
            }}
          />
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <h2 style={{
              fontSize: '17px',
              fontWeight: 900,
              color: 'var(--brand-900)',
              letterSpacing: '-0.02em',
              lineHeight: 1.1,
              margin: 0
            }}>
              ASPIRE
            </h2>
            <span style={{
              width: '5px',
              height: '5px',
              borderRadius: '50%',
              background: 'var(--accent-500)',
              display: 'inline-block'
            }} />
          </div>
          <span style={{
            fontSize: '9.5px',
            color: 'var(--accent-600)',
            fontFamily: 'var(--font-body)',
            fontWeight: 800,
            letterSpacing: '0.06em',
            textTransform: 'uppercase'
          }}>
            LEARNING CENTRE
          </span>
        </div>
      </div>

      {/* Right Controls: Profile Switcher Dropdown & Notifications Bell */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <div ref={menuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            onClick={() => setIsRoleMenuOpen(prev => !prev)}
            aria-haspopup="listbox"
            aria-expanded={isRoleMenuOpen}
            aria-label="Switch profile role"
            style={{
              padding: '5px 10px',
              borderRadius: 'var(--radius-full)',
              background: 'var(--accent-50)',
              border: '1px solid var(--border-accent)',
              fontSize: '10.5px',
              fontWeight: 800,
              color: 'var(--accent-700)',
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              cursor: 'pointer'
            }}
          >
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--accent-500)' }} />
            <span>{activeRoleLabel}</span>
            <ChevronDown
              size={13}
              style={{
                transform: isRoleMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.18s ease'
              }}
            />
          </button>

          {isRoleMenuOpen && (
            <div
              role="listbox"
              aria-label="Select profile role"
              style={{
                position: 'absolute',
                top: 'calc(100% + 6px)',
                right: 0,
                minWidth: '148px',
                background: 'var(--surface, #ffffff)',
                border: '1px solid var(--border, #e2e8f0)',
                borderRadius: '12px',
                boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)',
                padding: '6px',
                zIndex: 100,
                display: 'flex',
                flexDirection: 'column',
                gap: '2px'
              }}
            >
              {ROLE_OPTIONS.map((roleOpt) => {
                const isSelected = currentRole === roleOpt.id;
                return (
                  <button
                    key={roleOpt.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onRoleChange?.(roleOpt.id);
                      setIsRoleMenuOpen(false);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: 'none',
                      background: isSelected ? 'var(--accent-50, #fff7ed)' : 'transparent',
                      color: isSelected ? 'var(--accent-700, #c2410c)' : 'var(--brand-900, #0f172a)',
                      fontSize: '12.5px',
                      fontWeight: isSelected ? 800 : 600,
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <span>{roleOpt.label}</span>
                    {isSelected && <Check size={14} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Notifications Icon Button */}
        <button
          onClick={onOpenNotifications}
          aria-label={`Announcements and Notice Board${unreadCount > 0 ? `, ${unreadCount} unread notices` : ''}`}
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            width: '38px',
            height: '38px',
            borderRadius: '10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            position: 'relative',
            boxShadow: 'var(--shadow-sm)',
            transition: 'all 0.22s var(--ease-smooth)'
          }}
          title={`Notice Board ${unreadCount > 0 ? `(${unreadCount} unread)` : ''}`}
        >
          <Bell size={18} color="var(--brand-900)" />
          {unreadCount > 0 && (
            <span style={{
              position: 'absolute',
              top: '-3px',
              right: '-3px',
              minWidth: '18px',
              height: '18px',
              padding: '0 4px',
              background: 'linear-gradient(135deg, var(--accent-600), var(--accent-500))',
              color: '#ffffff',
              borderRadius: '9999px',
              border: '1.5px solid var(--surface)',
              fontFamily: 'var(--font-mono)',
              fontSize: '9.5px',
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 6px rgba(234, 88, 12, 0.35)'
            }}>
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
