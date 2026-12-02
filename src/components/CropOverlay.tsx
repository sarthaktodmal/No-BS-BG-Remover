import React, { useRef } from 'react';
import { PixelRect } from '../types/editor';

type DragMode =
  | 'move'
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w';

interface CropOverlayProps {
  imageWidth: number;
  imageHeight: number;
  crop: PixelRect;
  aspectRatio: number | null; // null = free
  onChange: (next: PixelRect) => void;
}

const MIN_CROP_SIZE = 16;

export function CropOverlay({
  imageWidth,
  imageHeight,
  crop,
  aspectRatio,
  onChange,
}: CropOverlayProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const startDrag = (mode: DragMode, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const overlay = overlayRef.current;
    if (!overlay) return;

    const bounds = overlay.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    const scaleX = imageWidth / bounds.width;
    const scaleY = imageHeight / bounds.height;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const initial = { ...crop };

    const clampRect = (rect: PixelRect): PixelRect => {
      const w = Math.max(MIN_CROP_SIZE, Math.min(imageWidth, rect.width));
      const h = Math.max(MIN_CROP_SIZE, Math.min(imageHeight, rect.height));
      const x = Math.max(0, Math.min(imageWidth - w, rect.x));
      const y = Math.max(0, Math.min(imageHeight - h, rect.y));
      return {
        x: Math.round(x),
        y: Math.round(y),
        width: Math.round(w),
        height: Math.round(h),
      };
    };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startClientX) * scaleX;
      const dy = (moveEvent.clientY - startClientY) * scaleY;

      if (mode === 'move') {
        onChange(
          clampRect({
            x: initial.x + dx,
            y: initial.y + dy,
            width: initial.width,
            height: initial.height,
          })
        );
        return;
      }

      let left = initial.x;
      let top = initial.y;
      let right = initial.x + initial.width;
      let bottom = initial.y + initial.height;

      if (mode.includes('w')) {
        left = Math.max(0, Math.min(right - MIN_CROP_SIZE, initial.x + dx));
      }
      if (mode.includes('e')) {
        right = Math.min(imageWidth, Math.max(left + MIN_CROP_SIZE, initial.x + initial.width + dx));
      }
      if (mode.includes('n')) {
        top = Math.max(0, Math.min(bottom - MIN_CROP_SIZE, initial.y + dy));
      }
      if (mode.includes('s')) {
        bottom = Math.min(
          imageHeight,
          Math.max(top + MIN_CROP_SIZE, initial.y + initial.height + dy)
        );
      }

      let width = right - left;
      let height = bottom - top;

      if (aspectRatio && aspectRatio > 0) {
        if (mode === 'n' || mode === 's') {
          width = height * aspectRatio;
          if (left + width > imageWidth) {
            width = imageWidth - left;
            height = width / aspectRatio;
            if (mode === 'n') top = bottom - height;
          }
        } else {
          height = width / aspectRatio;
          if (mode.includes('n')) {
            top = bottom - height;
            if (top < 0) {
              top = 0;
              height = bottom;
              width = height * aspectRatio;
              if (mode.includes('w')) left = right - width;
            }
          } else if (top + height > imageHeight) {
            height = imageHeight - top;
            width = height * aspectRatio;
            if (mode.includes('w')) left = right - width;
          }
        }
      }

      onChange(clampRect({ x: left, y: top, width, height }));
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const leftPct = (crop.x / imageWidth) * 100;
  const topPct = (crop.y / imageHeight) * 100;
  const widthPct = (crop.width / imageWidth) * 100;
  const heightPct = (crop.height / imageHeight) * 100;

  return (
    <div ref={overlayRef} className="crop-overlay">
      <div
        className="crop-selection"
        style={{
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: `${widthPct}%`,
          height: `${heightPct}%`,
        }}
        onPointerDown={(e) => startDrag('move', e)}
      >
        <div className="crop-grid-v" />
        <div className="crop-grid-h" />

        <span className="crop-handle crop-handle-nw" onPointerDown={(e) => startDrag('nw', e)} />
        <span className="crop-handle crop-handle-n" onPointerDown={(e) => startDrag('n', e)} />
        <span className="crop-handle crop-handle-ne" onPointerDown={(e) => startDrag('ne', e)} />
        <span className="crop-handle crop-handle-e" onPointerDown={(e) => startDrag('e', e)} />
        <span className="crop-handle crop-handle-se" onPointerDown={(e) => startDrag('se', e)} />
        <span className="crop-handle crop-handle-s" onPointerDown={(e) => startDrag('s', e)} />
        <span className="crop-handle crop-handle-sw" onPointerDown={(e) => startDrag('sw', e)} />
        <span className="crop-handle crop-handle-w" onPointerDown={(e) => startDrag('w', e)} />
      </div>
    </div>
  );
}
