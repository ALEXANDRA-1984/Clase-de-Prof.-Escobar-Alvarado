import { useEffect, useRef, useState } from 'react';
import type { AudioConfig } from '../types/studio';

interface UseAudioMixerParams {
  micStream: MediaStream | null;
  displayStream: MediaStream | null;
  config: AudioConfig;
}

export function useAudioMixer({ micStream, displayStream, config }: UseAudioMixerParams) {
  const ctxRef = useRef<AudioContext | null>(null);
  const destRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const sysGainNodeRef = useRef<GainNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const sysAnalyserRef = useRef<AnalyserNode | null>(null);

  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const sysSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const [micLevel, setMicLevel] = useState(0);
  const [systemLevel, setSystemLevel] = useState(0);
  const [mixedStream, setMixedStream] = useState<MediaStream | null>(null);

  const ensureContext = () => {
    if (!ctxRef.current) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const dest = ctx.createMediaStreamDestination();
      const micGain = ctx.createGain();
      const sysGain = ctx.createGain();
      const micAnalyser = ctx.createAnalyser();
      const sysAnalyser = ctx.createAnalyser();

      micAnalyser.fftSize = 256;
      sysAnalyser.fftSize = 256;

      micGain.connect(micAnalyser);
      micAnalyser.connect(dest);

      sysGain.connect(sysAnalyser);
      sysAnalyser.connect(dest);

      ctxRef.current = ctx;
      destRef.current = dest;
      micGainNodeRef.current = micGain;
      sysGainNodeRef.current = sysGain;
      micAnalyserRef.current = micAnalyser;
      sysAnalyserRef.current = sysAnalyser;
      setMixedStream(dest.stream);
    }
    if (ctxRef.current.state === 'suspended') {
      void ctxRef.current.resume();
    }
  };

  // Connect microphone stream
  useEffect(() => {
    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      micSourceRef.current = null;
    }

    if (!micStream || micStream.getAudioTracks().length === 0) {
      setMicLevel(0);
      return;
    }

    ensureContext();
    if (ctxRef.current && micGainNodeRef.current) {
      const source = ctxRef.current.createMediaStreamSource(micStream);
      source.connect(micGainNodeRef.current);
      micSourceRef.current = source;
    }
  }, [micStream]);

  // Connect system audio stream (from displayStream audio tracks)
  useEffect(() => {
    if (sysSourceRef.current) {
      try {
        sysSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      sysSourceRef.current = null;
    }

    if (!displayStream || displayStream.getAudioTracks().length === 0) {
      setSystemLevel(0);
      return;
    }

    ensureContext();
    if (ctxRef.current && sysGainNodeRef.current) {
      const audioOnlyStream = new MediaStream(displayStream.getAudioTracks());
      const source = ctxRef.current.createMediaStreamSource(audioOnlyStream);
      source.connect(sysGainNodeRef.current);
      sysSourceRef.current = source;
    }
  }, [displayStream]);

  // Live gain updates
  useEffect(() => {
    if (micGainNodeRef.current && ctxRef.current) {
      micGainNodeRef.current.gain.setTargetAtTime(
        config.micEnabled ? config.micGain : 0,
        ctxRef.current.currentTime,
        0.02
      );
    }
    if (sysGainNodeRef.current && ctxRef.current) {
      sysGainNodeRef.current.gain.setTargetAtTime(
        config.systemAudioEnabled ? config.systemGain : 0,
        ctxRef.current.currentTime,
        0.02
      );
    }
  }, [config.micEnabled, config.micGain, config.systemAudioEnabled, config.systemGain]);

  // Real-time VU meter animation loop
  useEffect(() => {
    let rafId = 0;
    const dataMic = new Uint8Array(128);
    const dataSys = new Uint8Array(128);

    const computeLevel = (analyser: AnalyserNode | null, buf: Uint8Array<ArrayBuffer>): number => {
      if (!analyser) return 0;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      return Math.min(100, Math.round(rms * 280));
    };

    const tick = () => {
      setMicLevel(micStream && config.micEnabled ? computeLevel(micAnalyserRef.current, dataMic) : 0);
      setSystemLevel(
        displayStream && displayStream.getAudioTracks().length > 0 && config.systemAudioEnabled
          ? computeLevel(sysAnalyserRef.current, dataSys)
          : 0
      );
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [micStream, displayStream, config.micEnabled, config.systemAudioEnabled]);

  useEffect(() => {
    return () => {
      if (ctxRef.current) {
        void ctxRef.current.close();
      }
    };
  }, []);

  return {
    mixedStream,
    micLevel,
    systemLevel,
    resumeAudioContext: ensureContext,
  };
}
