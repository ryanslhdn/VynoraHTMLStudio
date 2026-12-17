import { useMemo, useRef } from 'react';

export default function CodeEditor({ value, onChange }) {
  const taRef = useRef(null);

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

  return (
    <div className="card">
      <div className="card-title">
        <span>HTML / CSS SCRIPT</span>
        <div className="btn-row">
          <button className="btn" onClick={handlePaste}>📋 Paste</button>
          <button className="btn" onClick={() => onChange('')}>🗑 Clear</button>
        </div>
      </div>

      <div className="code-editor-wrap">
        <div className="code-editor-lines" aria-hidden="true">{lines}</div>
        <textarea
          ref={taRef}
          className="code-editor"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="<!-- Tempel kode HTML lengkap di sini... -->"
        />
      </div>
    </div>
  );
}