'use client';

import { useEffect, useState } from 'react';

function IconCopy() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <rect x="9" y="9" width="11" height="11" rx="2.2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M15 9V6.2A2.2 2.2 0 0012.8 4H6.2A2.2 2.2 0 004 6.2v6.6A2.2 2.2 0 006.2 15H9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
function IconCheck() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Shows the absolute fill URL for a form with a one-click copy button.
// The origin is only known in the browser, so we start with the path and
// upgrade after hydration (avoids a server/client mismatch).
export default function CopyLink({ id }: { id: string }) {
  const path = `/f/${id}`;
  const [url, setUrl] = useState(path);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setUrl(window.location.origin + path);
  }, [path]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.origin + path);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be unavailable (permissions, non-HTTPS); the visible URL is the fallback.
    }
  }

  return (
    <span className="row" style={{ rowGap: 8, alignItems: 'center' }}>
      <span
        className="mono"
        style={{
          color: 'var(--ink-soft)',
          wordBreak: 'break-all',
          background: 'var(--surface-2)',
          border: '1px solid var(--line)',
          borderRadius: 'var(--r-chip)',
          padding: '6px 10px',
          fontSize: 12.5,
        }}
      >
        {url}
      </span>
      <button
        type="button"
        // Remount on state flip so the pop-in keyframe replays for a satisfying "copied" beat.
        key={copied ? 'copied' : 'idle'}
        className={`btn btn-sm${copied ? ' anim-pop' : ''}`}
        onClick={() => void copy()}
        style={
          copied
            ? { borderColor: 'var(--green)', color: 'var(--green)', background: 'var(--green-soft)' }
            : undefined
        }
      >
        {copied ? <IconCheck /> : <IconCopy />}
        {copied ? 'Copied' : 'Copy link'}
      </button>
    </span>
  );
}
