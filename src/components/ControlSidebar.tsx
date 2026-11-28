import React, { useState } from 'react';
import type {
  AudioConfig,
  CameraOverlayConfig,
  CaptureMode,
  CropRegion,
  MaskShape,
  MediaDeviceOption,
  RecordingSettings,
  RecordingStatus,
} from '../types/studio';
import { getShapePreviewSvgPoints } from '../utils/maskPaths';

interface ControlSidebarProps {
  captureMode: CaptureMode;
  onChangeCaptureMode: (mode: CaptureMode) => void;
  displayStream: MediaStream | null;
  displayCaptureBlocked: boolean;
  onStartScreenShare: () => void;
  onStopScreenShare: () => void;
  cropRegion: CropRegion;
  onUpdateCrop: (patch: Partial<CropRegion>) => void;
  isEditingCrop: boolean;
  onToggleEditCrop: (editing: boolean) => void;
  cameras: MediaDeviceOption[];
  microphones: MediaDeviceOption[];
  isRefreshingDevices: boolean;
  onRefreshDevices: () => void;
  cameraConfig: CameraOverlayConfig;
  onUpdateCamera: (patch: Partial<CameraOverlayConfig>) => void;
  audioConfig: AudioConfig;
  onUpdateAudio: (patch: Partial<AudioConfig>) => void;
  micLevel: number;
  systemLevel: number;
  hasSystemAudioTrack: boolean;
  settings: RecordingSettings;
  onUpdateSettings: (patch: Partial<RecordingSettings>) => void;
  recordingStatus: RecordingStatus;
}

type InspectorTab = 'sources' | 'camera' | 'audio';

const MASK_OPTIONS: Array<{ id: MaskShape; label: string; emoji: string }> = [
  { id: 'circle', label: 'Circular', emoji: '⚪' },
  { id: 'rounded-square', label: 'Cuadrada', emoji: '⬜' },
  { id: 'hexagon', label: 'Hexágono', emoji: '⬡' },
  { id: 'octagon', label: 'Octágono', emoji: '🛑' },
  { id: 'diamond', label: 'Rombo', emoji: '🔷' },
  { id: 'triangle', label: 'Triángulo', emoji: '🔺' },
  { id: 'star', label: 'Estrella', emoji: '⭐' },
  { id: 'custom-polygon', label: 'Polígono', emoji: '⬟' },
];

const BORDER_COLORS = ['#FFFFFF', '#F43F5E', '#38BDF8', '#F59E0B', '#10B981', '#0F172A'];
const BG_COLORS = ['#0B0F17', '#1E293B', '#1E1B4B', '#064E3B', '#4C0519'];

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  captureMode,
  onChangeCaptureMode,
  displayStream,
  displayCaptureBlocked,
  onStartScreenShare,
  onStopScreenShare,
  cropRegion,
  onUpdateCrop,
  isEditingCrop,
  onToggleEditCrop,
  cameras,
  microphones,
  isRefreshingDevices,
  onRefreshDevices,
  cameraConfig,
  onUpdateCamera,
  audioConfig,
  onUpdateAudio,
  micLevel,
  systemLevel,
  hasSystemAudioTrack,
  settings,
  onUpdateSettings,
  recordingStatus,
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('sources');
  const isLockedDuringRec = recordingStatus === 'recording' || recordingStatus === 'paused';

  const applyCropPreset = (ratio: number | null) => {
    if (ratio === null) {
      onUpdateCrop({ enabled: true, x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
      return;
    }
    const w = ratio >= 1 ? 0.72 : 0.4;
    const h = Math.min(0.88, w / ratio);
    onUpdateCrop({
      enabled: true,
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      width: w,
      height: h,
    });
  };

  const snapCamera = (preset: 'tl' | 'tr' | 'center' | 'bl' | 'br') => {
    const pad = 0.03;
    const { width: w, height: h } = cameraConfig;
    switch (preset) {
      case 'tl':
        onUpdateCamera({ x: pad, y: pad });
        break;
      case 'tr':
        onUpdateCamera({ x: 1 - w - pad, y: pad });
        break;
      case 'center':
        onUpdateCamera({ x: (1 - w) / 2, y: (1 - h) / 2 });
        break;
      case 'bl':
        onUpdateCamera({ x: pad, y: 1 - h - pad });
        break;
      case 'br':
        onUpdateCamera({ x: 1 - w - pad, y: 1 - h - pad });
        break;
    }
  };

  return (
    <aside className="w-full lg:w-[350px] xl:w-[370px] shrink-0 bg-[#111827] border border-white/10 rounded-xl flex flex-col overflow-hidden">
      {/* Segmented Control Tabs */}
      <div className="p-2 border-b border-white/10 bg-[#0D1320]">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#090D16]">
          <button
            type="button"
            onClick={() => setActiveTab('sources')}
            className={`px-2.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'sources'
                ? 'bg-[#1F2937] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🖥️ Fuentes
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('camera')}
            className={`px-2.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'camera'
                ? 'bg-[#1F2937] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🎭 Cámara
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audio')}
            className={`px-2.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'audio'
                ? 'bg-[#1F2937] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🎙️ Audio
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {activeTab === 'sources' && (
          <>
            {/* Capture Mode */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-300">Modo de captura</h3>
                {displayStream && (
                  <button
                    type="button"
                    onClick={onStopScreenShare}
                    disabled={isLockedDuringRec}
                    className="text-[11px] text-rose-400 hover:text-rose-300 disabled:opacity-40 cursor-pointer"
                  >
                    Desconectar pantalla
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'screen' as const, label: 'Pantalla', emoji: '🖥️', desc: 'Monitor completo' },
                  { id: 'window' as const, label: 'Ventana', emoji: '🪟', desc: 'App o pestaña' },
                  { id: 'custom-area' as const, label: 'Área libre', emoji: '✂️', desc: 'Recorte manual' },
                  { id: 'camera-only' as const, label: 'Solo cámara', emoji: '📷', desc: 'Fondo de estudio' },
                ].map((opt) => {
                  const active = captureMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isLockedDuringRec}
                      onClick={() => onChangeCaptureMode(opt.id)}
                      className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'bg-rose-500/12 border-rose-500/60 text-white'
                          : 'bg-white/[0.02] border-white/10 text-slate-300 hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="text-sm font-medium whitespace-nowrap">
                        {opt.emoji} {opt.label}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>

              {captureMode !== 'camera-only' && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={onStartScreenShare}
                    className="w-full py-2.5 px-4 rounded-lg bg-white/8 hover:bg-white/12 border border-white/12 text-sm font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {displayStream
                      ? '🔄 Cambiar pantalla o ventana'
                      : captureMode === 'window'
                        ? '🪟 Elegir ventana'
                        : captureMode === 'custom-area'
                          ? '✂️ Elegir pantalla para recortar'
                          : '🖥️ Elegir pantalla o pestaña'}
                  </button>
                  {displayCaptureBlocked && (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block w-full text-center py-2 px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-medium text-amber-200 transition-colors"
                    >
                      🚀 Abrir en pestaña nueva (desbloquear pantalla)
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Custom Area Crop Controls */}
            {captureMode !== 'camera-only' && (
              <div className="pt-4 border-t border-white/8 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-300">✂️ Área personalizada</h3>
                  {cropRegion.enabled && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateCrop({ enabled: false, x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
                        onToggleEditCrop(false);
                      }}
                      className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      Restablecer
                    </button>
                  )}
                </div>

                {!displayStream ? (
                  <p className="text-xs text-slate-400">
                    Primero selecciona una pantalla o ventana para poder definir el recorte sobre ella.
                  </p>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (!cropRegion.enabled) onUpdateCrop({ enabled: true });
                        onToggleEditCrop(!isEditingCrop);
                      }}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        isEditingCrop
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                          : 'bg-amber-500/10 text-amber-200 border-amber-400/30 hover:bg-amber-500/20'
                      }`}
                    >
                      {isEditingCrop ? '✅ Finalizar ajuste de área' : '✂️ Dibujar / ajustar área en pantalla'}
                    </button>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: 'Libre', ratio: null },
                        { label: '16:9', ratio: 16 / 9 },
                        { label: '9:16', ratio: 9 / 16 },
                        { label: '4:3', ratio: 4 / 3 },
                        { label: '1:1', ratio: 1 },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => {
                            applyCropPreset(p.ratio);
                            onToggleEditCrop(true);
                          }}
                          className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-slate-300 cursor-pointer"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    {cropRegion.enabled && (
                      <div className="grid grid-cols-4 gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
                        <div>X: {Math.round(cropRegion.x * 100)}%</div>
                        <div>Y: {Math.round(cropRegion.y * 100)}%</div>
                        <div>W: {Math.round(cropRegion.width * 100)}%</div>
                        <div>H: {Math.round(cropRegion.height * 100)}%</div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Video Quality & Countdown */}
            <div className="pt-4 border-t border-white/8 space-y-3">
              <h3 className="text-xs font-semibold text-slate-300">⚙️ Calidad de salida</h3>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Resolución</label>
                  <select
                    disabled={isLockedDuringRec}
                    value={settings.resolution}
                    onChange={(e) =>
                      onUpdateSettings({
                        resolution: e.target.value as RecordingSettings['resolution'],
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-[#090D16] border border-white/12 text-xs text-slate-100 focus:outline-none focus:border-rose-500 disabled:opacity-50"
                  >
                    <option value="1080p">1080p Full HD</option>
                    <option value="720p">720p HD</option>
                    <option value="source">Nativa (Original)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Fluidez (FPS)</label>
                  <select
                    disabled={isLockedDuringRec}
                    value={settings.fps}
                    onChange={(e) =>
                      onUpdateSettings({ fps: Number(e.target.value) as 30 | 60 })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-[#090D16] border border-white/12 text-xs text-slate-100 focus:outline-none focus:border-rose-500 disabled:opacity-50"
                  >
                    <option value={30}>30 FPS (Estándar)</option>
                    <option value={60}>60 FPS (Ultra fluido)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">⏱️ Cuenta regresiva</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0, 3, 5].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={isLockedDuringRec}
                      onClick={() => onUpdateSettings({ countdownSeconds: sec as 0 | 3 | 5 })}
                      className={`py-1.5 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
                        settings.countdownSeconds === sec
                          ? 'bg-white/12 border-white/30 text-white'
                          : 'bg-white/[0.02] border-white/10 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {sec === 0 ? 'Directo' : `${sec} seg`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1.5">🎨 Color de fondo del lienzo</label>
                <div className="flex items-center gap-2">
                  {BG_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onUpdateSettings({ bgColor: hex })}
                      style={{ backgroundColor: hex }}
                      className={`w-7 h-7 rounded-md border cursor-pointer transition-transform ${
                        settings.bgColor === hex
                          ? 'border-white scale-110'
                          : 'border-white/20 hover:scale-105'
                      }`}
                      title={hex}
                    />
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'camera' && (
          <>
            {/* Camera Source & Toggle */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">📷 Cámara web</label>
                <button
                  type="button"
                  onClick={() => onUpdateCamera({ enabled: !cameraConfig.enabled })}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    cameraConfig.enabled
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-white/5 text-slate-400 border border-white/10'
                  }`}
                >
                  {cameraConfig.enabled ? '✅ Activada' : 'Apagada'}
                </button>
              </div>

              <div className="flex gap-2">
                <select
                  value={cameraConfig.deviceId}
                  onChange={(e) => onUpdateCamera({ deviceId: e.target.value })}
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[#090D16] border border-white/12 text-xs text-slate-100 focus:outline-none focus:border-rose-500"
                >
                  {cameras.length === 0 ? (
                    <option value="">Cámara predeterminada</option>
                  ) : (
                    cameras.map((cam) => (
                      <option key={cam.deviceId} value={cam.deviceId}>
                        {cam.label}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={onRefreshDevices}
                  disabled={isRefreshingDevices}
                  title="Actualizar cámaras y permisos"
                  className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/12 text-xs text-slate-200 cursor-pointer shrink-0"
                >
                  🔄
                </button>
              </div>
            </div>

            {/* Mask Shape Selector */}
            <div className="pt-4 border-t border-white/8 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-300">🎭 Máscara de cámara</h3>
              <div className="grid grid-cols-4 gap-1.5">
                {MASK_OPTIONS.map((m) => {
                  const active = cameraConfig.shape === m.id;
                  const svgDef = getShapePreviewSvgPoints(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onUpdateCamera({ shape: m.id })}
                      className={`flex flex-col items-center justify-center p-2 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-rose-500/15 border-rose-500/70 text-white'
                          : 'bg-white/[0.02] border-white/10 text-slate-400 hover:text-slate-200 hover:bg-white/[0.05]'
                      }`}
                    >
                      <svg viewBox="0 0 32 32" className="w-6 h-6 mb-1 fill-current opacity-90">
                        {svgDef.type === 'circle' && <circle cx="16" cy="16" r="13" />}
                        {svgDef.type === 'rect' && (
                          <rect x="3" y="3" width="26" height="26" rx={svgDef.rx} />
                        )}
                        {svgDef.type === 'polygon' && <polygon points={svgDef.points} />}
                      </svg>
                      <span className="text-[10px] leading-tight truncate max-w-full">
                        {m.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Dynamic Mask Geometry Controls */}
              {cameraConfig.shape === 'rounded-square' && (
                <div className="pt-2 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">Redondez de esquinas</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {cameraConfig.cornerRadius}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    value={cameraConfig.cornerRadius}
                    onChange={(e) => onUpdateCamera({ cornerRadius: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>
              )}

              {cameraConfig.shape === 'custom-polygon' && (
                <div className="pt-2 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">Cantidad de lados</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {cameraConfig.polygonSides} lados
                    </span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={12}
                    step={1}
                    value={cameraConfig.polygonSides}
                    onChange={(e) => onUpdateCamera({ polygonSides: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>
              )}

              {cameraConfig.shape === 'star' && (
                <div className="pt-2 space-y-3">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300">Puntas de la estrella</span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {cameraConfig.starPoints}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={10}
                      step={1}
                      value={cameraConfig.starPoints}
                      onChange={(e) => onUpdateCamera({ starPoints: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300">Profundidad interior</span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {Math.round(cameraConfig.starInnerRatio * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={25}
                      max={75}
                      value={Math.round(cameraConfig.starInnerRatio * 100)}
                      onChange={(e) =>
                        onUpdateCamera({ starInnerRatio: Number(e.target.value) / 100 })
                      }
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              {cameraConfig.shape !== 'circle' && cameraConfig.shape !== 'rounded-square' && (
                <div className="pt-2 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">Rotación del polígono</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {cameraConfig.polygonRotation}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={cameraConfig.polygonRotation}
                    onChange={(e) => onUpdateCamera({ polygonRotation: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>
              )}
            </div>

            {/* Opacity & Size */}
            <div className="pt-4 border-t border-white/8 space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">💧 Opacidad de cámara</span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {Math.round(cameraConfig.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={Math.round(cameraConfig.opacity * 100)}
                  onChange={(e) => onUpdateCamera({ opacity: Number(e.target.value) / 100 })}
                  className="w-full"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">📐 Ancho de cámara</span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {Math.round(cameraConfig.width * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={85}
                  value={Math.round(cameraConfig.width * 100)}
                  onChange={(e) => {
                    const nextW = Number(e.target.value) / 100;
                    const ratio = cameraConfig.height / cameraConfig.width;
                    const nextH = cameraConfig.lockAspect
                      ? Math.min(0.95, nextW * ratio)
                      : cameraConfig.height;
                    onUpdateCamera({
                      width: nextW,
                      height: nextH,
                      x: Math.min(cameraConfig.x, 1 - nextW),
                      y: Math.min(cameraConfig.y, 1 - nextH),
                    });
                  }}
                  className="w-full"
                />
              </div>

              {!cameraConfig.lockAspect && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">↕️ Alto de cámara</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {Math.round(cameraConfig.height * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={85}
                    value={Math.round(cameraConfig.height * 100)}
                    onChange={(e) => {
                      const nextH = Number(e.target.value) / 100;
                      onUpdateCamera({
                        height: nextH,
                        y: Math.min(cameraConfig.y, 1 - nextH),
                      });
                    }}
                    className="w-full"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onUpdateCamera({ lockAspect: !cameraConfig.lockAspect })}
                  className={`px-2.5 py-1.5 rounded-md text-xs border cursor-pointer transition-colors ${
                    cameraConfig.lockAspect
                      ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {cameraConfig.lockAspect ? '🔒 Proporción fija' : '🔓 Proporción libre'}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateCamera({ mirror: !cameraConfig.mirror })}
                  className={`px-2.5 py-1.5 rounded-md text-xs border cursor-pointer transition-colors ${
                    cameraConfig.mirror
                      ? 'bg-white/12 border-white/30 text-white'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  🪞 Espejo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextH = Math.min(0.9, cameraConfig.width * (16 / 9));
                    onUpdateCamera({
                      height: nextH,
                      y: Math.min(cameraConfig.y, 1 - nextH),
                      lockAspect: true,
                    });
                  }}
                  title="Ajusta la cámara a proporción 1:1 (círculo o polígono simétrico)"
                  className="px-2.5 py-1.5 rounded-md text-xs border bg-white/5 hover:bg-white/10 border-white/10 text-slate-200 cursor-pointer transition-colors"
                >
                  📐 1:1
                </button>
              </div>

              {/* Quick Corner Snaps */}
              <div>
                <span className="block text-[11px] text-slate-400 mb-1.5">Posición rápida (o arrastra en el lienzo)</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { id: 'tl' as const, label: '↖️' },
                    { id: 'tr' as const, label: '↗️' },
                    { id: 'center' as const, label: '🎯' },
                    { id: 'bl' as const, label: '↙️' },
                    { id: 'br' as const, label: '↘️' },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => snapCamera(s.id)}
                      className="py-1.5 rounded-md bg-white/5 hover:bg-white/12 border border-white/10 text-sm cursor-pointer transition-colors"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Border & Shadow */}
            <div className="pt-4 border-t border-white/8 space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">🖼️ Grosor de borde</span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {cameraConfig.borderWidth} px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={12}
                  value={cameraConfig.borderWidth}
                  onChange={(e) => onUpdateCamera({ borderWidth: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {BORDER_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onUpdateCamera({ borderColor: c })}
                      style={{ backgroundColor: c }}
                      className={`w-5 h-5 rounded-full border cursor-pointer ${
                        cameraConfig.borderColor === c
                          ? 'border-rose-400 scale-110'
                          : 'border-white/25'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={cameraConfig.borderColor}
                    onChange={(e) => onUpdateCamera({ borderColor: e.target.value })}
                    className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
                    title="Color personalizado"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateCamera({ shadow: !cameraConfig.shadow })}
                  className={`px-2.5 py-1 rounded-md text-xs border cursor-pointer ${
                    cameraConfig.shadow
                      ? 'bg-white/12 border-white/25 text-white'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  🌑 Sombra
                </button>
              </div>
            </div>
          </>
        )}

        {activeTab === 'audio' && (
          <>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-300">Fuentes de audio del equipo</h3>
              <button
                type="button"
                onClick={onRefreshDevices}
                disabled={isRefreshingDevices}
                className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/12 text-[11px] text-slate-200 cursor-pointer"
              >
                {isRefreshingDevices ? '⏳ Buscando…' : '🔄 Actualizar'}
              </button>
            </div>

            {/* Microphone Channel */}
            <div className="p-3 rounded-lg bg-[#090D16] border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">🎙️ Micrófono</span>
                <button
                  type="button"
                  onClick={() => onUpdateAudio({ micEnabled: !audioConfig.micEnabled })}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer border ${
                    audioConfig.micEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-white/5 text-slate-400 border-white/10'
                  }`}
                >
                  {audioConfig.micEnabled ? 'Activo' : 'Silenciado'}
                </button>
              </div>

              <select
                value={audioConfig.micDeviceId}
                onChange={(e) => onUpdateAudio({ micDeviceId: e.target.value })}
                className="w-full px-2.5 py-2 rounded-lg bg-[#111827] border border-white/12 text-xs text-slate-100 focus:outline-none focus:border-rose-500"
              >
                {microphones.length === 0 ? (
                  <option value="">Micrófono predeterminado</option>
                ) : (
                  microphones.map((mic) => (
                    <option key={mic.deviceId} value={mic.deviceId}>
                      {mic.label}
                    </option>
                  ))
                )}
              </select>

              {/* Real-time Mic Level Meter */}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Nivel de entrada</span>
                  <span className="font-mono tabular-nums">{Math.round(audioConfig.micGain * 100)}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full transition-all duration-75 rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500"
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={150}
                value={Math.round(audioConfig.micGain * 100)}
                onChange={(e) => onUpdateAudio({ micGain: Number(e.target.value) / 100 })}
                className="w-full"
              />

              <div className="flex flex-col gap-1.5 pt-1 text-xs text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={audioConfig.echoCancellation}
                    onChange={(e) => onUpdateAudio({ echoCancellation: e.target.checked })}
                    className="accent-rose-500"
                  />
                  <span>Cancelación de eco</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={audioConfig.noiseSuppression}
                    onChange={(e) => onUpdateAudio({ noiseSuppression: e.target.checked })}
                    className="accent-rose-500"
                  />
                  <span>Supresión de ruido ambiental</span>
                </label>
              </div>
            </div>

            {/* System / Desktop Audio Channel */}
            <div className="p-3 rounded-lg bg-[#090D16] border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">🔊 Audio del equipo</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAudio({ systemAudioEnabled: !audioConfig.systemAudioEnabled })
                  }
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer border ${
                    audioConfig.systemAudioEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-white/5 text-slate-400 border-white/10'
                  }`}
                >
                  {audioConfig.systemAudioEnabled ? 'Activo' : 'Silenciado'}
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>{hasSystemAudioTrack ? '✅ Pista conectada' : '⏳ Sin pista de sistema'}</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(audioConfig.systemGain * 100)}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full transition-all duration-75 rounded-full bg-gradient-to-r from-sky-500 via-indigo-400 to-rose-500"
                    style={{ width: `${systemLevel}%` }}
                  />
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={150}
                value={Math.round(audioConfig.systemGain * 100)}
                onChange={(e) => onUpdateAudio({ systemGain: Number(e.target.value) / 100 })}
                className="w-full"
              />

              <p className="text-[11px] text-slate-400 leading-relaxed">
                💡 Al seleccionar pantalla o pestaña, marca la casilla{' '}
                <strong className="text-slate-200">«Compartir audio del sistema»</strong> en la ventana del navegador para capturar el sonido del equipo.
              </p>
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
