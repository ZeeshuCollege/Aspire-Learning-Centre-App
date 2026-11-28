import React, { useState, useEffect } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { getStoredFees, formatFeeAmount, formatFeeFraction } from '../../lib/feeService';
import { useDataSync } from '../../lib/syncEvents';

export default function ParentFees({ childName = 'Student' }) {
  const [feeRecord, setFeeRecord] = useState(null);

  const loadFees = () => {
    const fees = getStoredFees();
    const match = fees.find(f => (f.name || '').toLowerCase() === (childName || '').toLowerCase()) || fees[0];
    setFeeRecord(match || {
      name: childName,
      totalFee: 0,
      paidFee: 0,
      isFullyPaid: true,
      course: ''
    });
  };

  useDataSync(['fees'], loadFees);

  useEffect(() => {
    loadFees();
  }, [childName]);

  const total = feeRecord ? Number(feeRecord.totalFee) || 0 : 20000;
  const paid = feeRecord ? Number(feeRecord.paidFee) || 0 : 11000;
  const pending = Math.max(0, total - paid);
  const isFull = feeRecord ? (feeRecord.isFullyPaid || (paid >= total && total > 0)) : false;
  const paidPct = total > 0 ? Math.min(100, Math.max(0, Math.round((paid / total) * 100))) : 0;

  return (
    <div className="view-transition-enter" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '90px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--brand-900)', margin: 0, letterSpacing: '-0.02em' }}>
            Fee Account Ledger
          </h3>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            STUDENT: <b>{feeRecord?.name || childName}</b> ({feeRecord?.course || '12th Science'})
          </span>
        </div>
        {isFull ? (
          <span className="badge badge-success">
            <CheckCircle2 size={12} /> FULL PAID
          </span>
        ) : (
          <span className="badge badge-warning">
            ACTIVE DUES
          </span>
        )}
      </div>

      {/* Main Fee Summary Card - Sharp Box */}
      <div className="card" style={{ padding: '18px', borderLeft: isFull ? '4px solid var(--success)' : '4px solid var(--brand-700)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '10.5px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', fontFamily: 'var(--font-mono)', letterSpacing: '0.04em' }}>
            ACADEMIC SESSION (2025-26)
          </span>
          <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--brand-900)', fontFamily: 'var(--font-mono)' }}>
            {formatFeeFraction(paid, total)}
          </span>
        </div>
        <h2 style={{ fontSize: '26px', fontWeight: 900, color: 'var(--brand-900)', marginTop: '4px', letterSpacing: '-0.02em' }}>
          ₹{total.toLocaleString('en-IN')} <span style={{ fontSize: '14px', color: 'var(--text-muted)', fontWeight: 600 }}>({formatFeeAmount(total)})</span>
        </h2>

        {/* Paid vs Pending Breakdown */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px' }}>
          <div>
            <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>PAID LEDGER</span>
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--success)', fontFamily: 'var(--font-mono)' }}>
              ₹{paid.toLocaleString('en-IN')}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>OUTSTANDING</span>
            <div style={{ fontSize: '15px', fontWeight: 800, color: isFull ? 'var(--success)' : 'var(--danger)', fontFamily: 'var(--font-mono)' }}>
              ₹{pending.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {/* Smooth Linear Progress Bar */}
        <div style={{ width: '100%', height: '8px', background: 'var(--surface-alt)', borderRadius: '9999px', marginTop: '12px', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
          <div style={{ width: `${paidPct}%`, height: '100%', background: 'linear-gradient(90deg, var(--accent-600), var(--accent-500))', borderRadius: '9999px', transition: 'width 0.6s cubic-bezier(0.25, 1, 0.5, 1)' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            {isFull ? 'ALL DUES CLEARED' : `DUE: ₹${pending.toLocaleString('en-IN')}`}
          </span>
          <span style={{ fontSize: '11px', fontWeight: 800, color: isFull ? 'var(--success)' : 'var(--accent-600)', fontFamily: 'var(--font-mono)' }}>
            {paidPct}% SETTLED
          </span>
        </div>
      </div>
    </div>
  );
}
