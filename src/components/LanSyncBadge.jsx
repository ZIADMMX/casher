import React from 'react';
import useRealtimeSync from '../hooks/useRealtimeSync.js';
import '../styles/lanSyncBadge.css';

/**
 * LanSyncBadge
 * ------------
 * macOS-aesthetic Live Multi-Terminal Synchronizer Pill.
 *
 * Displays live LAN/Wi-Fi WebSocket state:
 * - Master Server: "خادم رئيسي (X كاشير متصل) ⚡"
 * - Remote Cashier: "متصل بالخادم ومتزامن لحظياً ⚡"
 * - Standalone: "جهاز مستقل"
 */
export default function LanSyncBadge({ className = '' }) {
  const { isConnected, mode, clientCount } = useRealtimeSync();

  let badgeClass = 'is-standalone';
  let labelText = 'جهاز مستقل';
  let titleText = 'يعمل الجهاز حالياً بوضع محلي مستقل دون ربط شبكي';

  if (mode === 'master') {
    badgeClass = 'is-master';
    labelText = `خادم رئيسي (${clientCount} كاشير متصل)`;
    titleText = `يعمل الجهاز كخادم رئيسي (Master Hub) مع بث لحظي لـ ${clientCount} جهاز متصل على الشبكة المحلية`;
  } else if (mode === 'client' && isConnected) {
    badgeClass = 'is-client';
    labelText = 'متصل بالخادم ومتزامن لحظياً';
    titleText = 'متصل بالخادم الرئيسي وتصل التحديثات لحظياً في أقل من 10ms دون ريفريش';
  }

  return (
    <div
      className={`lan-sync-badge ${badgeClass} ${className}`.trim()}
      role="status"
      aria-live="polite"
      title={titleText}
    >
      <span className="lan-sync-dot" aria-hidden="true" />
      <svg
        className="lan-sync-icon"
        viewBox="0 0 24 24"
        width="13"
        height="13"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
      </svg>
      <span className="lan-sync-text">{labelText}</span>
    </div>
  );
}
