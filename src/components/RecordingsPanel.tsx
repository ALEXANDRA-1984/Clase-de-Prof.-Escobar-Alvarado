import React, { useState } from 'react';
import type { ExportFormat, ExportQuality, RecordedClip } from '../types/studio';
import { formatBytes, formatDuration, triggerDownload } from '../utils/formatters';

interface RecordingsPanelProps {
  clips: RecordedClip[];
  selectedClipId: string | null;
  onSelectClip: (id: string) => void;
  onRenameClip: (id: string, name: string) => void;
  onDeleteClip: (id: string) => void;
  onBackToStudio: () => void;
}

const EXPORT_FORMATS: Array<{
  id: ExportFormat;
  label: string;
  emoji: string;
  desc: string;
}> = [
  { id: 'mp4', label: 'MP4', emoji: '🎬', desc: 'H.264 · Universal' },
  { id: 'webm', label: 'WebM', emoji: '🌐', desc: 'VP9 · Ligero web' },
  { id: 'mov', label: 'MOV', emoji: '🍎', desc: 'QuickTime · Edición' },
  { id: 'mkv', label: 'MKV', emoji: '🎞️', desc: 'Matroska · Pro' },
  { id: 'avi', label: 'AVI', emoji: '📽️', desc: 'MPEG-4 · Clásico' },
  { id: 'gif', label: 'GIF', emoji: '👾', desc: 'Animado · Sin audio' },
  { id: 'mp3', label: 'MP3', emoji: '🎧', desc: 'Solo audio' },
];

export const RecordingsPanel: React.FC<RecordingsPanelProps> = ({
  clips,
  selectedClipId,
  onSelectClip,
  onRenameClip,
  onDeleteClip,
  onBackToStudio,
}) => {
  const [format, setFormat] = useState<ExportFormat>('mp4');
  const [quality, setQuality] = useState<ExportQuality>('balanced');
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [hasExportServer, setHasExportServer] = useState<boolean | null>(null);

  React.useEffect(() => {
    let active = true;
    fetch('./api/health')
      .then(async (res) => {
        if (!res.ok) return false;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return false;
        const data = (await res.json()) as { ok?: boolean };
        return Boolean(data?.ok);
      })
      .then((ok) => {
        if (!active) return;
        setHasExportServer(ok);
        if (!ok) {
          setFormat('webm');
        }
      })
      .catch(() => {
        if (!active) return;
        setHasExportServer(false);
        setFormat('webm');
      });
    return () => {
      active = false;
    };
  }, []);

  const activeClip = clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null;

  const handleExport = async () => {
    if (!activeClip) return;
    setExportError(null);
    setExportSuccess(null);

    const safeName = activeClip.name.trim() || 'focorec-grabacion';

    // Instant zero-latency download if already WebM (always used in static mode or balanced WebM)
    if (
      format === 'webm' &&
      activeClip.mimeType.includes('webm') &&
      (quality === 'balanced' || hasExportServer === false)
    ) {
      triggerDownload(activeClip.blob, `${safeName}.webm`);
      setExportSuccess('🌐 Archivo WebM descargado al instante.');
      return;
    }

    if (hasExportServer === false) {
      setExportError(
        `El formato ${format.toUpperCase()} requiere el servidor con FFmpeg (no disponible en hosting estático como GitHub Pages). Usa WebM o descarga el original.`
      );
      return;
    }

    setIsExporting(true);
    try {
      const params = new URLSearchParams({
        format,
        quality,
        name: safeName,
      });
      const response = await fetch(`./api/export?${params.toString()}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
        },
        body: activeClip.blob,
      });

      if (!response.ok) {
        let msg = 'No se pudo completar la exportación.';
        try {
          const data = (await response.json()) as { error?: string };
          if (data.error) msg = data.error;
        } catch {
          // Ignore parse error
        }
        throw new Error(msg);
      }

      const convertedBlob = await response.blob();
      triggerDownload(convertedBlob, `${safeName}.${format}`);
      setExportSuccess(`✅ Exportado y descargado en formato ${format.toUpperCase()}.`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Error al exportar el video.');
    } finally {
      setIsExporting(false);
    }
  };

  if (clips.length === 0 || !activeClip) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#111827] border border-white/10 rounded-xl p-10 text-center">
        <div className="text-4xl mb-3">🎞️</div>
        <h2 className="text-xl font-semibold text-white mb-2">Aún no tienes grabaciones</h2>
        <p className="text-sm text-slate-400 max-w-md mb-6">
          Graba tu pantalla, ventana o área personalizada junto a tu cámara con máscara y mezcla de audio para previsualizar y exportar aquí en MP4, WebM, MOV, MKV, GIF o MP3.
        </p>
        <button
          type="button"
          onClick={onBackToStudio}
          className="px-5 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium transition-colors cursor-pointer"
        >
          🎬 Ir al estudio de grabación
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-0">
      {/* Left Clip List */}
      <div className="lg:col-span-3 bg-[#111827] border border-white/10 rounded-xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">📚 Grabaciones ({clips.length})</h2>
          <button
            type="button"
            onClick={onBackToStudio}
            className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
          >
            + Nueva
          </button>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-white/8">
          {clips.map((clip) => {
            const selected = clip.id === activeClip.id;
            return (
              <div
                key={clip.id}
                onClick={() => {
                  onSelectClip(clip.id);
                  setExportError(null);
                  setExportSuccess(null);
                }}
                className={`p-3.5 cursor-pointer transition-colors ${
                  selected ? 'bg-rose-500/12' : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{clip.name}</div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums mt-1">
                      {formatDuration(clip.durationMs)} · {clip.width}×{clip.height} ·{' '}
                      {formatBytes(clip.sizeBytes)}
                    </div>
                  </div>
                  <button
                    type="button"
                    title="Eliminar grabación"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteClip(clip.id);
                    }}
                    className="p-1.5 rounded hover:bg-white/10 text-slate-400 hover:text-rose-400 text-xs cursor-pointer shrink-0"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Center Video Preview & Rename */}
      <div className="lg:col-span-5 bg-[#111827] border border-white/10 rounded-xl p-4 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <input
            type="text"
            value={activeClip.name}
            onChange={(e) => onRenameClip(activeClip.id, e.target.value)}
            aria-label="Nombre de la grabación"
            className="flex-1 px-3 py-2 rounded-lg bg-[#090D16] border border-white/12 text-sm font-medium text-white focus:outline-none focus:border-rose-500"
          />
          <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
            {formatDuration(activeClip.durationMs)} · {formatBytes(activeClip.sizeBytes)}
          </span>
        </div>

        <div className="flex-1 min-h-[280px] bg-black rounded-lg overflow-hidden border border-white/10 flex items-center justify-center">
          <video
            key={activeClip.id}
            src={activeClip.url}
            controls
            playsInline
            className="w-full h-full max-h-[520px] object-contain"
          />
        </div>
      </div>

      {/* Right Multi-Format Export Panel */}
      <div className="lg:col-span-4 bg-[#111827] border border-white/10 rounded-xl p-5 flex flex-col justify-between gap-5">
        <div className="space-y-5">
          <div>
            <h2 className="text-base font-semibold text-white">📦 Exportar video</h2>
            <p className="text-xs text-slate-400 mt-1">
              Elige el formato y calidad para descargar tu grabación procesada directamente.
            </p>
          </div>

          {/* Format Grid */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">Formato de salida</label>
            <div className="grid grid-cols-2 gap-2">
              {EXPORT_FORMATS.map((fmt) => {
                const active = format === fmt.id;
                const disabled = fmt.id === 'mp3' && !activeClip.hasAudio;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    disabled={disabled || isExporting}
                    onClick={() => setFormat(fmt.id)}
                    className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-rose-500/15 border-rose-500/70 text-white'
                        : 'bg-[#090D16] border-white/10 text-slate-300 hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="text-sm font-semibold">
                      {fmt.emoji} {fmt.label}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{fmt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quality Preset */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">Calidad de compresión</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'high' as const, label: '💎 Alta' },
                { id: 'balanced' as const, label: '⚖️ Media' },
                { id: 'compact' as const, label: '🪶 Ligera' },
              ].map((q) => (
                <button
                  key={q.id}
                  type="button"
                  disabled={isExporting}
                  onClick={() => setQuality(q.id)}
                  className={`py-2 px-2.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                    quality === q.id
                      ? 'bg-white/12 border-white/30 text-white'
                      : 'bg-[#090D16] border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          {exportError && (
            <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
              ⚠️ {exportError}
            </div>
          )}

          {exportSuccess && (
            <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200">
              {exportSuccess}
            </div>
          )}
        </div>

        <div className="space-y-2.5 pt-4 border-t border-white/10">
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="w-full py-3 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:bg-rose-800 disabled:cursor-wait text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {isExporting
              ? `⏳ Convirtiendo a ${format.toUpperCase()}…`
              : `⬇️ Exportar como ${format.toUpperCase()}`}
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={() =>
              triggerDownload(
                activeClip.blob,
                `${activeClip.name.trim() || 'focorec-grabacion'}.webm`
              )
            }
            className="w-full py-2 px-4 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 transition-colors cursor-pointer"
          >
            ⚡ Descarga directa original (WebM)
          </button>
        </div>
      </div>
    </div>
  );
};
