export type CaptureMode = 'screen' | 'window' | 'custom-area' | 'camera-only';

export type MaskShape =
  | 'circle'
  | 'rounded-square'
  | 'hexagon'
  | 'octagon'
  | 'diamond'
  | 'triangle'
  | 'star'
  | 'custom-polygon';

export interface CameraOverlayConfig {
  enabled: boolean;
  deviceId: string;
  shape: MaskShape;
  cornerRadius: number; // 0 to 50 (% of half min dimension)
  polygonSides: number; // 3 to 12
  polygonRotation: number; // 0 to 360 deg
  starPoints: number; // 4 to 10
  starInnerRatio: number; // 0.25 to 0.75
  // Normalized coordinates relative to canvas (0..1)
  x: number;
  y: number;
  width: number;
  height: number;
  lockAspect: boolean;
  opacity: number; // 0.1 to 1
  mirror: boolean;
  borderWidth: number; // 0 to 12 px
  borderColor: string;
  shadow: boolean;
}

export interface CropRegion {
  enabled: boolean;
  // Normalized coordinates relative to source screen video (0..1)
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AudioConfig {
  micEnabled: boolean;
  micDeviceId: string;
  micGain: number; // 0 to 1.5
  systemAudioEnabled: boolean;
  systemGain: number; // 0 to 1.5
  echoCancellation: boolean;
  noiseSuppression: boolean;
}

export type ResolutionPreset = '1080p' | '720p' | 'source';

export interface RecordingSettings {
  resolution: ResolutionPreset;
  fps: 30 | 60;
  countdownSeconds: 0 | 3 | 5;
  bgColor: string;
}

export type RecordingStatus = 'idle' | 'countdown' | 'recording' | 'paused';

export type ExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'gif' | 'mp3';
export type ExportQuality = 'high' | 'balanced' | 'compact';

export interface RecordedClip {
  id: string;
  name: string;
  blob: Blob;
  url: string;
  mimeType: string;
  durationMs: number;
  sizeBytes: number;
  width: number;
  height: number;
  hasAudio: boolean;
  createdAt: Date;
}

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
  kind: 'videoinput' | 'audioinput';
}
