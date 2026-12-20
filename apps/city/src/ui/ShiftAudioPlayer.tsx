import { useEffect, useRef, useState, type CSSProperties } from "react";
import { UI_PNG } from "./uiAssets.js";

const MUTE_STORAGE_KEY = "vegapunk:shift-audio-muted";
const AUDIO_SRC = "./assets/audio/back-in-black.mp3";
const COVER_SRC = "./assets/audio/back-in-black-cover.jpg";

export type EqLevels = readonly [number, number, number, number];

const IDLE_LEVELS: EqLevels = [3, 3, 3, 3];

function readInitialMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export interface ShiftAudioPlayerProps {
  shiftId: string | null;
  isShiftActive: boolean;
  ledClass: string;
  statusLabel: string;
}

export default function ShiftAudioPlayer({
  shiftId,
  isShiftActive,
  ledClass,
  statusLabel,
}: ShiftAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceAttachedRef = useRef(false);
  const prevShiftIdRef = useRef<string | null>(shiftId);

  const [muted, setMuted] = useState<boolean>(readInitialMuted);
  const [userPaused, setUserPaused] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [eqLevels, setEqLevels] = useState<EqLevels>(IDLE_LEVELS);

  // Reset manual pause when switching onto a newly active shift
  useEffect(() => {
    if (shiftId !== prevShiftIdRef.current) {
      prevShiftIdRef.current = shiftId;
      setUserPaused(false);
    }
  }, [shiftId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
    } catch {
      // Ignore private browsing storage restrictions
    }
  }, [muted]);

  const ensureAnalyserConnected = () => {
    const audio = audioRef.current;
    if (!audio || sourceAttachedRef.current) return;
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      ctxRef.current = ctx;
      analyserRef.current = analyser;
      sourceAttachedRef.current = true;
    } catch {
      // Fallback safely when Web Audio API is unavailable
    }
  };

  // Enforce strict shift-active playback & immediate stop when shift ends or idles
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.muted = muted;
    audio.volume = 0.5;

    if (!isShiftActive) {
      audio.pause();
      if (audio.currentTime !== 0) {
        audio.currentTime = 0;
      }
      setIsPlaying(false);
      setAutoplayBlocked(false);
      setUserPaused(false);
      setCurrentTime(0);
      return;
    }

    if (muted || userPaused) {
      audio.pause();
      setIsPlaying(false);
      setAutoplayBlocked(false);
      return;
    }

    ensureAnalyserConnected();
    if (ctxRef.current && ctxRef.current.state === "suspended") {
      void ctxRef.current.resume().catch(() => {});
    }

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        })
        .catch(() => {
          setIsPlaying(false);
          setAutoplayBlocked(true);
        });
    } else {
      setIsPlaying(true);
    }
  }, [isShiftActive, muted, userPaused]);

  // Retry once on user gesture if browser blocked initial unmuted autoplay
  useEffect(() => {
    if (!autoplayBlocked || !isShiftActive || muted || userPaused) return;
    const tryUnlock = () => {
      const audio = audioRef.current;
      if (!audio) return;
      ensureAnalyserConnected();
      if (ctxRef.current && ctxRef.current.state === "suspended") {
        void ctxRef.current.resume().catch(() => {});
      }
      void audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        })
        .catch(() => {});
    };
    window.addEventListener("pointerdown", tryUnlock, { once: true });
    window.addEventListener("keydown", tryUnlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", tryUnlock);
      window.removeEventListener("keydown", tryUnlock);
    };
  }, [autoplayBlocked, isShiftActive, muted, userPaused]);

  const isAudiblyPlaying = isShiftActive && isPlaying && !muted;

  // Sample real-time audio spectrum into 4 responsive frequency bars while playing
  useEffect(() => {
    if (!isAudiblyPlaying) {
      setEqLevels(IDLE_LEVELS);
      return;
    }

    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setEqLevels([6, 10, 7, 11]);
      return;
    }

    let rafId = 0;
    const analyser = analyserRef.current;
    const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;

    const tick = (now: number) => {
      let next: EqLevels;
      if (analyser && bins) {
        analyser.getByteFrequencyData(bins);
        const raw = [
          bins[1] ?? 0,
          bins[4] ?? 0,
          bins[8] ?? 0,
          bins[13] ?? 0,
        ];
        const peak = Math.max(...raw);
        if (peak > 4) {
          next = [
            Math.max(3, Math.round((raw[0]! / 255) * 14)),
            Math.max(3, Math.round((raw[1]! / 255) * 14)),
            Math.max(3, Math.round((raw[2]! / 255) * 14)),
            Math.max(3, Math.round((raw[3]! / 255) * 14)),
          ];
        } else {
          next = [
            4 + Math.round((Math.sin(now / 150) + 1) * 4.5),
            4 + Math.round((Math.sin(now / 115 + 1.3) + 1) * 4.5),
            4 + Math.round((Math.sin(now / 170 + 2.4) + 1) * 4.5),
            4 + Math.round((Math.sin(now / 130 + 3.6) + 1) * 4.5),
          ];
        }
      } else {
        next = [
          4 + Math.round((Math.sin(now / 150) + 1) * 4.5),
          4 + Math.round((Math.sin(now / 115 + 1.3) + 1) * 4.5),
          4 + Math.round((Math.sin(now / 170 + 2.4) + 1) * 4.5),
          4 + Math.round((Math.sin(now / 130 + 3.6) + 1) * 4.5),
        ];
      }
      setEqLevels(next);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [isAudiblyPlaying]);

  useEffect(() => {
    return () => {
      ctxRef.current?.close().catch(() => {});
    };
  }, []);

  const handleTogglePlay = () => {
    if (!isShiftActive) return;
    if (muted) {
      setMuted(false);
      setUserPaused(false);
      return;
    }
    if (autoplayBlocked || !isPlaying || userPaused) {
      setUserPaused(false);
      const audio = audioRef.current;
      if (audio) {
        ensureAnalyserConnected();
        if (ctxRef.current && ctxRef.current.state === "suspended") {
          void ctxRef.current.resume().catch(() => {});
        }
        void audio
          .play()
          .then(() => {
            setIsPlaying(true);
            setAutoplayBlocked(false);
          })
          .catch(() => setAutoplayBlocked(true));
      }
    } else {
      setUserPaused(true);
    }
  };

  const handleRestart = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setCurrentTime(0);
  };

  const handleScrub = (nextSec: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(duration) || duration <= 0) return;
    audio.currentTime = nextSec;
    setCurrentTime(nextSec);
  };

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const remaining = Math.max(0, safeDuration - currentTime);
  const progressPct = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;

  return (
    <section
      className={`vp-hq-card ${isAudiblyPlaying ? "is-playing" : ""} ${muted ? "is-muted" : ""} ${!isShiftActive ? "is-standby" : ""}`}
      data-testid="shift-audio-player"
      aria-label="Egghead HQ and shift audio deck"
    >
      <audio
        ref={audioRef}
        src={AUDIO_SRC}
        loop
        preload="metadata"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onPlay={() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        }}
        onPause={() => setIsPlaying(false)}
      />

      {/* Unified Top Half: EGGHEAD HQ Emblem + Watch State + Live Frequency Bars */}
      <div className="vp-hq-top" data-testid="sidebar-emblem">
        <img
          src="./assets/icon.png"
          alt="VEGAPUNK Shaka 01 Emblem"
          className="vp-hq-emblem-img vp-emblem-bob"
        />
        <div className="vp-sidebar-emblem-meta">
          <div className="vp-sidebar-emblem-title">EGGHEAD HQ</div>
          <div className="vp-sidebar-status-row">
            <span className={`vp-led vp-led-pulse ${ledClass}`} />
            <span>{statusLabel}</span>
          </div>
          <div
            className={`vp-eq-bars ${isAudiblyPlaying ? "is-playing" : "is-idle"}`}
            data-testid="hq-eq-bars"
            aria-hidden="true"
          >
            {eqLevels.map((lvl, idx) => (
              <span
                key={idx}
                className="vp-eq-bar"
                style={{ height: `${isAudiblyPlaying ? Math.min(13, lvl) : 3}px` }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Integrated Pixel Divider + Spotify-Inspired Now Playing + Pixel PNG Controls */}
      <div className="vp-hq-audio">
        <div className="vp-hq-track-row">
          <div className="vp-hq-cover-wrap">
            <img src={COVER_SRC} alt="AC/DC — Back in Black" className="vp-hq-cover" />
            {isAudiblyPlaying && <span className="vp-hq-live-dot" aria-hidden="true" />}
          </div>
          <div className="vp-hq-meta">
            <div className="vp-hq-track-title" title="Back in Black">
              Back in Black
            </div>
            <div className="vp-hq-track-sub">
              <span>AC/DC</span>
            </div>
          </div>
        </div>

        <div className="vp-hq-progress-wrap">
          <div className="vp-hq-rail" style={{ "--sp-pct": `${progressPct}%` } as CSSProperties}>
            <div className="vp-hq-rail-fill" />
            <input
              type="range"
              aria-label="Audio track position"
              min={0}
              max={safeDuration || 100}
              step={0.5}
              value={safeDuration > 0 ? currentTime : 0}
              disabled={!isShiftActive || safeDuration <= 0}
              onChange={(e) => handleScrub(Number(e.target.value))}
              className="vp-hq-range"
            />
          </div>
          <div className="vp-hq-times">
            <span>{formatClock(currentTime)}</span>
            <span>-{formatClock(remaining)}</span>
          </div>
        </div>

        <div className="vp-hq-controls">
          <button
            type="button"
            className="vp-hq-png-btn"
            aria-label="Restart track"
            title="Restart track"
            disabled={!isShiftActive}
            onClick={handleRestart}
          >
            <img src={UI_PNG.audioRestart} alt="" className="vp-hq-btn-img" />
            <span className="sr-only">Restart</span>
          </button>

          <button
            type="button"
            className="vp-hq-png-btn"
            data-testid="shift-audio-play"
            aria-label={isAudiblyPlaying ? "Pause shift audio" : "Play shift audio"}
            title={
              !isShiftActive
                ? "Audio activates automatically when a shift is active"
                : isAudiblyPlaying
                  ? "Pause"
                  : "Play"
            }
            disabled={!isShiftActive}
            onClick={handleTogglePlay}
          >
            <img
              src={isAudiblyPlaying ? UI_PNG.audioPause : UI_PNG.audioPlay}
              alt=""
              className="vp-hq-btn-img"
            />
            <span className="sr-only">{isAudiblyPlaying ? "Pause" : "Play"}</span>
          </button>

          <button
            type="button"
            className="vp-hq-png-btn"
            data-testid="shift-audio-mute"
            aria-label={muted ? "Unmute shift music" : "Mute shift music"}
            aria-pressed={muted}
            title={muted ? "Unmute shift music" : "Mute shift music"}
            onClick={() => setMuted((m) => !m)}
          >
            <img
              src={muted ? UI_PNG.audioSoundOff : UI_PNG.audioSoundOn}
              alt=""
              className="vp-hq-btn-img"
            />
            <span className="sr-only">{muted ? "Unmute" : "Mute"}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
