import { Link2, ListVideo, MonitorPlay, Upload } from 'lucide-react';
import { useRef } from 'react';
import { ratioOf, useFitBox } from '../../lib/hooks';
import { ACCEPT_ATTR, importFiles, importWithPicker, relinkClip, relinkWithPicker } from '../../lib/importer';
import { allowAccess, linkingActive, useLinks } from '../../store/links';
import { itemAt, useTimelineLayout } from '../../lib/sequence';
import { useMedia } from '../../store/media';
import { player, usePlayer } from '../../store/player';
import { OverlayLayer } from './OverlayLayer';
import { SequenceVideo } from './SequenceVideo';
import { AudioClipsPlayer } from './AudioClipsPlayer';
import { clipTag, useProject } from '../../store/project';
import { useStory } from '../../store/branch';
import { levelTone } from '../../lib/levelColor';

/** A file button; while Link original files is on, `onPick` opens the File System Access picker instead. */
function FilePickerButton({ label, icon: Icon, onFiles, onPick, multiple = true }: {
  label: string;
  icon: typeof Upload;
  onFiles: (files: FileList) => void;
  onPick?: () => void;
  multiple?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => (onPick && linkingActive() ? onPick() : ref.current?.click())}
        className="mt-2 flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium text-fg hover:bg-white/5"
      >
        <Icon className="size-3.5" />
        {label}
      </button>
      <input
        ref={ref}
        type="file"
        accept={ACCEPT_ATTR}
        multiple={multiple}
        hidden
        onChange={(e) => {
          if (e.target.files?.length) onFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </>
  );
}

/**
 * Editor monitor: the frame under the playhead, framed to the project aspect ratio. Centred, or — with `align="start"`,
 * when the linked clips list sits beside it — flush to the top-left of its area.
 */
export function Monitor({ align = 'center' }: { align?: 'center' | 'start' }) {
  const hasClips = useProject((s) => s.clips.length > 0);
  const aspect = useProject((s) => s.aspectRatio);
  const layout = useTimelineLayout();
  const currentTime = usePlayer((s) => s.currentTime);
  const clip = itemAt(layout, currentTime)?.clip ?? null;
  const url = useMedia((s) => (clip ? s.urls[clip.id] : undefined));
  const linkStatus = useLinks((s) => (clip ? s.status[clip.id] : undefined));
  const areaRef = useRef<HTMLDivElement>(null);
  const box = useFitBox(areaRef, ratioOf(aspect));
  const fxHover = useMedia((s) => s.fxHover);
  const fxHoverAsset = useMedia((s) => s.fxHoverAsset);
  const fxBypassId = useMedia((s) => s.fxBypassId);
  const activeId = useProject((s) => s.activeClipId);
  const clips = useProject((s) => s.clips);
  const { activeLevel } = useStory();
  const flowMode = useMedia((s) => s.storyFlowOpen || s.storyTreeOpen);

  let overlay: React.ReactNode = null;
  if (!hasClips) {
    overlay = (
      <>
        <MonitorPlay className="size-12 text-fg-muted" strokeWidth={1.25} />
        <p className="text-[17px] font-medium text-fg">Add a clip to get started</p>
        <p className="text-[12px] text-fg-muted">Import .mp4 or .webm files, or drop them anywhere.</p>
        <FilePickerButton label="Import Clips" icon={Upload} onFiles={(f) => void importFiles(f)} onPick={() => void importWithPicker()} />
      </>
    );
  } else if (!clip) {
    overlay = (
      <>
        <ListVideo className="size-10 text-fg-subtle" strokeWidth={1.25} />
        <p className="text-[15px] font-medium text-fg">The timeline is empty</p>
        <p className="text-[12px] text-fg-muted">Drag clips from Media onto V1 to build your edit.</p>
      </>
    );
  } else if (!url) {
    overlay = (
      <>
        <Link2 className="size-9 text-amber-300" strokeWidth={1.5} />
        <p className="text-[15px] font-medium text-fg">Media offline</p>
        <p className="max-w-xs text-center text-[12px] text-fg-muted">
          {linkStatus === 'permission'
            ? `The browser needs your permission to reopen “${clip.fileName}” (read-only).`
            : linkStatus === 'missing'
              ? `“${clip.fileName}” was moved, renamed or deleted. Locate it once — your edit stays as it is.`
              : `“${clip.fileName}” isn't available in this session. Locate the original file to keep editing.`}
        </p>
        {linkStatus === 'permission' ? (
          <button
            type="button"
            onClick={() => void allowAccess([clip.id])}
            className="mt-2 flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium text-fg hover:bg-white/5"
          >
            <Link2 className="size-3.5" />
            Allow access
          </button>
        ) : (
          <FilePickerButton
            label="Locate file"
            icon={Link2}
            multiple={false}
            onFiles={(f) => void relinkClip(clip.id, f[0])}
            onPick={() => void relinkWithPicker(clip.id)}
          />
        )}
      </>
    );
  }

  return (
    <div ref={areaRef} className={`flex size-full ${align === 'start' ? 'items-start justify-start' : 'items-center justify-center'}`}>
      <div
        className="relative overflow-hidden rounded-lg bg-black ring-1 ring-line"
        style={{ width: box.width, height: box.height }}
      >
        <SequenceVideo transport={player} previewFx={fxHover} previewAsset={fxHoverAsset} bypassFx={fxBypassId} />
        <AudioClipsPlayer transport={player} />
        <OverlayLayer time={currentTime} width={box.width} height={box.height} />
        <button type="button" aria-label="Play or pause" className="absolute inset-0 z-[3] cursor-default" onClick={() => player.toggle()} tabIndex={-1} />
        {/* Editor-only label (never in Preview or the export): the selected clip's level and fixed ID, shown while the
            frame under the playhead is that clip. Smaller on the compact side preview beside Story Flow. */}
        {clip && clip.id === activeId && box.width >= 180 && (
          <div
            data-testid="monitor-level-badge"
            data-level={flowMode ? (activeLevel ?? undefined) : undefined}
            className={`pointer-events-none absolute z-[3] flex max-w-[calc(100%-16px)] items-center rounded-lg border border-white/10 bg-black/60 backdrop-blur ${box.width < 360 ? 'left-2 top-2 gap-1.5 py-0.5 pl-0.5 pr-2 text-[10px]' : 'left-2.5 top-2.5 gap-2 py-1 pl-1 pr-2.5 text-[11px]'}`}
          >
            {flowMode && (
              <span
                className={`shrink-0 rounded-md border px-1.5 py-0.5 font-semibold tabular-nums ${levelTone(activeLevel).solid}`}
              >
                {activeLevel === 0 ? 'Start Point (L0)' : activeLevel !== null ? `Level ${activeLevel} · Active` : 'Not linked'}
              </span>
            )}
            <span className={`min-w-0 truncate tabular-nums text-fg ${flowMode ? '' : 'py-0.5 pl-1.5'}`}>
              {flowMode ? 'Clip ' : ''}{clipTag(clip, clips)} · {clip.name}
            </span>
          </div>
        )}
        {overlay && (
          <div className="absolute inset-0 z-[4] flex flex-col items-center justify-center gap-2 bg-[#0c0c0e] p-6">
            {overlay}
          </div>
        )}
      </div>
    </div>
  );
}
