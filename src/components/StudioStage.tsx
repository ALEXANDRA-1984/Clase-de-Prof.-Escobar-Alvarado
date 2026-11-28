import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CameraOverlayConfig,
  CaptureMode,
  CropRegion,
  RecordingSettings,
  RecordingStatus,
} from '../types/studio';
import { traceMaskPath } from '../utils/maskPaths';
import { formatDuration } from '../utils/formatters';

interface StudioStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  displayStream: MediaStream | null;
  cameraStream: MediaStream | null;
  captureMode: CaptureMode;
  displayCaptureBlocked: boolean;
  cameraConfig: CameraOverlayConfig;
  onUpdateCamera: (patch: Partial<CameraOverlayConfig>) => void;
  cropRegion: CropRegion;
  onUpdateCrop: (patch: Partial<CropRegion>) => void;
  isEditingCrop: boolean;
  onToggleEditCrop: (editing: boolean) => void;
  settings: RecordingSettings;
  status: RecordingStatus;
  elapsedMs: number;
  countdownRemaining: number;
  onStartScreenShare: () => void;
  onStartRecording: () => void;
  onPauseResume: () => void;
  onStopRecording: () => void;
  onTakeSnapshot: () => void;
  onOutputSizeChange: (w: number, h: number) => void;
}

type DragTarget =
  | { kind: 'cam-move'; startX: number; startY: number; origX: number; origY: number }
  | {
      kind: 'cam-resize';
      handle: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
    }
  | { kind: 'crop-move'; startX: number; startY: number; origX: number; origY: number }
  | {
      kind: 'crop-resize';
      handle: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
    };

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;

function getHandlePositionClass(handle: string): string {
  switch (handle) {
    case 'nw':
      return '-top-1.5 -left-1.5 cursor-nwse-resize';
    case 'n':
      return '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize';
    case 'ne':
      return '-top-1.5 -right-1.5 cursor-nesw-resize';
    case 'e':
      return 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize';
    case 'se':
      return '-bottom-1.5 -right-1.5 cursor-nwse-resize';
    case 's':
      return '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize';
    case 'sw':
      return '-bottom-1.5 -left-1.5 cursor-nesw-resize';
    case 'w':
      return 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize';
    default:
      return '';
  }
}

export const StudioStage: React.FC<StudioStageProps> = ({
  canvasRef,
  displayStream,
  cameraStream,
  captureMode,
  displayCaptureBlocked,
  cameraConfig,
  onUpdateCamera,
  cropRegion,
  onUpdateCrop,
  isEditingCrop,
  onToggleEditCrop,
  settings,
  status,
  elapsedMs,
  countdownRemaining,
  onStartScreenShare,
  onStartRecording,
  onPauseResume,
  onStopRecording,
  onTakeSnapshot,
  onOutputSizeChange,
}) => {
  const outerContainerRef = useRef<HTMLDivElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const displayVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);

  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({ w: 1920, h: 1080 });
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 800, h: 450 });
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<DragTarget | null>(null);

  useEffect(() => {
    const el = outerContainerRef.current;
    if (!el) return;

    const updateBox = () => {
      const pad = 24;
      const availW = Math.max(200, el.clientWidth - pad);
      const availH = Math.max(180, el.clientHeight - pad);
      const scale = Math.min(availW / canvasSize.w, availH / canvasSize.h);
      setBoxSize({
        w: Math.floor(canvasSize.w * scale),
        h: Math.floor(canvasSize.h * scale),
      });
    };

    updateBox();
    const ro = new ResizeObserver(updateBox);
    ro.observe(el);
    return () => ro.disconnect();
  }, [canvasSize.w, canvasSize.h]);

  // Keep latest props in refs so the worker-driven canvas loop always reads fresh state without restarting
  const latestRef = useRef({
    cameraConfig,
    cropRegion,
    isEditingCrop,
    captureMode,
    settings,
    hasDisplay: Boolean(displayStream),
    hasCamera: Boolean(cameraStream),
  });
  latestRef.current = {
    cameraConfig,
    cropRegion,
    isEditingCrop,
    captureMode,
    settings,
    hasDisplay: Boolean(displayStream),
    hasCamera: Boolean(cameraStream),
  };

  // Attach MediaStreams to hidden video elements
  useEffect(() => {
    const vid = displayVideoRef.current;
    if (!vid) return;
    if (displayStream) {
      vid.srcObject = displayStream;
      void vid.play().catch(() => undefined);
    } else {
      vid.srcObject = null;
    }
  }, [displayStream]);

  useEffect(() => {
    const vid = cameraVideoRef.current;
    if (!vid) return;
    if (cameraStream) {
      vid.srcObject = cameraStream;
      void vid.play().catch(() => undefined);
    } else {
      vid.srcObject = null;
    }
  }, [cameraStream]);

  // Compute output canvas dimensions based on resolution preset + crop aspect
  useEffect(() => {
    const computeDimensions = () => {
      const vid = displayVideoRef.current;
      const srcW = vid && vid.videoWidth > 0 ? vid.videoWidth : 1920;
      const srcH = vid && vid.videoHeight > 0 ? vid.videoHeight : 1080;

      let effectiveW = srcW;
      let effectiveH = srcH;

      if (!isEditingCrop && cropRegion.enabled && captureMode !== 'camera-only' && displayStream) {
        effectiveW = Math.max(160, Math.round(srcW * cropRegion.width));
        effectiveH = Math.max(120, Math.round(srcH * cropRegion.height));
      }

      const aspect = effectiveW / effectiveH;
      let outW = 1920;
      let outH = 1080;

      if (settings.resolution === '1080p') {
        if (aspect >= 1) {
          outH = 1080;
          outW = Math.round(1080 * aspect);
        } else {
          outW = 1080;
          outH = Math.round(1080 / aspect);
        }
      } else if (settings.resolution === '720p') {
        if (aspect >= 1) {
          outH = 720;
          outW = Math.round(720 * aspect);
        } else {
          outW = 720;
          outH = Math.round(720 / aspect);
        }
      } else {
        outW = effectiveW;
        outH = effectiveH;
      }

      // Ensure even dimensions for clean H.264 / VP9 encoding
      outW = Math.max(320, Math.floor(outW / 2) * 2);
      outH = Math.max(240, Math.floor(outH / 2) * 2);

      setCanvasSize((prev) => {
        if (prev.w === outW && prev.h === outH) return prev;
        onOutputSizeChange(outW, outH);
        return { w: outW, h: outH };
      });
    };

    computeDimensions();
    const vid = displayVideoRef.current;
    vid?.addEventListener('loadedmetadata', computeDimensions);
    vid?.addEventListener('resize', computeDimensions);
    return () => {
      vid?.removeEventListener('loadedmetadata', computeDimensions);
      vid?.removeEventListener('resize', computeDimensions);
    };
  }, [
    displayStream,
    settings.resolution,
    cropRegion.enabled,
    cropRegion.width,
    cropRegion.height,
    isEditingCrop,
    captureMode,
    onOutputSizeChange,
  ]);

  // Background-safe Canvas Compositor Loop (Web Worker tick + rAF)
  useEffect(() => {
    const drawFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const {
        cameraConfig: cam,
        cropRegion: crop,
        isEditingCrop: editingCrop,
        captureMode: mode,
        settings: cfg,
        hasDisplay,
        hasCamera,
      } = latestRef.current;

      const W = canvas.width;
      const H = canvas.height;

      // 1. Background fill
      ctx.fillStyle = cfg.bgColor || '#0B0F17';
      ctx.fillRect(0, 0, W, H);

      const dispVid = displayVideoRef.current;
      const dispReady =
        hasDisplay &&
        mode !== 'camera-only' &&
        dispVid &&
        dispVid.readyState >= 2 &&
        dispVid.videoWidth > 0;

      if (dispReady && dispVid) {
        const vw = dispVid.videoWidth;
        const vh = dispVid.videoHeight;

        if (!editingCrop && crop.enabled) {
          const sx = Math.max(0, Math.min(vw - 2, crop.x * vw));
          const sy = Math.max(0, Math.min(vh - 2, crop.y * vh));
          const sw = Math.max(2, Math.min(vw - sx, crop.width * vw));
          const sh = Math.max(2, Math.min(vh - sy, crop.height * vh));

          // Fit cropped source proportionally into canvas
          const scale = Math.min(W / sw, H / sh);
          const dw = sw * scale;
          const dh = sh * scale;
          const dx = (W - dw) / 2;
          const dy = (H - dh) / 2;
          ctx.drawImage(dispVid, sx, sy, sw, sh, dx, dy, dw, dh);
        } else {
          const scale = Math.min(W / vw, H / vh);
          const dw = vw * scale;
          const dh = vh * scale;
          const dx = (W - dw) / 2;
          const dy = (H - dh) / 2;
          ctx.drawImage(dispVid, 0, 0, vw, vh, dx, dy, dw, dh);
        }
      } else if (mode === 'camera-only') {
        // Subtle studio radial glow for camera-only mode
        const grad = ctx.createRadialGradient(W * 0.5, H * 0.4, 20, W * 0.5, H * 0.5, W * 0.7);
        grad.addColorStop(0, 'rgba(255,255,255,0.06)');
        grad.addColorStop(1, 'rgba(0,0,0,0.35)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      } else {
        // Subtle studio grid pattern while waiting for screen selection
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
        ctx.lineWidth = 1;
        const step = 48;
        for (let gx = 0; gx <= W; gx += step) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, H);
          ctx.stroke();
        }
        for (let gy = 0; gy <= H; gy += step) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(W, gy);
          ctx.stroke();
        }
      }

      // 2. Camera Overlay with Mask + Opacity + Mirror + Border + Shadow
      const camVid = cameraVideoRef.current;
      const camReady =
        cam.enabled &&
        !editingCrop &&
        hasCamera &&
        camVid &&
        camVid.readyState >= 2 &&
        camVid.videoWidth > 0;

      if (camReady && camVid) {
        const cx = cam.x * W;
        const cy = cam.y * H;
        const cw = cam.width * W;
        const ch = cam.height * H;

        ctx.save();
        ctx.globalAlpha = cam.opacity;

        // Optional drop shadow under the masked camera shape
        if (cam.shadow) {
          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
          ctx.shadowBlur = Math.max(12, W * 0.018);
          ctx.shadowOffsetY = Math.max(4, H * 0.008);
          traceMaskPath(ctx, cx, cy, cw, ch, cam);
          ctx.fillStyle = '#000000';
          ctx.fill();
          ctx.restore();
        }

        // Clip to mask shape
        ctx.save();
        traceMaskPath(ctx, cx, cy, cw, ch, cam);
        ctx.clip();

        // Compute object-cover crop for webcam video inside target mask box
        const camVW = camVid.videoWidth;
        const camVH = camVid.videoHeight;
        const srcAspect = camVW / camVH;
        const dstAspect = cw / ch;

        let sx = 0;
        let sy = 0;
        let sw = camVW;
        let sh = camVH;
        if (srcAspect > dstAspect) {
          sw = camVH * dstAspect;
          sx = (camVW - sw) / 2;
        } else {
          sh = camVW / dstAspect;
          sy = (camVH - sh) / 2;
        }

        if (cam.mirror) {
          ctx.translate(cx + cw, cy);
          ctx.scale(-1, 1);
          ctx.drawImage(camVid, sx, sy, sw, sh, 0, 0, cw, ch);
        } else {
          ctx.drawImage(camVid, sx, sy, sw, sh, cx, cy, cw, ch);
        }
        ctx.restore();

        // Optional crisp mask border
        if (cam.borderWidth > 0) {
          const scaledBorder = (cam.borderWidth * W) / 1280;
          traceMaskPath(ctx, cx, cy, cw, ch, cam);
          ctx.lineWidth = scaledBorder;
          ctx.strokeStyle = cam.borderColor;
          ctx.stroke();
        }

        ctx.restore();
      }
    };

    const intervalMs = Math.round(1000 / settings.fps);
    const workerCode = `
      let timer = null;
      self.onmessage = (e) => {
        if (e.data.type === 'start') {
          if (timer) clearInterval(timer);
          timer = setInterval(() => self.postMessage('tick'), e.data.ms);
        } else if (e.data.type === 'stop') {
          if (timer) clearInterval(timer);
          timer = null;
        }
      };
    `;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    const worker = new Worker(workerUrl);

    worker.onmessage = () => {
      drawFrame();
    };
    worker.postMessage({ type: 'start', ms: intervalMs });

    return () => {
      worker.postMessage({ type: 'stop' });
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
    };
  }, [canvasRef, settings.fps]);

  // Pointer drag & resize handling for both Camera Overlay and Crop Region
  const handlePointerMove = useCallback(
    (e: PointerEvent) => {
      const drag = dragRef.current;
      const box = stageBoxRef.current;
      if (!drag || !box) return;

      const rect = box.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dx = (e.clientX - drag.startX) / rect.width;
      const dy = (e.clientY - drag.startY) / rect.height;

      if (drag.kind === 'cam-move') {
        const nextX = Math.max(0, Math.min(1 - cameraConfig.width, drag.origX + dx));
        const nextY = Math.max(0, Math.min(1 - cameraConfig.height, drag.origY + dy));
        onUpdateCamera({ x: nextX, y: nextY });
        return;
      }

      if (drag.kind === 'cam-resize') {
        const minSize = 0.07;
        let nx = drag.origX;
        let ny = drag.origY;
        let nw = drag.origW;
        let nh = drag.origH;

        const h = drag.handle;
        if (h.includes('e')) nw = Math.max(minSize, Math.min(1 - nx, drag.origW + dx));
        if (h.includes('s')) nh = Math.max(minSize, Math.min(1 - ny, drag.origH + dy));
        if (h.includes('w')) {
          const maxShift = drag.origW - minSize;
          const shift = Math.max(-drag.origX, Math.min(maxShift, dx));
          nx = drag.origX + shift;
          nw = drag.origW - shift;
        }
        if (h.includes('n')) {
          const maxShift = drag.origH - minSize;
          const shift = Math.max(-drag.origY, Math.min(maxShift, dy));
          ny = drag.origY + shift;
          nh = drag.origH - shift;
        }

        if (cameraConfig.lockAspect || e.shiftKey) {
          const stageAspect = canvasSize.w / canvasSize.h;
          const targetRatio = drag.origW / drag.origH;
          if (h === 'n' || h === 's') {
            nw = Math.min(1 - nx, nh * targetRatio);
          } else {
            nh = Math.min(1 - ny, nw / targetRatio);
          }
          // Keep circular/square symmetry visually consistent if circle
          if (cameraConfig.shape === 'circle' && !e.shiftKey) {
            const pixelW = nw * stageAspect;
            nh = Math.min(1 - ny, pixelW);
          }
        }

        onUpdateCamera({ x: nx, y: ny, width: nw, height: nh });
        return;
      }

      if (drag.kind === 'crop-move') {
        const nextX = Math.max(0, Math.min(1 - cropRegion.width, drag.origX + dx));
        const nextY = Math.max(0, Math.min(1 - cropRegion.height, drag.origY + dy));
        onUpdateCrop({ x: nextX, y: nextY, enabled: true });
        return;
      }

      if (drag.kind === 'crop-resize') {
        const minCrop = 0.12;
        let nx = drag.origX;
        let ny = drag.origY;
        let nw = drag.origW;
        let nh = drag.origH;

        const h = drag.handle;
        if (h.includes('e')) nw = Math.max(minCrop, Math.min(1 - nx, drag.origW + dx));
        if (h.includes('s')) nh = Math.max(minCrop, Math.min(1 - ny, drag.origH + dy));
        if (h.includes('w')) {
          const maxShift = drag.origW - minCrop;
          const shift = Math.max(-drag.origX, Math.min(maxShift, dx));
          nx = drag.origX + shift;
          nw = drag.origW - shift;
        }
        if (h.includes('n')) {
          const maxShift = drag.origH - minCrop;
          const shift = Math.max(-drag.origY, Math.min(maxShift, dy));
          ny = drag.origY + shift;
          nh = drag.origH - shift;
        }

        onUpdateCrop({ x: nx, y: ny, width: nw, height: nh, enabled: true });
      }
    },
    [
      cameraConfig.width,
      cameraConfig.height,
      cameraConfig.lockAspect,
      cameraConfig.shape,
      cropRegion.width,
      cropRegion.height,
      canvasSize.w,
      canvasSize.h,
      onUpdateCamera,
      onUpdateCrop,
    ]
  );

  const handlePointerUp = useCallback(() => {
    dragRef.current = null;
    setIsDragging(false);
  }, []);

  useEffect(() => {
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [handlePointerMove, handlePointerUp]);

  const startCamMove = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      kind: 'cam-move',
      startX: e.clientX,
      startY: e.clientY,
      origX: cameraConfig.x,
      origY: cameraConfig.y,
    };
    setIsDragging(true);
  };

  const startCamResize = (handle: string, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      kind: 'cam-resize',
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origX: cameraConfig.x,
      origY: cameraConfig.y,
      origW: cameraConfig.width,
      origH: cameraConfig.height,
    };
    setIsDragging(true);
  };

  const startCropMove = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      kind: 'crop-move',
      startX: e.clientX,
      startY: e.clientY,
      origX: cropRegion.x,
      origY: cropRegion.y,
    };
    setIsDragging(true);
  };

  const startCropResize = (handle: string, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      kind: 'crop-resize',
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origX: cropRegion.x,
      origY: cropRegion.y,
      origW: cropRegion.width,
      origH: cropRegion.height,
    };
    setIsDragging(true);
  };

  const awaitingDisplay = captureMode !== 'camera-only' && !displayStream;

  return (
    <section className="flex flex-col flex-1 min-w-0 h-full gap-4">
      {/* Hidden video feed elements used by canvas compositor */}
      <video ref={displayVideoRef} muted playsInline className="hidden" />
      <video ref={cameraVideoRef} muted playsInline className="hidden" />

      {/* Main Studio Canvas Container */}
      <div
        ref={outerContainerRef}
        className="relative flex-1 min-h-[380px] bg-[#070A10] border border-white/10 rounded-xl flex items-center justify-center p-3 overflow-hidden"
      >
        {/* Aspect-locked stage wrapper matching exact canvas proportions */}
        <div
          ref={stageBoxRef}
          className="relative shadow-2xl rounded-lg overflow-hidden border border-white/10 shrink-0"
          style={{ width: `${boxSize.w}px`, height: `${boxSize.h}px` }}
        >
          <canvas
            ref={canvasRef}
            width={canvasSize.w}
            height={canvasSize.h}
            className="w-full h-full block bg-[#0B0F17]"
          />

          {/* Awaiting Screen Share Prompt */}
          {awaitingDisplay && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-6 text-center pointer-events-none">
              <div className="pointer-events-auto max-w-md bg-[#111827]/95 border border-white/12 rounded-xl p-6 shadow-xl">
                <div className="text-3xl mb-3">
                  {displayCaptureBlocked
                    ? '🔒'
                    : captureMode === 'window'
                      ? '🪟'
                      : captureMode === 'custom-area'
                        ? '✂️'
                        : '🖥️'}
                </div>
                <h2 className="text-lg font-semibold text-white mb-1.5 text-balance">
                  {displayCaptureBlocked
                    ? 'Captura de pantalla bloqueada en esta vista integrada'
                    : captureMode === 'window'
                      ? 'Elige una ventana para grabar'
                      : captureMode === 'custom-area'
                        ? 'Conecta una pantalla para recortar tu área'
                        : 'Conecta tu pantalla para comenzar'}
                </h2>
                <p className="text-xs text-slate-400 mb-5 leading-relaxed">
                  {displayCaptureBlocked
                    ? 'El navegador restringe compartir pantalla dentro de un marco embebido. Abre el estudio en una pestaña nueva para elegir pantalla, ventana o área personalizada.'
                    : 'Puedes ajustar la máscara, opacidad, posición y tamaño de tu cámara desde ahora; todo se combinará en vivo.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {displayCaptureBlocked ? (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-5 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium transition-colors whitespace-nowrap"
                    >
                      🚀 Abrir en pestaña nueva
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={onStartScreenShare}
                    className={`px-5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      displayCaptureBlocked
                        ? 'bg-white/10 hover:bg-white/15 text-slate-200 border border-white/15'
                        : 'bg-rose-600 hover:bg-rose-500 text-white'
                    }`}
                  >
                    🎯 Seleccionar pantalla o ventana
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Interactive Camera Drag & Resize Handles */}
          {cameraConfig.enabled && cameraStream && !isEditingCrop && (
            <div
              onPointerDown={startCamMove}
              title="Arrastra para mover la cámara · Usa las esquinas para redimensionar"
              style={{
                left: `${cameraConfig.x * 100}%`,
                top: `${cameraConfig.y * 100}%`,
                width: `${cameraConfig.width * 100}%`,
                height: `${cameraConfig.height * 100}%`,
              }}
              className={`group absolute cursor-move select-none transition-shadow ${
                isDragging
                  ? 'ring-2 ring-sky-400 bg-sky-400/5'
                  : 'hover:ring-2 hover:ring-sky-400/80 ring-1 ring-white/25'
              }`}
            >
              {/* Floating mini readout on hover/drag */}
              <div
                className={`absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-slate-950/90 border border-white/15 text-[11px] font-mono text-slate-200 whitespace-nowrap pointer-events-none transition-opacity ${
                  isDragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
              >
                📷 {Math.round(cameraConfig.width * 100)}% × {Math.round(cameraConfig.height * 100)}% · Opacidad{' '}
                {Math.round(cameraConfig.opacity * 100)}%
              </div>

              {/* 8 Resize Handles */}
              {HANDLES.map((h) => (
                <div
                  key={h}
                  onPointerDown={(e) => startCamResize(h, e)}
                  className={`absolute w-3 h-3 rounded-sm bg-white border-2 border-sky-500 shadow opacity-0 group-hover:opacity-100 transition-opacity ${
                    isDragging ? 'opacity-100' : ''
                  } ${getHandlePositionClass(h)}`}
                />
              ))}
            </div>
          )}

          {/* Custom Crop Region Interactive Editor Overlay */}
          {isEditingCrop && displayStream && (
            <div className="absolute inset-0 bg-black/55">
              <div
                onPointerDown={startCropMove}
                style={{
                  left: `${cropRegion.x * 100}%`,
                  top: `${cropRegion.y * 100}%`,
                  width: `${cropRegion.width * 100}%`,
                  height: `${cropRegion.height * 100}%`,
                }}
                className="absolute border-2 border-dashed border-amber-400 bg-amber-400/10 cursor-move select-none shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
              >
                <div className="absolute -top-8 left-0 flex items-center gap-2 bg-slate-950/95 border border-amber-400/40 rounded px-2.5 py-1 text-xs font-mono text-amber-200 whitespace-nowrap">
                  <span>
                    ✂️ {Math.round(cropRegion.width * 100)}% × {Math.round(cropRegion.height * 100)}%
                  </span>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onToggleEditCrop(false)}
                    className="ml-1 px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-sans font-semibold text-[11px] cursor-pointer"
                  >
                    ✅ Aplicar área
                  </button>
                </div>

                {HANDLES.map((h) => (
                  <div
                    key={h}
                    onPointerDown={(e) => startCropResize(h, e)}
                    className={`absolute w-3.5 h-3.5 rounded-sm bg-amber-400 border-2 border-slate-950 shadow ${getHandlePositionClass(h)}`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Countdown Overlay */}
          {status === 'countdown' && (
            <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm flex flex-col items-center justify-center z-30">
              <div className="text-7xl font-display font-bold text-white tabular-nums animate-pulse">
                {countdownRemaining}
              </div>
              <p className="text-sm text-slate-300 mt-2">Preparando grabación…</p>
            </div>
          )}
        </div>
      </div>

      {/* Studio Transport & Telemetry Bar */}
      <div className="bg-[#111827] border border-white/10 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {/* Live Status Indicator (strictly for real recording telemetry) */}
          <div className="flex items-center gap-2.5">
            {status === 'recording' ? (
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-rose-400">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                Grabando
              </span>
            ) : status === 'paused' ? (
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
                En pausa
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-400">
                <span className="w-2 h-2 rounded-full bg-slate-500" />
                Listo
              </span>
            )}
            <span className="text-xl font-mono font-semibold text-white tabular-nums tracking-tight">
              {formatDuration(elapsedMs)}
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums truncate">
            <span>
              {canvasSize.w}×{canvasSize.h}
            </span>
            <span aria-hidden="true">·</span>
            <span>{settings.fps} FPS</span>
            {cropRegion.enabled && captureMode !== 'camera-only' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">✂️ Área recortada</span>
              </>
            )}
          </div>
        </div>

        {/* Transport Action Buttons */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onTakeSnapshot}
            title="Guardar captura PNG del lienzo actual"
            className="px-3.5 py-2 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            📸 Foto
          </button>

          {status === 'idle' && (
            <button
              type="button"
              onClick={onStartRecording}
              className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-sm"
            >
              ⏺️ Iniciar grabación
            </button>
          )}

          {(status === 'recording' || status === 'paused') && (
            <>
              <button
                type="button"
                onClick={onPauseResume}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                  status === 'paused'
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                    : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/30'
                }`}
              >
                {status === 'paused' ? '▶️ Reanudar' : '⏸️ Pausar'}
              </button>
              <button
                type="button"
                onClick={onStopRecording}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                ⏹️ Detener
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
