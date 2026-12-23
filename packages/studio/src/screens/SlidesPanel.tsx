// Title and outro slides (specs/studio-interface: Slides panel).
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { defaultSlide, MAX_TEXT_SIZE, MIN_TEXT_SIZE, outputSize, SLIDE_FONTS, type AspectRatio, type Project, type Slide, type SlideFont, type SlideKind } from '@kynepix/core';
import { Slider } from '../components/Slider';
import { Step } from '../components/Step';
import { drawSlide, FONTS, loadFonts, SLIDE_KINDS, SLIDE_PARTS, type SlidePart, type TextBox } from '../lib/slides';

interface Props {
  project: Project;
  locked: boolean;
  onChange: (kind: SlideKind, slide: Slide) => void;
}

const NAMES: Record<SlideKind, string> = { opening: 'Title slide', closing: 'Outro slide' };
const PARTS: Record<SlidePart, string> = { title: 'Title', subtitle: 'Subtitle' };

export function SlidesPanel({ project, locked, onChange }: Props) {
  const on = SLIDE_KINDS.filter((kind) => project.slides?.[kind]?.on);
  return (
    <Step id="slides" name="Title and outro" number="03" title="Title and outro" summary={on.length ? on.map((kind) => NAMES[kind]).join(', ') : 'None'}>
      {SLIDE_KINDS.map((kind) => {
        const slide = project.slides?.[kind];
        return (
          <div key={kind} className="slide" role="group" aria-label={NAMES[kind]}>
            <label className="switch">
              <input
                type="checkbox"
                checked={slide?.on ?? false}
                disabled={locked}
                onChange={(e) => onChange(kind, { ...(slide ?? defaultSlide(kind, project.name)), on: e.target.checked })}
              />
              <span>
                <strong>{NAMES[kind]}</strong>
                <span className="hint">{kind === 'opening' ? 'Shown before the first photo' : 'Shown after the last photo'}</span>
              </span>
            </label>
            {slide?.on && <SlideEditor slide={slide} aspect={project.aspect} locked={locked} onChange={(s) => onChange(kind, s)} />}
          </div>
        );
      })}
    </Step>
  );
}

function SlideEditor({ slide, aspect, locked, onChange }: { slide: Slide; aspect: AspectRatio; locked: boolean; onChange: (slide: Slide) => void }) {
  const set = (part: SlidePart, change: Partial<Slide['title']>) => onChange({ ...slide, [part]: { ...slide[part], ...change } });
  return (
    <>
      <SlidePicture slide={slide} aspect={aspect} locked={locked} onMove={(part, x, y) => set(part, { x, y })} />
      <p className="hint">Drag the texts to place them.</p>
      <div className="slide-look">
        <label className="field">
          <span>Font</span>
          <select value={slide.font} disabled={locked} onChange={(e) => onChange({ ...slide, font: e.target.value as SlideFont })}>
            {SLIDE_FONTS.map((f) => (
              <option key={f} value={f}>
                {FONTS[f].label}
              </option>
            ))}
          </select>
        </label>
        <label className="colour">
          <input type="color" value={slide.background} disabled={locked} onChange={(e) => onChange({ ...slide, background: e.target.value })} />
          Background
        </label>
        <label className="colour">
          <input type="color" value={slide.color} disabled={locked} onChange={(e) => onChange({ ...slide, color: e.target.value })} />
          Text
        </label>
      </div>
      {SLIDE_PARTS.map((part) => {
        const t = slide[part];
        return (
          <div key={part} className="slide-text">
            <textarea aria-label={PARTS[part]} placeholder={PARTS[part]} rows={part === 'title' ? 2 : 1} maxLength={300} value={t.text} disabled={locked} onChange={(e) => set(part, { text: e.target.value })} />
            <Slider label={`${PARTS[part]} size`} min={MIN_TEXT_SIZE} max={MAX_TEXT_SIZE} step={0.005} value={t.size} disabled={locked} onChange={(size) => set(part, { size })} />
            <div className="slide-place">
              <Slider label="Across" name={`${PARTS[part]}: left to right`} min={0} max={1} step={0.01} value={t.x} disabled={locked} onChange={(x) => set(part, { x })} />
              <Slider label="Down" name={`${PARTS[part]}: top to bottom`} min={0} max={1} step={0.01} value={t.y} disabled={locked} onChange={(y) => set(part, { y })} />
            </div>
          </div>
        );
      })}
    </>
  );
}

/** The slide as it will look, with texts that can be dragged. */
function SlidePicture({ slide, aspect, locked, onMove }: { slide: Slide; aspect: AspectRatio; locked: boolean; onMove: (part: SlidePart, x: number, y: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const boxes = useRef<Record<SlidePart, TextBox>>(undefined);
  const drag = useRef<{ part: SlidePart; dx: number; dy: number }>(undefined);
  const [fonts, setFonts] = useState(0);
  const { width, height } = outputSize('720p', aspect);

  useEffect(() => {
    let left = false;
    void loadFonts(slide).then(() => !left && setFonts((n) => n + 1));
    return () => {
      left = true;
    };
  }, [slide.font, slide.title.text, slide.subtitle.text]);
  useEffect(() => {
    if (ref.current) boxes.current = drawSlide(ref.current, slide, width, height);
  }, [slide, width, height, fonts]);

  const at = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height };
  };
  const far = (b: TextBox, p: { x: number; y: number }) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.width), Math.max(b.y - p.y, 0, p.y - b.y - b.height));
  /** The text under the pointer, or just beside it. */
  const partAt = (p: { x: number; y: number }): SlidePart | undefined => {
    const found = SLIDE_PARTS.filter((part) => boxes.current![part].width > 0).sort((a, b) => far(boxes.current![a], p) - far(boxes.current![b], p))[0];
    return found && far(boxes.current![found], p) < 30 ? found : undefined;
  };

  return (
    <canvas
      ref={ref}
      className="slide-picture"
      style={{ aspectRatio: `${width} / ${height}`, maxWidth: height > width ? '55%' : undefined }}
      role="img"
      aria-label={`${slide.title.text} ${slide.subtitle.text}`.trim() || 'Empty slide'}
      onPointerDown={(e) => {
        const p = at(e);
        const part = locked ? undefined : partAt(p);
        if (!part) return;
        const b = boxes.current![part];
        drag.current = { part, dx: b.x + b.width / 2 - p.x, dy: b.y + b.height / 2 - p.y };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const p = at(e);
        const d = drag.current;
        if (!d) {
          e.currentTarget.style.cursor = !locked && partAt(p) ? 'grab' : '';
          return;
        }
        const share = (v: number, size: number) => Math.round(Math.min(1, Math.max(0, v / size)) * 1000) / 1000;
        onMove(d.part, share(p.x + d.dx, width), share(p.y + d.dy, height));
      }}
      onPointerUp={() => (drag.current = undefined)}
      onPointerCancel={() => (drag.current = undefined)}
    />
  );
}
