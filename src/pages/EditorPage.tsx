import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronLeft,
  Crop,
  Download,
  Droplet,
  Eraser,
  Grid,
  ImagePlus,
  Minus,
  Moon,
  Paintbrush,
  Plus,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { CropOverlay } from '../components/CropOverlay';
import { LeaveWarningModal } from '../components/LeaveWarningModal';
import { useImage } from '../context/ImageContext';
import { CropAspect, EditorTool, HistorySnapshot, PixelRect } from '../types/editor';
import { floodErase } from '../utils/floodErase';
import { applySmoothStamp } from '../utils/smoothBrush';
import './EditorPage.css';

const MAX_HISTORY = 25;
const MIN_ZOOM = 100;
const BRUSH_PRESETS = [12, 32, 72, 140];
const DROP_TOLERANCE_PRESETS = [8, 20, 35, 55];

interface ZoomAnchor {
  clientX: number;
  clientY: number;
  ratioX: number;
  ratioY: number;
}

function cloneImageData(source: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
}

function getAspectRatioValue(aspect: CropAspect, width: number, height: number): number | null {
  switch (aspect) {
    case 'original':
      return width / height;
    case '1:1':
      return 1;
    case '4:3':
      return 4 / 3;
    case '16:9':
      return 16 / 9;
    case 'free':
    default:
      return null;
  }
}

function buildInitialCrop(
  width: number,
  height: number,
  aspectRatio: number | null
): PixelRect {
  if (!aspectRatio) {
    return { x: 0, y: 0, width, height };
  }

  let cropW = width;
  let cropH = cropW / aspectRatio;
  if (cropH > height) {
    cropH = height;
    cropW = cropH * aspectRatio;
  }

  return {
    x: Math.round((width - cropW) / 2),
    y: Math.round((height - cropH) / 2),
    width: Math.max(16, Math.round(cropW)),
    height: Math.max(16, Math.round(cropH)),
  };
}

export function EditorPage() {
  const navigate = useNavigate();
  const { image, clearImage } = useImage();

  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceDataRef = useRef<ImageData | null>(null);
  const workDataRef = useRef<ImageData | null>(null);
  const maskRef = useRef<Uint8Array | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  const [tool, setTool] = useState<EditorTool>('erase');
  const [brushSize, setBrushSize] = useState<number>(36);
  const [brushSoftness, setBrushSoftness] = useState<number>(15);
  const [smoothStrength, setSmoothStrength] = useState<number>(75);
  const [dropTolerance, setDropTolerance] = useState<number>(22);
  const [dropSoftness, setDropSoftness] = useState<number>(25);
  const [sampledColor, setSampledColor] = useState<string | null>(null);
  const [backdrop, setBackdrop] = useState<'checker' | 'black'>('checker');
  const [zoom, setZoom] = useState<number>(MIN_ZOOM);

  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [stageBounds, setStageBounds] = useState<{ width: number; height: number }>({
    width: 800,
    height: 600,
  });

  const [cropAspect, setCropAspect] = useState<CropAspect>('original');
  const [cropRect, setCropRect] = useState<PixelRect>({ x: 0, y: 0, width: 0, height: 0 });

  const historyRef = useRef<HistorySnapshot[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const [historyLength, setHistoryLength] = useState<number>(0);

  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [showCenterBrushPreview, setShowCenterBrushPreview] = useState<boolean>(false);

  const isDrawingRef = useRef<boolean>(false);
  const strokeModifiedRef = useRef<boolean>(false);
  const isPanningRef = useRef<boolean>(false);
  const isSliderDraggingRef = useRef<boolean>(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const centerPreviewTimerRef = useRef<number | null>(null);
  const zoomAnchorRef = useRef<ZoomAnchor | null>(null);
  const maxZoomRef = useRef<number>(400);

  // Navigation blocker for unsaved changes (Back button & browser history)
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      Boolean(image) && isDirty && currentLocation.pathname !== nextLocation.pathname
  );

  // Warn on page reload / tab close when edits exist
  useEffect(() => {
    if (!image || !isDirty) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [image, isDirty]);

  useEffect(() => {
    return () => {
      if (centerPreviewTimerRef.current !== null) {
        window.clearTimeout(centerPreviewTimerRef.current);
      }
      document.body.style.cursor = '';
    };
  }, []);

  // Measure available stage size so 100% zoom fits cleanly while preserving original aspect ratio
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const updateBounds = () => {
      const rect = stage.getBoundingClientRect();
      setStageBounds({
        width: Math.max(200, rect.width - 56),
        height: Math.max(200, rect.height - 56),
      });
    };

    updateBounds();
    const observer = new ResizeObserver(updateBounds);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [image]);

  // Load original image onto immutable source ImageData + alpha mask buffer
  useEffect(() => {
    if (!image) return;

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth || image.width;
      const h = img.naturalHeight || image.height;

      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = w;
      tempCanvas.height = h;
      const tCtx = tempCanvas.getContext('2d', { willReadFrequently: true });
      if (!tCtx) return;
      tCtx.drawImage(img, 0, 0, w, h);

      const initialSource = tCtx.getImageData(0, 0, w, h);
      const initialMask = new Uint8Array(w * h);
      initialMask.fill(255);
      const initialWork = cloneImageData(initialSource);

      sourceDataRef.current = initialSource;
      maskRef.current = initialMask;
      workDataRef.current = initialWork;

      const workCanvas = workCanvasRef.current;
      if (!workCanvas) return;
      workCanvas.width = w;
      workCanvas.height = h;
      const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
      if (!wCtx) return;
      wCtx.putImageData(initialWork, 0, 0);

      historyRef.current = [
        {
          width: w,
          height: h,
          mask: new Uint8Array(initialMask),
          workData: cloneImageData(initialWork),
          sourceData: initialSource,
        },
      ];
      setHistoryIndex(0);
      setHistoryLength(1);
      setIsDirty(false);
      setZoom(MIN_ZOOM);
      setCanvasSize({ width: w, height: h });
      setCropRect({ x: 0, y: 0, width: w, height: h });

      const suggestedBrush = Math.max(12, Math.min(120, Math.round(Math.min(w, h) * 0.05)));
      setBrushSize(suggestedBrush);
    };
    img.src = image.url;

    return () => {
      cancelled = true;
    };
  }, [image]);

  const maxZoom = useMemo(() => {
    if (canvasSize.width <= 0 || canvasSize.height <= 0) return 400;
    const baseScale = Math.min(
      stageBounds.width / canvasSize.width,
      stageBounds.height / canvasSize.height
    );
    if (baseScale <= 0) return 400;
    // Allow zooming in until a single image pixel covers the full stage viewport
    const singlePixelScale = Math.max(stageBounds.width, stageBounds.height);
    return Math.max(400, Math.round((singlePixelScale / baseScale) * 100));
  }, [canvasSize.height, canvasSize.width, stageBounds.height, stageBounds.width]);

  maxZoomRef.current = maxZoom;

  const effectiveZoom = Math.min(maxZoom, Math.max(MIN_ZOOM, zoom));

  const displaySize = useMemo(() => {
    if (canvasSize.width <= 0 || canvasSize.height <= 0) {
      return { width: 0, height: 0, scale: 1 };
    }
    const baseScale = Math.min(
      stageBounds.width / canvasSize.width,
      stageBounds.height / canvasSize.height
    );
    const effectiveScale = baseScale * (effectiveZoom / 100);
    return {
      width: canvasSize.width * effectiveScale,
      height: canvasSize.height * effectiveScale,
      scale: effectiveScale,
    };
  }, [canvasSize, stageBounds, effectiveZoom]);

  // Apply cursor-anchored zoom helper
  const zoomAtClientPoint = useCallback(
    (nextZoomRaw: number, clientX: number, clientY: number) => {
      const nextZoom = Math.min(maxZoomRef.current, Math.max(MIN_ZOOM, Math.round(nextZoomRaw)));
      const frame = frameRef.current;
      if (!frame) {
        setZoom(nextZoom);
        return;
      }

      const frameRect = frame.getBoundingClientRect();
      if (frameRect.width > 0 && frameRect.height > 0) {
        zoomAnchorRef.current = {
          clientX,
          clientY,
          ratioX: (clientX - frameRect.left) / frameRect.width,
          ratioY: (clientY - frameRect.top) / frameRect.height,
        };
      }
      setZoom(nextZoom);
    },
    []
  );

  // Adjust scroll immediately after frame resizes so the anchored point stays under the cursor
  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    const stage = stageRef.current;
    const frame = frameRef.current;
    if (!anchor || !stage || !frame) return;

    zoomAnchorRef.current = null;
    const newFrameRect = frame.getBoundingClientRect();
    const targetViewportX = newFrameRect.left + anchor.ratioX * newFrameRect.width;
    const targetViewportY = newFrameRect.top + anchor.ratioY * newFrameRect.height;

    stage.scrollLeft += targetViewportX - anchor.clientX;
    stage.scrollTop += targetViewportY - anchor.clientY;
  }, [displaySize.width, displaySize.height]);

  // Mouse wheel / trackpad zoom anchored at cursor position
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY === 0) return;

      const factor = Math.exp(-event.deltaY * 0.0018);
      setZoom((prevZoom) => {
        const currentMax = maxZoomRef.current;
        const clampedPrev = Math.min(currentMax, Math.max(MIN_ZOOM, prevZoom));
        const computed = Math.round(clampedPrev * factor);
        const stepped =
          computed === clampedPrev
            ? clampedPrev + (event.deltaY < 0 ? 5 : -5)
            : computed;
        const nextZoom = Math.min(currentMax, Math.max(MIN_ZOOM, stepped));
        if (nextZoom === clampedPrev) return clampedPrev;

        const frame = frameRef.current;
        if (frame) {
          const frameRect = frame.getBoundingClientRect();
          if (frameRect.width > 0 && frameRect.height > 0) {
            zoomAnchorRef.current = {
              clientX: event.clientX,
              clientY: event.clientY,
              ratioX: (event.clientX - frameRect.left) / frameRect.width,
              ratioY: (event.clientY - frameRect.top) / frameRect.height,
            };
          }
        }
        return nextZoom;
      });
    };

    stage.addEventListener('wheel', handleWheel, { passive: false });
    return () => stage.removeEventListener('wheel', handleWheel);
  }, [image]);

  const triggerCenterBrushPreview = useCallback((autoHide: boolean) => {
    if (centerPreviewTimerRef.current !== null) {
      window.clearTimeout(centerPreviewTimerRef.current);
      centerPreviewTimerRef.current = null;
    }
    setShowCenterBrushPreview(true);
    if (autoHide) {
      centerPreviewTimerRef.current = window.setTimeout(() => {
        setShowCenterBrushPreview(false);
        centerPreviewTimerRef.current = null;
      }, 900);
    }
  }, []);

  const hideCenterBrushPreviewSoon = useCallback(() => {
    if (centerPreviewTimerRef.current !== null) {
      window.clearTimeout(centerPreviewTimerRef.current);
    }
    centerPreviewTimerRef.current = window.setTimeout(() => {
      setShowCenterBrushPreview(false);
      centerPreviewTimerRef.current = null;
    }, 600);
  }, []);

  const pushSnapshot = useCallback(
    (w: number, h: number) => {
      const mask = maskRef.current;
      const workData = workDataRef.current;
      const sourceData = sourceDataRef.current;
      if (!mask || !workData || !sourceData) return;

      const snapshot: HistorySnapshot = {
        width: w,
        height: h,
        mask: new Uint8Array(mask),
        workData: cloneImageData(workData),
        sourceData,
      };

      const nextHistory = historyRef.current.slice(0, historyIndex + 1);
      nextHistory.push(snapshot);
      if (nextHistory.length > MAX_HISTORY) {
        nextHistory.shift();
      }
      historyRef.current = nextHistory;
      setHistoryIndex(nextHistory.length - 1);
      setHistoryLength(nextHistory.length);
      setIsDirty(true);
    },
    [historyIndex]
  );

  const restoreSnapshot = useCallback((index: number) => {
    const snap = historyRef.current[index];
    const workCanvas = workCanvasRef.current;
    if (!snap || !workCanvas) return;

    const nextMask = new Uint8Array(snap.mask);
    const nextWork = cloneImageData(snap.workData);

    sourceDataRef.current = snap.sourceData;
    maskRef.current = nextMask;
    workDataRef.current = nextWork;

    workCanvas.width = snap.width;
    workCanvas.height = snap.height;
    const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (!wCtx) return;
    wCtx.putImageData(nextWork, 0, 0);

    setCanvasSize({ width: snap.width, height: snap.height });
    setCropRect({ x: 0, y: 0, width: snap.width, height: snap.height });
    setHistoryIndex(index);
    setIsDirty(index > 0);
  }, []);

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      restoreSnapshot(historyIndex - 1);
    }
  }, [historyIndex, restoreSnapshot]);

  const handleRedo = useCallback(() => {
    if (historyIndex < historyLength - 1) {
      restoreSnapshot(historyIndex + 1);
    }
  }, [historyIndex, historyLength, restoreSnapshot]);

  const handleResetAll = useCallback(() => {
    if (historyRef.current.length === 0 || historyIndex === 0) return;
    const first = historyRef.current[0];
    const workCanvas = workCanvasRef.current;
    if (!first || !workCanvas) return;

    const nextMask = new Uint8Array(first.mask);
    const nextWork = cloneImageData(first.workData);

    sourceDataRef.current = first.sourceData;
    maskRef.current = nextMask;
    workDataRef.current = nextWork;

    workCanvas.width = first.width;
    workCanvas.height = first.height;
    const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (!wCtx) return;
    wCtx.putImageData(nextWork, 0, 0);

    setCanvasSize({ width: first.width, height: first.height });
    setCropRect({ x: 0, y: 0, width: first.width, height: first.height });
    pushSnapshot(first.width, first.height);
    setIsDirty(false);
  }, [historyIndex, pushSnapshot]);

  // Keyboard shortcuts for Undo / Redo
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleRedo, handleUndo]);

  /**
   * Applies Erase or Restore directly on the integer alpha mask using immutable
   * original source pixels so RGB values never shift, blur, or darken.
   */
  const paintStampAt = useCallback(
    (x: number, y: number) => {
      const workCanvas = workCanvasRef.current;
      const sourceData = sourceDataRef.current;
      const workData = workDataRef.current;
      const mask = maskRef.current;
      if (!workCanvas || !sourceData || !workData || !mask) return;

      const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
      if (!wCtx) return;

      const w = workCanvas.width;
      const h = workCanvas.height;

      if (tool === 'smooth') {
        const radius = Math.max(1, brushSize / 2);
        const dirty = applySmoothStamp(workData, {
          x,
          y,
          radius,
          strength: smoothStrength,
        });

        if (dirty) {
          const src = sourceData.data;
          const dst = workData.data;
          for (let py = dirty.minY; py < dirty.minY + dirty.height; py++) {
            const rowOffset = py * w;
            for (let px = dirty.minX; px < dirty.minX + dirty.width; px++) {
              const pos = rowOffset + px;
              const idx = pos * 4;
              const origA = src[idx + 3];
              mask[pos] =
                origA > 0
                  ? Math.min(255, Math.max(0, Math.round((dst[idx + 3] / origA) * 255)))
                  : 0;
            }
          }
          strokeModifiedRef.current = true;
          wCtx.putImageData(workData, 0, 0, dirty.minX, dirty.minY, dirty.width, dirty.height);
        }
        return;
      }

      const radius = Math.max(0.5, brushSize / 2);
      const innerRadius = radius * Math.max(0, 1 - brushSoftness / 100);
      const featherSpan = radius - innerRadius;

      const minX = Math.max(0, Math.floor(x - radius));
      const maxX = Math.min(w - 1, Math.ceil(x + radius));
      const minY = Math.max(0, Math.floor(y - radius));
      const maxY = Math.min(h - 1, Math.ceil(y + radius));

      if (minX > maxX || minY > maxY) return;

      const src = sourceData.data;
      const dst = workData.data;
      const radiusSq = radius * radius;
      let stampChanged = false;

      for (let py = minY; py <= maxY; py++) {
        const dy = py + 0.5 - y;
        const dySq = dy * dy;
        const rowOffset = py * w;

        for (let px = minX; px <= maxX; px++) {
          const dx = px + 0.5 - x;
          const distSq = dx * dx + dySq;
          if (distSq > radiusSq) continue;

          let strength = 1;
          if (featherSpan > 0.001) {
            const dist = Math.sqrt(distSq);
            if (dist > innerRadius) {
              const t = (dist - innerRadius) / featherSpan;
              // Smoothstep falloff for clean, non-banded feathering
              strength = 1 - t * t * (3 - 2 * t);
            }
          }

          const pos = rowOffset + px;
          const idx = pos * 4;
          const currentMask = mask[pos];
          let nextMask = currentMask;

          if (tool === 'erase') {
            const targetMask = Math.round(255 * (1 - strength));
            if (targetMask < currentMask) {
              nextMask = targetMask;
            }
            if (nextMask !== currentMask) {
              mask[pos] = nextMask;
              dst[idx + 3] = Math.round((src[idx + 3] * nextMask) / 255);
              stampChanged = true;
            }
          } else if (tool === 'restore') {
            const targetMask = Math.round(255 * strength);
            if (targetMask > currentMask) {
              nextMask = targetMask;
            }
            const rgbDiffers =
              strength >= 0.99 &&
              (dst[idx] !== src[idx] || dst[idx + 1] !== src[idx + 1] || dst[idx + 2] !== src[idx + 2]);
            if (nextMask !== currentMask || rgbDiffers) {
              mask[pos] = nextMask;
              dst[idx] = src[idx];
              dst[idx + 1] = src[idx + 1];
              dst[idx + 2] = src[idx + 2];
              dst[idx + 3] = Math.round((src[idx + 3] * nextMask) / 255);
              stampChanged = true;
            }
          }
        }
      }

      if (stampChanged) {
        strokeModifiedRef.current = true;
        wCtx.putImageData(workData, 0, 0, minX, minY, maxX - minX + 1, maxY - minY + 1);
      }
    },
    [brushSize, brushSoftness, smoothStrength, tool]
  );

  const getCanvasCoordinates = useCallback((clientX: number, clientY: number) => {
    const canvas = workCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }, []);

  const finishStroke = useCallback(() => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    if (strokeModifiedRef.current) {
      strokeModifiedRef.current = false;
      pushSnapshot(canvasSize.width, canvasSize.height);
    }
  }, [canvasSize.height, canvasSize.width, pushSnapshot]);

  const isBrushTool = tool === 'erase' || tool === 'restore' || tool === 'smooth';

  const samplePixelColor = useCallback((clientX: number, clientY: number) => {
    const canvas = workCanvasRef.current;
    const workData = workDataRef.current;
    if (!canvas || !workData) return;
    const rect = canvas.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX >= rect.right ||
      clientY < rect.top ||
      clientY >= rect.bottom
    ) {
      setSampledColor(null);
      return;
    }

    const px = Math.floor(((clientX - rect.left) / rect.width) * canvas.width);
    const py = Math.floor(((clientY - rect.top) / rect.height) * canvas.height);
    if (px < 0 || px >= canvas.width || py < 0 || py >= canvas.height) {
      setSampledColor(null);
      return;
    }

    const idx = (py * canvas.width + px) * 4;
    const data = workData.data;
    if (data[idx + 3] === 0) {
      setSampledColor('Transparent');
      return;
    }
    const hex = `#${[data[idx], data[idx + 1], data[idx + 2]]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')}`;
    setSampledColor(hex.toUpperCase());
  }, []);

  const handleDropEraseAt = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = workCanvasRef.current;
      const workData = workDataRef.current;
      const sourceData = sourceDataRef.current;
      const mask = maskRef.current;
      if (!canvas || !workData || !sourceData || !mask) return;

      const rect = canvas.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX >= rect.right ||
        clientY < rect.top ||
        clientY >= rect.bottom
      ) {
        return;
      }

      const pt = getCanvasCoordinates(clientX, clientY);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const changed = floodErase(workData, pt.x, pt.y, {
        tolerance: dropTolerance,
        edgeSoftness: dropSoftness,
      });

      if (changed) {
        const src = sourceData.data;
        const dst = workData.data;
        const total = mask.length;

        for (let i = 0; i < total; i++) {
          const idx = i * 4;
          const origA = src[idx + 3];
          const newA = dst[idx + 3];
          if (origA > 0) {
            mask[i] = Math.min(255, Math.max(0, Math.round((newA / origA) * 255)));
          } else {
            mask[i] = 0;
          }
        }

        ctx.putImageData(workData, 0, 0);
        pushSnapshot(canvas.width, canvas.height);
        setSampledColor('Transparent');
      }
    },
    [dropSoftness, dropTolerance, getCanvasCoordinates, pushSnapshot]
  );

  // Stage-level pointer tracking, middle-mouse panning, & stroke painting
  const handleStagePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    const stage = stageRef.current;

    // Middle mouse button: pan around the stage with grab cursor across all tools
    if (e.button === 1 && stage) {
      e.preventDefault();
      isPanningRef.current = true;
      setIsPanning(true);
      setShowCenterBrushPreview(false);
      document.body.style.cursor = 'grabbing';

      const startX = e.clientX;
      const startY = e.clientY;
      const startScrollLeft = stage.scrollLeft;
      const startScrollTop = stage.scrollTop;

      const handlePanMove = (moveEvent: PointerEvent) => {
        stage.scrollLeft = startScrollLeft - (moveEvent.clientX - startX);
        stage.scrollTop = startScrollTop - (moveEvent.clientY - startY);
      };

      const handlePanEnd = (upEvent: PointerEvent) => {
        window.removeEventListener('pointermove', handlePanMove);
        window.removeEventListener('pointerup', handlePanEnd);
        window.removeEventListener('pointercancel', handlePanEnd);
        isPanningRef.current = false;
        setIsPanning(false);
        document.body.style.cursor = '';

        const stageRect = stage.getBoundingClientRect();
        const insideStage =
          upEvent.clientX >= stageRect.left &&
          upEvent.clientX <= stageRect.left + stage.clientWidth &&
          upEvent.clientY >= stageRect.top &&
          upEvent.clientY <= stageRect.top + stage.clientHeight;
        if (insideStage && isBrushTool) {
          setCursorPos({ x: upEvent.clientX, y: upEvent.clientY });
        } else {
          setCursorPos(null);
        }
      };

      window.addEventListener('pointermove', handlePanMove);
      window.addEventListener('pointerup', handlePanEnd);
      window.addEventListener('pointercancel', handlePanEnd);
      return;
    }

    if (tool === 'crop' || e.button !== 0) return;

    if (stage) {
      const stageRect = stage.getBoundingClientRect();
      const clickedOnScrollbar =
        e.clientX - stageRect.left > stage.clientWidth ||
        e.clientY - stageRect.top > stage.clientHeight;
      if (clickedOnScrollbar) return;
    }

    if (tool === 'drop') {
      e.preventDefault();
      handleDropEraseAt(e.clientX, e.clientY);
      return;
    }

    e.preventDefault();
    setShowCenterBrushPreview(false);
    setCursorPos({ x: e.clientX, y: e.clientY });

    const pt = getCanvasCoordinates(e.clientX, e.clientY);
    isDrawingRef.current = true;
    strokeModifiedRef.current = false;
    lastPointRef.current = pt;
    paintStampAt(pt.x, pt.y);

    const handleWindowPointerMove = (moveEvent: PointerEvent) => {
      setCursorPos({ x: moveEvent.clientX, y: moveEvent.clientY });
      if (!isDrawingRef.current) return;

      const nextPt = getCanvasCoordinates(moveEvent.clientX, moveEvent.clientY);
      const prev = lastPointRef.current ?? nextPt;

      const dx = nextPt.x - prev.x;
      const dy = nextPt.y - prev.y;
      const dist = Math.hypot(dx, dy);
      const step = Math.max(0.5, brushSize * 0.16);

      if (dist > step) {
        const steps = Math.ceil(dist / step);
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          paintStampAt(prev.x + dx * t, prev.y + dy * t);
        }
      } else {
        paintStampAt(nextPt.x, nextPt.y);
      }

      lastPointRef.current = nextPt;
    };

    const handleWindowPointerUp = () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
      finishStroke();
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (isPanningRef.current) return;
    if (tool === 'drop') {
      samplePixelColor(e.clientX, e.clientY);
      return;
    }
    if (!isBrushTool) return;
    const stage = stageRef.current;
    if (stage && !isDrawingRef.current) {
      const stageRect = stage.getBoundingClientRect();
      const overScrollbar =
        e.clientX - stageRect.left > stage.clientWidth ||
        e.clientY - stageRect.top > stage.clientHeight;
      if (overScrollbar) {
        setCursorPos(null);
        return;
      }
    }
    setShowCenterBrushPreview(false);
    setCursorPos({ x: e.clientX, y: e.clientY });
  };

  const handleStagePointerLeave = () => {
    if (tool === 'drop') {
      setSampledColor(null);
      return;
    }
    if (!isDrawingRef.current) {
      setCursorPos(null);
    }
  };

  const handleSelectTool = (nextTool: EditorTool) => {
    setTool(nextTool);
    if (nextTool !== 'erase' && nextTool !== 'restore' && nextTool !== 'smooth') {
      setCursorPos(null);
      setShowCenterBrushPreview(false);
    }
    if (nextTool !== 'drop') {
      setSampledColor(null);
    }
    if (nextTool === 'crop') {
      const ratio = getAspectRatioValue(cropAspect, canvasSize.width, canvasSize.height);
      setCropRect(buildInitialCrop(canvasSize.width, canvasSize.height, ratio));
    }
  };

  const handleAspectChange = (nextAspect: CropAspect) => {
    setCropAspect(nextAspect);
    const ratio = getAspectRatioValue(nextAspect, canvasSize.width, canvasSize.height);
    setCropRect(buildInitialCrop(canvasSize.width, canvasSize.height, ratio));
  };

  const handleApplyCrop = () => {
    const workCanvas = workCanvasRef.current;
    const sourceData = sourceDataRef.current;
    const oldWorkData = workDataRef.current;
    const oldMask = maskRef.current;
    if (!workCanvas || !sourceData || !oldWorkData || !oldMask) return;

    const { x, y, width, height } = cropRect;
    if (width < 4 || height < 4) return;

    const oldW = sourceData.width;
    const oldSrc = sourceData.data;
    const oldWork = oldWorkData.data;

    const nextSource = new ImageData(width, height);
    const nextSrcPixels = nextSource.data;
    const nextWork = new ImageData(width, height);
    const nextWorkPixels = nextWork.data;
    const nextMask = new Uint8Array(width * height);

    for (let row = 0; row < height; row++) {
      const srcRowStart = (y + row) * oldW + x;
      const dstRowStart = row * width;

      for (let col = 0; col < width; col++) {
        const srcPos = srcRowStart + col;
        const dstPos = dstRowStart + col;
        nextMask[dstPos] = oldMask[srcPos];

        const sIdx = srcPos * 4;
        const dIdx = dstPos * 4;
        nextSrcPixels[dIdx] = oldSrc[sIdx];
        nextSrcPixels[dIdx + 1] = oldSrc[sIdx + 1];
        nextSrcPixels[dIdx + 2] = oldSrc[sIdx + 2];
        nextSrcPixels[dIdx + 3] = oldSrc[sIdx + 3];

        nextWorkPixels[dIdx] = oldWork[sIdx];
        nextWorkPixels[dIdx + 1] = oldWork[sIdx + 1];
        nextWorkPixels[dIdx + 2] = oldWork[sIdx + 2];
        nextWorkPixels[dIdx + 3] = oldWork[sIdx + 3];
      }
    }

    sourceDataRef.current = nextSource;
    maskRef.current = nextMask;
    workDataRef.current = nextWork;

    workCanvas.width = width;
    workCanvas.height = height;
    const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (!wCtx) return;
    wCtx.putImageData(nextWork, 0, 0);

    setCanvasSize({ width, height });
    setCropRect({ x: 0, y: 0, width, height });
    setZoom(MIN_ZOOM);
    pushSnapshot(width, height);
    setTool('erase');
  };

  const handleExport = () => {
    const workCanvas = workCanvasRef.current;
    if (!workCanvas || !image) return;

    workCanvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const baseName = image.name.replace(/\.[^/.]+$/, '');
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${baseName}-cutout.png`;
      anchor.click();
      URL.revokeObjectURL(url);
      setIsDirty(false);
    }, 'image/png');
  };

  const handleBackClick = () => {
    if (isDirty) {
      navigate('/');
      return;
    }
    clearImage();
    navigate('/');
  };

  const handleStepZoom = (direction: 1 | -1) => {
    const nextZoom =
      direction === 1
        ? Math.min(maxZoom, Math.max(effectiveZoom + 25, Math.round(effectiveZoom * 1.25)))
        : Math.max(MIN_ZOOM, Math.min(effectiveZoom - 25, Math.round(effectiveZoom / 1.25)));

    const stage = stageRef.current;
    if (!stage) {
      setZoom(nextZoom);
      return;
    }
    const rect = stage.getBoundingClientRect();
    zoomAtClientPoint(nextZoom, rect.left + rect.width / 2, rect.top + rect.height / 2);
  };

  if (!image) {
    return (
      <div className="editor-page">
        <header className="editor-topbar">
          <div className="editor-topbar-left">
            <button
              type="button"
              className="ios-btn editor-back-btn"
              onClick={() => navigate('/')}
            >
              <ChevronLeft size={16} strokeWidth={2} />
              <span>Landing</span>
            </button>
          </div>
          <div />
          <div />
        </header>

        <main className="editor-empty">
          <div className="editor-empty-card animate-enter">
            <div className="editor-empty-icon">
              <ImagePlus size={22} strokeWidth={1.75} />
            </div>
            <h1 className="editor-empty-title">No image loaded</h1>
            <p className="editor-empty-desc">
              Insert an image on the landing page to open the manual background removal canvas.
            </p>
            <button
              type="button"
              className="ios-btn ios-btn-primary"
              onClick={() => navigate('/')}
            >
              Go to Landing Page
            </button>
          </div>
        </main>
      </div>
    );
  }

  const renderedCursorSize = Math.max(4, brushSize * displaySize.scale);
  const maxBrushSlider = Math.max(
    80,
    Math.round(Math.min(canvasSize.width, canvasSize.height) * 0.5)
  );
  const brushPresets =
    maxBrushSlider < 140 ? [4, 12, 28, 56] : BRUSH_PRESETS;

  return (
    <div className="editor-page">
      <header className="editor-topbar">
        <div className="editor-topbar-left">
          <button type="button" className="ios-btn editor-back-btn" onClick={handleBackClick}>
            <ChevronLeft size={16} strokeWidth={2} />
            <span>Back</span>
          </button>
          <span className="editor-divider" aria-hidden="true" />
          <BrandMark size={20} />
          <span className="editor-filename" title={image.name}>
            {image.name}
          </span>
          {isDirty && (
            <span className="editor-dirty-dot" title="Unsaved changes" aria-label="Unsaved changes" />
          )}
        </div>

        <div className="editor-meta-pill tabular-nums" aria-label="Output dimensions">
          <span>
            {canvasSize.width} × {canvasSize.height} px
          </span>
          <span className="editor-meta-sep">•</span>
          <span>Lossless PNG</span>
        </div>

        <div className="editor-topbar-right">
          <div
            className="topbar-segment-pill"
            role="group"
            aria-label="Transparent area backdrop"
          >
            <button
              type="button"
              className={`topbar-seg-btn${backdrop === 'checker' ? ' is-active' : ''}`}
              onClick={() => setBackdrop('checker')}
              title="Checkerboard transparency grid"
            >
              <Grid size={12} />
              <span>Grid</span>
            </button>
            <button
              type="button"
              className={`topbar-seg-btn${backdrop === 'black' ? ' is-active' : ''}`}
              onClick={() => setBackdrop('black')}
              title="Black background to check for white residue"
            >
              <Moon size={12} />
              <span>Black</span>
            </button>
          </div>

          <div className="topbar-zoom-pill" role="group" aria-label="Zoom controls">
            <button
              type="button"
              className="zoom-icon-btn"
              onClick={() => handleStepZoom(-1)}
              disabled={effectiveZoom <= MIN_ZOOM}
              aria-label="Zoom out"
              title="Zoom out (min 100%)"
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="zoom-readout-btn tabular-nums"
              onClick={() => setZoom(MIN_ZOOM)}
              disabled={effectiveZoom === MIN_ZOOM}
              title={effectiveZoom > MIN_ZOOM ? 'Reset zoom to 100%' : 'Default 100% view'}
            >
              {effectiveZoom}%
            </button>
            <button
              type="button"
              className="zoom-icon-btn"
              onClick={() => handleStepZoom(1)}
              disabled={effectiveZoom >= maxZoom}
              aria-label="Zoom in"
              title="Zoom in (up to single-pixel view)"
            >
              <Plus size={14} />
            </button>
          </div>

          <button
            type="button"
            className="ios-btn ios-btn-primary editor-action-btn"
            onClick={handleExport}
          >
            <Download size={14} strokeWidth={2} />
            <span>Export PNG</span>
          </button>
        </div>
      </header>

      <div className="editor-workspace">
        {/* Left Sidebar Edit Options */}
        <aside className="editor-sidebar" aria-label="Edit controls">
          <div className="sidebar-sections">
            <div className="sidebar-section">
              <span className="sidebar-label">Tool</span>
              <div className="tool-segment" role="tablist" aria-label="Editing tool">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tool === 'erase'}
                  className={`tool-tab-btn${tool === 'erase' ? ' is-active' : ''}`}
                  onClick={() => handleSelectTool('erase')}
                >
                  <Eraser size={15} strokeWidth={1.85} />
                  <span>Erase</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tool === 'restore'}
                  className={`tool-tab-btn${tool === 'restore' ? ' is-active' : ''}`}
                  onClick={() => handleSelectTool('restore')}
                >
                  <Paintbrush size={15} strokeWidth={1.85} />
                  <span>Restore</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tool === 'smooth'}
                  className={`tool-tab-btn${tool === 'smooth' ? ' is-active' : ''}`}
                  onClick={() => handleSelectTool('smooth')}
                >
                  <Sparkles size={15} strokeWidth={1.85} />
                  <span>Smooth</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tool === 'drop'}
                  className={`tool-tab-btn is-wide${tool === 'drop' ? ' is-active' : ''}`}
                  onClick={() => handleSelectTool('drop')}
                >
                  <Droplet size={15} strokeWidth={1.85} />
                  <span>Drop</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tool === 'crop'}
                  className={`tool-tab-btn is-wide${tool === 'crop' ? ' is-active' : ''}`}
                  onClick={() => handleSelectTool('crop')}
                >
                  <Crop size={15} strokeWidth={1.85} />
                  <span>Crop</span>
                </button>
              </div>
            </div>

            {isBrushTool ? (
              <div className="sidebar-section">
                <span className="sidebar-label">
                  {tool === 'erase'
                    ? 'Erase Brush'
                    : tool === 'restore'
                      ? 'Restore Brush'
                      : 'Smooth Edge Brush'}
                </span>
                <div className="control-card">
                  <div className="slider-group">
                    <div className="slider-header">
                      <label htmlFor="brush-size-slider">Brush Size</label>
                      <span className="slider-value tabular-nums">{brushSize} px</span>
                    </div>
                    <input
                      id="brush-size-slider"
                      type="range"
                      min={1}
                      max={maxBrushSlider}
                      value={brushSize}
                      onPointerDown={() => {
                        isSliderDraggingRef.current = true;
                        triggerCenterBrushPreview(false);
                      }}
                      onPointerUp={() => {
                        isSliderDraggingRef.current = false;
                        hideCenterBrushPreviewSoon();
                      }}
                      onPointerCancel={() => {
                        isSliderDraggingRef.current = false;
                        hideCenterBrushPreviewSoon();
                      }}
                      onChange={(e) => {
                        setBrushSize(Number(e.target.value));
                        triggerCenterBrushPreview(!isSliderDraggingRef.current);
                      }}
                      onBlur={() => {
                        isSliderDraggingRef.current = false;
                        setShowCenterBrushPreview(false);
                      }}
                      className="ios-slider"
                    />
                    <div className="preset-row">
                      {brushPresets.filter((p) => p <= maxBrushSlider).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`preset-pill tabular-nums${brushSize === preset ? ' is-active' : ''}`}
                          onClick={() => {
                            setBrushSize(preset);
                            triggerCenterBrushPreview(true);
                          }}
                        >
                          {preset}px
                        </button>
                      ))}
                    </div>
                  </div>

                  {tool === 'smooth' ? (
                    <div className="slider-group">
                      <div className="slider-header">
                        <label htmlFor="smooth-strength-slider">Smooth Strength</label>
                        <span className="slider-value tabular-nums">{smoothStrength}%</span>
                      </div>
                      <input
                        id="smooth-strength-slider"
                        type="range"
                        min={10}
                        max={100}
                        value={smoothStrength}
                        onChange={(e) => setSmoothStrength(Number(e.target.value))}
                        className="ios-slider"
                      />
                    </div>
                  ) : (
                    <div className="slider-group">
                      <div className="slider-header">
                        <label htmlFor="brush-softness-slider">Edge Softness</label>
                        <span className="slider-value tabular-nums">{brushSoftness}%</span>
                      </div>
                      <input
                        id="brush-softness-slider"
                        type="range"
                        min={0}
                        max={100}
                        value={brushSoftness}
                        onChange={(e) => setBrushSoftness(Number(e.target.value))}
                        className="ios-slider"
                      />
                    </div>
                  )}
                </div>
                <p className="tool-helper-note">
                  {tool === 'smooth'
                    ? 'Smooths edge pixels and clears whitish/remnant fringes without touching transparent areas.'
                    : 'Scroll mouse wheel to zoom at cursor. Hold middle mouse to pan.'}
                </p>
              </div>
            ) : tool === 'drop' ? (
              <div className="sidebar-section">
                <span className="sidebar-label">Color Drop</span>
                <div className="control-card">
                  <div className="slider-group">
                    <div className="slider-header">
                      <label htmlFor="drop-tolerance-slider">Tolerance</label>
                      <span className="slider-value tabular-nums">{dropTolerance}%</span>
                    </div>
                    <input
                      id="drop-tolerance-slider"
                      type="range"
                      min={0}
                      max={100}
                      value={dropTolerance}
                      onChange={(e) => setDropTolerance(Number(e.target.value))}
                      className="ios-slider"
                    />
                    <div className="preset-row">
                      {DROP_TOLERANCE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`preset-pill tabular-nums${dropTolerance === preset ? ' is-active' : ''}`}
                          onClick={() => setDropTolerance(preset)}
                        >
                          {preset}%
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="slider-group">
                    <div className="slider-header">
                      <label htmlFor="drop-softness-slider">Edge Feather</label>
                      <span className="slider-value tabular-nums">{dropSoftness}%</span>
                    </div>
                    <input
                      id="drop-softness-slider"
                      type="range"
                      min={0}
                      max={100}
                      value={dropSoftness}
                      onChange={(e) => setDropSoftness(Number(e.target.value))}
                      className="ios-slider"
                    />
                  </div>

                  <div className="drop-swatch-row">
                    <span>Target</span>
                    <span className="drop-swatch-chip">
                      {sampledColor && sampledColor !== 'Transparent' && (
                        <span
                          className="drop-swatch-dot"
                          style={{ backgroundColor: sampledColor }}
                        />
                      )}
                      <span>{sampledColor ?? 'Hover image'}</span>
                    </span>
                  </div>
                </div>
                <p className="tool-helper-note">
                  Click any area on the image to remove connected pixels of that matching color.
                </p>
              </div>
            ) : (
              <div className="sidebar-section">
                <span className="sidebar-label">Crop Options</span>
                <div className="control-card">
                  <div className="slider-group">
                    <div className="slider-header">
                      <span>Aspect Ratio</span>
                    </div>
                    <div className="aspect-grid">
                      {(
                        [
                          { id: 'original', label: 'Original' },
                          { id: 'free', label: 'Free' },
                          { id: '1:1', label: '1:1' },
                          { id: '4:3', label: '4:3' },
                          { id: '16:9', label: '16:9' },
                        ] as { id: CropAspect; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`aspect-pill${cropAspect === opt.id ? ' is-active' : ''}`}
                          onClick={() => handleAspectChange(opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="crop-dims-row tabular-nums">
                    <span>Selection</span>
                    <strong>
                      {cropRect.width} × {cropRect.height} px
                    </strong>
                  </div>

                  <div className="crop-actions-col">
                    <button
                      type="button"
                      className="ios-btn ios-btn-primary sidebar-btn"
                      onClick={handleApplyCrop}
                    >
                      <Check size={14} strokeWidth={2.2} />
                      <span>Apply Crop</span>
                    </button>
                    <button
                      type="button"
                      className="ios-btn ios-btn-secondary sidebar-btn"
                      onClick={() => {
                        setCropRect({
                          x: 0,
                          y: 0,
                          width: canvasSize.width,
                          height: canvasSize.height,
                        });
                        setTool('erase');
                      }}
                    >
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="sidebar-footer">
            <div className="history-row">
              <button
                type="button"
                className="ios-btn ios-btn-secondary sidebar-btn"
                onClick={handleUndo}
                disabled={historyIndex <= 0}
                title="Undo (Ctrl+Z)"
              >
                <Undo2 size={14} />
                <span>Undo</span>
              </button>
              <button
                type="button"
                className="ios-btn ios-btn-secondary sidebar-btn"
                onClick={handleRedo}
                disabled={historyIndex >= historyLength - 1}
                title="Redo (Ctrl+Shift+Z)"
              >
                <Redo2 size={14} />
                <span>Redo</span>
              </button>
            </div>
            <button
              type="button"
              className="ios-btn ios-btn-ghost sidebar-btn"
              onClick={handleResetAll}
              disabled={historyIndex <= 0}
            >
              <RotateCcw size={13} />
              <span>Reset to Original</span>
            </button>
          </div>
        </aside>

        {/* Main Canvas Stage */}
        <div className="editor-stage-wrap">
          <main
            ref={stageRef}
            className={`editor-stage${isPanning ? ' is-panning' : isBrushTool ? ' is-brush-stage' : ''}`}
            onMouseDown={(e) => {
              if (e.button === 1) e.preventDefault();
            }}
            onAuxClick={(e) => {
              if (e.button === 1) e.preventDefault();
            }}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerLeave={handleStagePointerLeave}
          >
            <div
              ref={frameRef}
              className={`editor-canvas-frame ${backdrop === 'black' ? 'bg-black' : 'checkerboard-light'}`}
              style={{
                width: displaySize.width > 0 ? `${displaySize.width}px` : 'auto',
                height: displaySize.height > 0 ? `${displaySize.height}px` : 'auto',
              }}
            >
              <canvas
                ref={workCanvasRef}
                className={`editor-canvas${tool === 'drop' ? ' is-drop-canvas' : ''}${displaySize.scale >= 1.5 ? ' is-pixelated' : ''}`}
              />

              {showCenterBrushPreview && isBrushTool && (
                <div
                  className="brush-center-preview"
                  style={{
                    width: `${renderedCursorSize}px`,
                    height: `${renderedCursorSize}px`,
                  }}
                />
              )}

              {tool === 'crop' && canvasSize.width > 0 && (
                <CropOverlay
                  imageWidth={canvasSize.width}
                  imageHeight={canvasSize.height}
                  crop={cropRect}
                  aspectRatio={getAspectRatioValue(
                    cropAspect,
                    canvasSize.width,
                    canvasSize.height
                  )}
                  onChange={setCropRect}
                />
              )}
            </div>
          </main>
        </div>
      </div>

      {cursorPos && isBrushTool && !isPanning && (
        <div
          className="brush-cursor"
          style={{
            left: `${cursorPos.x}px`,
            top: `${cursorPos.y}px`,
            width: `${renderedCursorSize}px`,
            height: `${renderedCursorSize}px`,
          }}
        />
      )}

      <LeaveWarningModal
        isOpen={blocker.state === 'blocked'}
        onStay={() => blocker.reset?.()}
        onDiscard={() => {
          clearImage();
          blocker.proceed?.();
        }}
      />
    </div>
  );
}
