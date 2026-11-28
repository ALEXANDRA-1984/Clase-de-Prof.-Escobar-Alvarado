import { useCallback, useEffect, useState } from 'react';
import type { MediaDeviceOption } from '../types/studio';

export function useMediaDevices() {
  const [cameras, setCameras] = useState<MediaDeviceOption[]>([]);
  const [microphones, setMicrophones] = useState<MediaDeviceOption[]>([]);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const enumerate = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      let camCount = 0;
      let micCount = 0;
      const nextCams: MediaDeviceOption[] = [];
      const nextMics: MediaDeviceOption[] = [];

      for (const dev of devices) {
        if (dev.kind === 'videoinput') {
          camCount += 1;
          nextCams.push({
            deviceId: dev.deviceId,
            label: dev.label || `Cámara ${camCount}`,
            kind: 'videoinput',
          });
        } else if (dev.kind === 'audioinput') {
          micCount += 1;
          nextMics.push({
            deviceId: dev.deviceId,
            label: dev.label || `Micrófono ${micCount}`,
            kind: 'audioinput',
          });
        }
      }

      setCameras(nextCams);
      setMicrophones(nextMics);
    } catch (err) {
      console.error('Error enumerating devices:', err);
    }
  }, []);

  const refreshWithPermission = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionError('Tu navegador no soporta la API de dispositivos multimedia.');
      return;
    }
    setIsRefreshing(true);
    setPermissionError(null);
    try {
      // Request temporary stream to unlock full hardware device labels
      const tempStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      tempStream.getTracks().forEach((t) => t.stop());
      await enumerate();
    } catch {
      // Fallback: try audio-only or video-only in case user only has one
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioOnly.getTracks().forEach((t) => t.stop());
      } catch {
        // Ignore
      }
      try {
        const videoOnly = await navigator.mediaDevices.getUserMedia({ video: true });
        videoOnly.getTracks().forEach((t) => t.stop());
      } catch {
        // Ignore
      }
      await enumerate();
    } finally {
      setIsRefreshing(false);
    }
  }, [enumerate]);

  useEffect(() => {
    void enumerate();
    const handler = () => {
      void enumerate();
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', handler);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', handler);
    };
  }, [enumerate]);

  return {
    cameras,
    microphones,
    permissionError,
    isRefreshing,
    enumerate,
    refreshWithPermission,
  };
}
