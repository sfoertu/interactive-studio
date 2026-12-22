import { Bold, Italic } from 'lucide-react';
import { useRef, useState } from 'react';
import { editRuns, formatRuns, hasFormat, toCodePoint, wordAt, type ChoiceDesign, type RunFormat } from '../../lib/choiceDesign';
import { beginGesture, endGesture } from '../../store/history';
import { choiceTitleRuns, useProject, type Choice, type Clip } from '../../store/project';
import { ColorFillMenu } from './ColorFillMenu';
import { useFocusGesture } from './shared';

/** Title editor: plain text field + formatting of the selected word(s) (stored as runs). */
export function TitleEditor({ clip, choice, design, onDesign }: { clip: Clip; choice: Choice; design: ChoiceDesign; onDesign: (patch: Partial<ChoiceDesign>) => void }) {
  const setChoiceTitle = useProject((s) => s.setChoiceTitle);
  const runs = choiceTitleRuns(choice);
  const text = choice.label;
  const ref = useRef<HTMLInputElement>(null);
  const sel = useRef<[number, number]>([0, 0]);
  const [, force] = useState(0);
  const gesture = useFocusGesture();

  const remember = () => {
    const el = ref.current;
    if (!el) return;
    sel.current = [el.selectionStart ?? 0, el.selectionEnd ?? 0];
    force((n) => n + 1);
  };
  /** The selected characters (code points), or the word at the caret. */
  const range = (): [number, number] => {
    const [a, b] = sel.current;
    const from = toCodePoint(text, Math.min(a, b));
    const to = toCodePoint(text, Math.max(a, b));
    return from === to ? wordAt(text, from) : [from, to];
  };
  const apply = (format: RunFormat) => {
    const [from, to] = range();
    if (from === to) return;
    beginGesture();
    setChoiceTitle(clip.id, choice.id, formatRuns(runs, from, to, format));
    endGesture();
    const [a, b] = sel.current;
    requestAnimationFrame(() => {
      if (document.activeElement === ref.current) ref.current?.setSelectionRange(a, b);
    });
  };
  const [from, to] = range();
  const bold = hasFormat(runs, from, to, 'b');
  const italic = hasFormat(runs, from, to, 'i');
  const keep = (e: React.MouseEvent) => e.preventDefault(); // keep the text selection while clicking the toolbar

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] text-fg-muted">Title</span>
      <input
        ref={ref}
        value={text}
        aria-label="Choice title"
        data-testid="choice-title-input"
        placeholder="What the viewer sees"
        maxLength={80}
        {...gesture}
        onChange={(e) => {
          setChoiceTitle(clip.id, choice.id, editRuns(runs, e.target.value));
          remember();
        }}
        onSelect={remember}
        onKeyUp={remember}
        onMouseUp={remember}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'b' || e.key === 'B' || e.key === 'i' || e.key === 'I')) {
            e.preventDefault();
            remember();
            if (e.key.toLowerCase() === 'b') apply({ b: !bold });
            else apply({ i: !italic });
          }
        }}
        className="h-9 rounded-lg border border-line-strong bg-panel px-2.5 text-[13px] text-fg outline-none placeholder:text-fg-subtle focus:border-accent"
      />
      <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Format selected words">
        <button
          type="button"
          aria-label="Bold"
          aria-pressed={bold}
          title="Bold (Ctrl+B) — selected word(s)"
          onMouseDown={keep}
          onClick={() => apply({ b: !bold })}
          className={`flex size-7 items-center justify-center rounded-md border ${bold ? 'border-accent bg-accent/20 text-fg' : 'border-line-strong text-fg-muted hover:text-fg'}`}
        >
          <Bold className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="Italic"
          aria-pressed={italic}
          title="Italic (Ctrl+I) — selected word(s)"
          onMouseDown={keep}
          onClick={() => apply({ i: !italic })}
          className={`flex size-7 items-center justify-center rounded-md border ${italic ? 'border-accent bg-accent/20 text-fg' : 'border-line-strong text-fg-muted hover:text-fg'}`}
        >
          <Italic className="size-3.5" />
        </button>
        <span className="ml-auto" />
        <ColorFillMenu
          design={design}
          onDesign={onDesign}
          canColorWord={from !== to}
          onWordColor={(c) => apply({ color: c })}
          onClearWord={() => {
            const [a, b] = range();
            if (a === b) return;
            beginGesture();
            let next = formatRuns(runs, a, b, { b: false });
            next = formatRuns(next, a, b, { i: false });
            next = formatRuns(next, a, b, { color: null });
            setChoiceTitle(clip.id, choice.id, next);
            endGesture();
          }}
          keep={keep}
        />
      </div>
      <p className="text-[10px] text-fg-subtle">Select a word in the title, then pick Bold, Italic or a color in Color / Fill.</p>
    </div>
  );
}
