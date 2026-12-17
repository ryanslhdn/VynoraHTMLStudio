import { useMemo, useRef, useState } from 'react';
import {
  Code2,
  ClipboardPaste,
  Trash2,
  Sparkles,
  Check,
} from 'lucide-react';

export default function CodeEditor({ value, onChange, onLoadSample }) {
  const [pasteSuccess, setPasteSuccess] = useState(false);
  const taRef = useRef(null);
  const linesRef = useRef(null);

  const lineCount = useMemo(() => {
    const n = (value.match(/\n/g) || []).length + 1;
    return Math.max(n, 20);
  }, [value]);

  const lines = useMemo(
    () => Array.from({ length: lineCount }, (_, i) => i + 1).join('\n'),
    [lineCount]
  );

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText();
      onChange(text);
      setPasteSuccess(true);
      setTimeout(() => setPasteSuccess(false), 1500);
    } catch {
      alert('Clipboard diblokir browser. Tempel manual dengan Ctrl/Cmd+V.');
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.target;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = value.slice(0, start) + '  ' + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2;
      });
    }
  }

  // FIX BUG #1: sync scroll line numbers dengan textarea
  function handleScroll(e) {
    if (linesRef.current) {
      linesRef.current.scrollTop = e.target.scrollTop;
    }
  }

  const lineCountDisplay = value ? value.split('\n').length : 0;

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">
          <Code2 size={15} className="card-title-icon" />
          HTML / CSS / JS
          <span
            style={{
              color: 'var(--text-faint)',
              fontWeight: 400,
              fontSize: 11,
              marginLeft: 4,
            }}
          >
            {lineCountDisplay}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {onLoadSample && (
            <button
              className="btn btn-sm"
              onClick={onLoadSample}
              title="Muat contoh kode"
            >
              <Sparkles size={13} />
              <span className="btn-label">Sample</span>
            </button>
          )}
          <button
            className="btn btn-sm"
            onClick={handlePaste}
            title="Tempel dari clipboard"
          >
            {pasteSuccess ? <Check size={13} /> : <ClipboardPaste size={13} />}
            <span className="btn-label">
              {pasteSuccess ? 'Tersimpan' : 'Paste'}
            </span>
          </button>
          <button
            className="btn btn-sm btn-icon"
            onClick={() => onChange('')}
            title="Bersihkan editor"
            disabled={!value}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <div className="editor-wrap">
        <div
          ref={linesRef}
          className="editor-lines"
          aria-hidden="true"
        >
          {lines}
        </div>
        <textarea
          ref={taRef}
          className="editor-textarea"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onScroll={handleScroll}
          placeholder="<!-- Tempel kode HTML lengkap di sini... -->"
        />
      </div>
    </div>
  );
}
