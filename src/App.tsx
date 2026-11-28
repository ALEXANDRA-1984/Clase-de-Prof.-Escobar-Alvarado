import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlSidebar } from './components/ControlSidebar';
import { RecordingsPanel } from './components/RecordingsPanel';
import { StudioStage } from './components/StudioStage';
import { useAudioMixer } from './hooks/useAudioMixer';
import { useMediaDevices } from './hooks/useMediaDevices';
import type {
  AudioConfig,
  CameraOverlayConfig,
  CaptureMode,
  CropRegion,
  RecordedClip,
  RecordingSettings,
  RecordingStatus,
} from './types/studio';
import { triggerDownload } from './utils/formatters';

type AppView = 'studio' | 'recordings';

export default function App() {
  const [view, setView] = useState<AppView>('studio');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('screen');
  const [displayStream, setDisplayStream] = useState<MediaStream | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);

  const [isEditingCrop, setIsEditingCrop] = useState(false);
  const [cropRegion, setCropRegion] = useState<CropRegion>({
    enabled: false,
    x: 0.12,
    y: 0.12,
    width: 0.76,
    height: 0.76,
  });

  const [cameraConfig, setCameraConfig] = useState<CameraOverlayConfig>({
    enabled: true,
    deviceId: '',
    shape: 'circle',
    cornerRadius: 18,
    polygonSides: 5,
    polygonRotation: 0,
    starPoints: 5,
    starInnerRatio: 0.45,
    x: 0.79,
    y: 0.63,
    width: 0.18,
    height: 0.32,
    lockAspect: true,
    opacity: 1,
    mirror: true,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    shadow: true,
  });

  const [audioConfig, setAudioConfig] = useState<AudioConfig>({
    micEnabled: true,
    micDeviceId: '',
    micGain: 1,
    systemAudioEnabled: true,
    systemGain: 1,
    echoCancellation: true,
    noiseSuppression: true,
  });

  const [settings, setSettings] = useState<RecordingSettings>({
    resolution: '1080p',
    fps: 30,
    countdownSeconds: 0,
    bgColor: '#0B0F17',
  });

  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [countdownRemaining, setCountdownRemaining] = useState(0);
  const [uiNotice, setUiNotice] = useState<string | null>(null);
  const [displayCaptureBlocked, setDisplayCaptureBlocked] = useState<boolean>(() => {
    try {
      const doc = document as unknown as {
        permissionsPolicy?: { allowsFeature?: (f: string) => boolean };
        featurePolicy?: { allowsFeature?: (f: string) => boolean };
      };
      if (doc.permissionsPolicy?.allowsFeature) {
        return !doc.permissionsPolicy.allowsFeature('display-capture');
      }
      if (doc.featurePolicy?.allowsFeature) {
        return !doc.featurePolicy.allowsFeature('display-capture');
      }
    } catch {
      // Ignore policy check error
    }
    return false;
  });

  const [clips, setClips] = useState<RecordedClip[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const outputSizeRef = useRef<{ w: number; h: number }>({ w: 1920, h: 1080 });
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const activeStartRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);

  const {
    cameras,
    microphones,
    isRefreshing,
    enumerate,
    refreshWithPermission,
  } = useMediaDevices();

  const { mixedStream, micLevel, systemLevel, resumeAudioContext } = useAudioMixer({
    micStream,
    displayStream,
    config: audioConfig,
  });

  // Manage live Camera stream based on cameraConfig.enabled & deviceId
  useEffect(() => {
    let cancelled = false;
    let localStream: MediaStream | null = null;

    const startCamera = async () => {
      if (!cameraConfig.enabled) {
        setCameraStream((prev) => {
          prev?.getTracks().forEach((t) => t.stop());
          return null;
        });
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: cameraConfig.deviceId
            ? { deviceId: { exact: cameraConfig.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStream = stream;
        setCameraStream((prev) => {
          prev?.getTracks().forEach((t) => t.stop());
          return stream;
        });
        void enumerate();
      } catch (err) {
        console.warn('No se pudo abrir la cámara:', err);
        setUiNotice('📷 No se pudo acceder a la cámara seleccionada o el permiso fue denegado.');
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      localStream?.getTracks().forEach((t) => t.stop());
    };
  }, [cameraConfig.enabled, cameraConfig.deviceId, enumerate]);

  // Manage live Microphone stream based on audioConfig
  useEffect(() => {
    let cancelled = false;
    let localStream: MediaStream | null = null;

    const startMic = async () => {
      if (!audioConfig.micEnabled) {
        setMicStream((prev) => {
          prev?.getTracks().forEach((t) => t.stop());
          return null;
        });
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: audioConfig.micDeviceId ? { exact: audioConfig.micDeviceId } : undefined,
            echoCancellation: audioConfig.echoCancellation,
            noiseSuppression: audioConfig.noiseSuppression,
            autoGainControl: true,
          },
          video: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStream = stream;
        setMicStream((prev) => {
          prev?.getTracks().forEach((t) => t.stop());
          return stream;
        });
        void enumerate();
      } catch (err) {
        console.warn('No se pudo abrir el micrófono:', err);
      }
    };

    void startMic();

    return () => {
      cancelled = true;
      localStream?.getTracks().forEach((t) => t.stop());
    };
  }, [
    audioConfig.micEnabled,
    audioConfig.micDeviceId,
    audioConfig.echoCancellation,
    audioConfig.noiseSuppression,
    enumerate,
  ]);

  // Elapsed timer tick while recording
  useEffect(() => {
    if (status !== 'recording') return;
    const id = window.setInterval(() => {
      setElapsedMs(accumulatedMsRef.current + (Date.now() - activeStartRef.current));
    }, 100);
    return () => clearInterval(id);
  }, [status]);

  const handleStopScreenShare = useCallback(() => {
    setDisplayStream((prev) => {
      prev?.getTracks().forEach((t) => t.stop());
      return null;
    });
    setIsEditingCrop(false);
  }, []);

  const handleStartScreenShare = useCallback(
    async (explicitMode?: CaptureMode) => {
      setUiNotice(null);
      const mode = explicitMode ?? captureMode;

      if (!navigator.mediaDevices?.getDisplayMedia) {
        setUiNotice('⚠️ Tu navegador no soporta la captura de pantalla (getDisplayMedia).');
        return null;
      }

      const acquireDisplayStream = async (): Promise<MediaStream> => {
        const displaySurface =
          mode === 'window' ? 'window' : mode === 'screen' ? 'monitor' : undefined;

        const videoConstraints: MediaTrackConstraints & { displaySurface?: string } = {
          frameRate: { ideal: settings.fps, max: 60 },
        };
        if (displaySurface) {
          videoConstraints.displaySurface = displaySurface;
        }

        try {
          return await navigator.mediaDevices.getDisplayMedia({
            video: videoConstraints,
            audio: true,
          });
        } catch (firstErr) {
          const name = firstErr instanceof Error ? firstErr.name : '';
          if (name === 'OverconstrainedError' || name === 'TypeError') {
            try {
              return await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: true,
              });
            } catch {
              return await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: false,
              });
            }
          }
          throw firstErr;
        }
      };

      try {
        const stream = await acquireDisplayStream();
        setDisplayCaptureBlocked(false);

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            setDisplayStream(null);
            setIsEditingCrop(false);
          };
        }

        setDisplayStream((prev) => {
          prev?.getTracks().forEach((t) => t.stop());
          return stream;
        });

        if (mode === 'custom-area') {
          setCropRegion((prev) => ({ ...prev, enabled: true }));
          setIsEditingCrop(true);
        }

        return stream;
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        const errMsg = err instanceof Error ? err.message.toLowerCase() : '';

        if (
          errMsg.includes('permissions policy') ||
          errMsg.includes('permission policy') ||
          errMsg.includes('disallowed') ||
          errName === 'SecurityError'
        ) {
          setDisplayCaptureBlocked(true);
          setUiNotice(
            '🔒 El marco integrado bloquea la captura de pantalla del navegador. Abre FocoRec en una pestaña independiente para elegir pantalla, ventana o área personalizada.'
          );
        } else if (errName === 'NotAllowedError' || errName === 'AbortError') {
          setUiNotice(
            'ℹ️ No se seleccionó ninguna pantalla o ventana. Pulsa "🎯 Elegir pantalla o ventana" para intentarlo de nuevo.'
          );
        } else {
          setUiNotice(
            `⚠️ No se pudo iniciar la captura de pantalla${err instanceof Error ? `: ${err.message}` : '.'}`
          );
        }
        return null;
      }
    },
    [captureMode, settings.fps]
  );

  const handleChangeCaptureMode = (mode: CaptureMode) => {
    setCaptureMode(mode);
    setUiNotice(null);

    if (mode === 'camera-only') {
      setIsEditingCrop(false);
      return;
    }

    if (mode === 'custom-area') {
      setCropRegion((prev) => ({ ...prev, enabled: true }));
      if (displayStream) {
        setIsEditingCrop(true);
      } else {
        void handleStartScreenShare('custom-area');
      }
      return;
    }

    // 'screen' or 'window'
    setCropRegion((prev) => ({ ...prev, enabled: false }));
    setIsEditingCrop(false);
    void handleStartScreenShare(mode);
  };

  const beginMediaRecorder = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    resumeAudioContext();

    const canvasStream = canvas.captureStream(settings.fps);
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    const hasMicAudio = Boolean(audioConfig.micEnabled && micStream && micStream.getAudioTracks().length > 0);
    const hasSysAudio = Boolean(
      audioConfig.systemAudioEnabled && displayStream && displayStream.getAudioTracks().length > 0
    );
    const willHaveAudio = hasMicAudio || hasSysAudio;

    if (willHaveAudio && mixedStream) {
      mixedStream.getAudioTracks().forEach((track) => combinedTracks.push(track));
    }

    const finalStream = new MediaStream(combinedTracks);

    const candidateMimeTypes = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=h264,opus',
      'video/webm',
    ];
    const selectedMime =
      candidateMimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

    const recorder = new MediaRecorder(finalStream, {
      mimeType: selectedMime,
      videoBitsPerSecond: settings.resolution === '1080p' ? 5_500_000 : 3_200_000,
    });

    chunksRef.current = [];
    accumulatedMsRef.current = 0;
    activeStartRef.current = Date.now();
    setElapsedMs(0);

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunksRef.current.push(e.data);
      }
    };

    recorder.onstop = () => {
      const totalDuration =
        accumulatedMsRef.current +
        (activeStartRef.current > 0 ? Date.now() - activeStartRef.current : 0);
      const blob = new Blob(chunksRef.current, { type: selectedMime });
      const url = URL.createObjectURL(blob);
      const now = new Date();
      const timestamp = now.toTimeString().slice(0, 5).replace(':', '-');
      const newClip: RecordedClip = {
        id: crypto.randomUUID(),
        name: `Grabación ${timestamp}`,
        blob,
        url,
        mimeType: selectedMime,
        durationMs: Math.max(1000, totalDuration),
        sizeBytes: blob.size,
        width: outputSizeRef.current.w,
        height: outputSizeRef.current.h,
        hasAudio: willHaveAudio,
        createdAt: now,
      };

      setClips((prev) => [newClip, ...prev]);
      setSelectedClipId(newClip.id);
      setStatus('idle');
      setElapsedMs(0);
      setView('recordings');
    };

    mediaRecorderRef.current = recorder;
    recorder.start(400);
    setIsEditingCrop(false);
    setStatus('recording');
  }, [
    audioConfig.micEnabled,
    audioConfig.systemAudioEnabled,
    displayStream,
    micStream,
    mixedStream,
    resumeAudioContext,
    settings.fps,
    settings.resolution,
  ]);

  const handleStartRecording = async () => {
    setUiNotice(null);
    if (captureMode !== 'camera-only' && !displayStream) {
      const stream = await handleStartScreenShare();
      if (!stream) return;
    }

    if (settings.countdownSeconds > 0) {
      setStatus('countdown');
      setCountdownRemaining(settings.countdownSeconds);
      let remaining = settings.countdownSeconds;
      const timer = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearInterval(timer);
          beginMediaRecorder();
        } else {
          setCountdownRemaining(remaining);
        }
      }, 1000);
    } else {
      beginMediaRecorder();
    }
  };

  const handlePauseResume = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;

    if (status === 'recording' && rec.state === 'recording') {
      rec.pause();
      accumulatedMsRef.current += Date.now() - activeStartRef.current;
      activeStartRef.current = 0;
      setElapsedMs(accumulatedMsRef.current);
      setStatus('paused');
    } else if (status === 'paused' && rec.state === 'paused') {
      rec.resume();
      activeStartRef.current = Date.now();
      setStatus('recording');
    }
  };

  const handleStopRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (status === 'recording') {
      accumulatedMsRef.current += Date.now() - activeStartRef.current;
      activeStartRef.current = 0;
    }
    if (rec.state !== 'inactive') {
      rec.stop();
    }
  };

  const handleTakeSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      triggerDownload(blob, `focorec-captura-${stamp}.png`);
    }, 'image/png');
  };

  const hasSystemAudioTrack = Boolean(displayStream && displayStream.getAudioTracks().length > 0);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0B0F17] text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="h-14 px-5 border-b border-white/10 bg-[#0D121D] flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#estudio"
          onClick={(e) => {
            e.preventDefault();
            setView('studio');
          }}
          className="text-lg font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          🎬 FocoRec
        </a>

        {/* Zone 2: Concise single-line nav links */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setView('studio')}
            className={`py-1 whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors ${
              view === 'studio'
                ? 'border-rose-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            🎥 Estudio
          </button>
          <button
            type="button"
            onClick={() => setView('recordings')}
            className={`py-1 whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors ${
              view === 'recordings'
                ? 'border-rose-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            📦 Grabaciones {clips.length > 0 ? `(${clips.length})` : ''}
          </button>
        </nav>

        {/* Zone 3: 1 Primary CTA */}
        <div className="shrink-0">
          {status === 'recording' || status === 'paused' ? (
            <button
              type="button"
              onClick={handleStopRecording}
              className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              ⏹️ Detener grabación
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setView('studio');
                void handleStartRecording();
              }}
              className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              ⏺️ Grabar ahora
            </button>
          )}
        </div>
      </header>

      {uiNotice && (
        <div className="mx-5 mt-3 px-4 py-2.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <span>{uiNotice}</span>
          <div className="flex items-center gap-3 shrink-0">
            {displayCaptureBlocked && (
              <a
                href={typeof window !== 'undefined' ? window.location.href : '/'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold transition-colors whitespace-nowrap"
              >
                🚀 Abrir en pestaña nueva
              </a>
            )}
            <button
              type="button"
              onClick={() => setUiNotice(null)}
              className="text-amber-300 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <main className="flex-1 min-h-0 p-4 lg:p-5 flex flex-col lg:flex-row gap-4 overflow-y-auto lg:overflow-hidden">
        {view === 'studio' ? (
          <>
            <StudioStage
              canvasRef={canvasRef}
              displayStream={displayStream}
              cameraStream={cameraStream}
              captureMode={captureMode}
              displayCaptureBlocked={displayCaptureBlocked}
              cameraConfig={cameraConfig}
              onUpdateCamera={(patch) => setCameraConfig((prev) => ({ ...prev, ...patch }))}
              cropRegion={cropRegion}
              onUpdateCrop={(patch) => setCropRegion((prev) => ({ ...prev, ...patch }))}
              isEditingCrop={isEditingCrop}
              onToggleEditCrop={setIsEditingCrop}
              settings={settings}
              status={status}
              elapsedMs={elapsedMs}
              countdownRemaining={countdownRemaining}
              onStartScreenShare={() => void handleStartScreenShare()}
              onStartRecording={() => void handleStartRecording()}
              onPauseResume={handlePauseResume}
              onStopRecording={handleStopRecording}
              onTakeSnapshot={handleTakeSnapshot}
              onOutputSizeChange={(w, h) => {
                outputSizeRef.current = { w, h };
              }}
            />

            <ControlSidebar
              captureMode={captureMode}
              onChangeCaptureMode={handleChangeCaptureMode}
              displayStream={displayStream}
              displayCaptureBlocked={displayCaptureBlocked}
              onStartScreenShare={() => void handleStartScreenShare()}
              onStopScreenShare={handleStopScreenShare}
              cropRegion={cropRegion}
              onUpdateCrop={(patch) => setCropRegion((prev) => ({ ...prev, ...patch }))}
              isEditingCrop={isEditingCrop}
              onToggleEditCrop={setIsEditingCrop}
              cameras={cameras}
              microphones={microphones}
              isRefreshingDevices={isRefreshing}
              onRefreshDevices={() => void refreshWithPermission()}
              cameraConfig={cameraConfig}
              onUpdateCamera={(patch) => setCameraConfig((prev) => ({ ...prev, ...patch }))}
              audioConfig={audioConfig}
              onUpdateAudio={(patch) => setAudioConfig((prev) => ({ ...prev, ...patch }))}
              micLevel={micLevel}
              systemLevel={systemLevel}
              hasSystemAudioTrack={hasSystemAudioTrack}
              settings={settings}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
              recordingStatus={status}
            />
          </>
        ) : (
          <RecordingsPanel
            clips={clips}
            selectedClipId={selectedClipId}
            onSelectClip={setSelectedClipId}
            onRenameClip={(id, name) =>
              setClips((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)))
            }
            onDeleteClip={(id) => {
              setClips((prev) => {
                const target = prev.find((c) => c.id === id);
                if (target) URL.revokeObjectURL(target.url);
                const next = prev.filter((c) => c.id !== id);
                if (selectedClipId === id) {
                  setSelectedClipId(next[0]?.id ?? null);
                }
                return next;
              });
            }}
            onBackToStudio={() => setView('studio')}
          />
        )}
      </main>
    </div>
  );
}
