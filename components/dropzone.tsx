'use client';

import { useRef, useState } from 'react';

// ============================================================================
// Shared drop zone — the single source of the drag-n-drop UX for BOTH flows:
// filling a form (assistant panel) and creating one from a document (builder).
// Because both import it, the two experiences look and behave identically.
//
// It owns nothing but its own drag-highlight state: every selected or dropped
// file (it is always multiple) is handed straight to `onFiles`, and the caller
// decides what to do with them. Renders the existing `.dropzone` element,
// adds `.drag` while a drag is over it, and is fully keyboard-operable.
// ============================================================================

// The app's document allowlist — mirrors the /api/extract and
// /api/generate-form/from-document endpoints (pdf / image / text). Used as the
// default <input accept> so callers rarely need to pass one.
const DEFAULT_ACCEPT =
  '.pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.md,.csv,application/pdf,image/*,text/plain,text/markdown,text/csv';

const DEFAULT_LABEL = 'Drop a document or click — PDF, image, or text.';

export interface DropzoneProps {
  onFiles: (files: File[]) => void; // every selected/dropped file, as an array
  disabled?: boolean;
  label?: string;
  accept?: string;
}

export function Dropzone({ onFiles, disabled = false, label, accept = DEFAULT_ACCEPT }: DropzoneProps) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const open = () => {
    if (!disabled) inputRef.current?.click();
  };

  // Hand the caller ALL of the files (drop or picker), as an array.
  const emit = (list: FileList | null) => {
    if (disabled || !list || list.length === 0) return;
    onFiles(Array.from(list));
  };

  const text = label ?? DEFAULT_LABEL;

  return (
    <>
      <div
        className={`dropzone${dragging ? ' drag' : ''}`}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={text}
        aria-disabled={disabled || undefined}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          emit(e.dataTransfer.files);
        }}
        style={disabled ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
      >
        <span className="row" style={{ justifyContent: 'center', gap: 9, flexWrap: 'nowrap' }}>
          <span
            aria-hidden
            style={{ display: 'inline-flex', flex: '0 0 auto', color: dragging ? 'var(--brand)' : 'inherit' }}
          >
            <IconUpload />
          </span>
          <span style={{ textAlign: 'left', lineHeight: 1.35 }}>
            {dragging ? <b>Release to import</b> : text}
          </span>
        </span>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple
        hidden
        onChange={(e) => {
          emit(e.target.files);
          e.target.value = ''; // allow re-selecting the same file(s)
        }}
      />
    </>
  );
}

function IconUpload() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M12 15V4m0 0L8 8m4-4l4 4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 15v3a2 2 0 002 2h10a2 2 0 002-2v-3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}
