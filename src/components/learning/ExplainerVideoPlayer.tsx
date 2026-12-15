import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Film,
  Sparkles,
} from 'lucide-react';
import type { VideoSceneData, VideoTemplateType } from '../../types/learning';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';

interface ExplainerVideoPlayerProps {
  title: string;
  totalDurationSeconds: number;
  scenes: VideoSceneData[];
  compact?: boolean;
  onSceneChange?: (scene: VideoSceneData, index: number) => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

const TEMPLATE_LABELS: Record<VideoTemplateType, string> = {
  formula_explanation: 'Formula Breakdown',
  step_by_step_calculation: 'Step-by-Step Math',
  two_company_comparison: 'Side-by-Side Comparison',
  business_analogy: 'Real-World Analogy',
  financial_statement_breakdown: 'Statement Breakdown',
  cash_flow_animation: 'Cash Flow Motion',
  market_price_movement: 'Market Price Trajectory',
  risk_return_demonstration: 'Risk & Return Curve',
  portfolio_allocation: 'Portfolio Allocation',
  bond_yield_rate_movement: 'Yield & Rate Seesaw',
  technical_indicator_explanation: 'Technical Signal Trace',
  timeline_explanation: 'Execution Timeline',
};

const BAR_COLOR_HEX: Record<'emerald' | 'blue' | 'amber' | 'rose', string> = {
  emerald: '#00D084',
  blue: '#3185FF',
  amber: '#F5B942',
  rose: '#FF4567',
};

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

interface ComputedSceneWindow {
  scene: VideoSceneData;
  index: number;
  startSec: number;
  endSec: number;
}

export const ExplainerVideoPlayer: React.FC<ExplainerVideoPlayerProps> = ({
  title,
  totalDurationSeconds,
  scenes,
  compact = false,
  onSceneChange,
}) => {
  const windows = useMemo<ComputedSceneWindow[]>(() => {
    let cursor = 0;
    return scenes.map((scene, index) => {
      const startSec = cursor;
      const dur = Math.max(1, scene.durationSeconds);
      cursor += dur;
      return {
        scene,
        index,
        startSec,
        endSec: cursor,
      };
    });
  }, [scenes]);

  const effectiveTotalDuration = useMemo(() => {
    if (windows.length === 0) return Math.max(1, totalDurationSeconds);
    return windows[windows.length - 1].endSec;
  }, [windows, totalDurationSeconds]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [voiceEnabled, setVoiceEnabled] = useState(false);

  const [speechAvailable, setSpeechAvailable] = useState(false);

  useEffect(() => {
    setSpeechAvailable(
      typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        typeof window.SpeechSynthesisUtterance !== 'undefined'
    );
  }, []);

  const lastTickRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSpokenSceneIdRef = useRef<string | null>(null);

  const activeWindow = useMemo(() => {
    if (windows.length === 0) return null;
    return (
      windows.find(
        (win, idx) =>
          currentTimeSec >= win.startSec &&
          (currentTimeSec < win.endSec || idx === windows.length - 1)
      ) ?? windows[0]
    );
  }, [windows, currentTimeSec]);

  const sceneProgress = useMemo(() => {
    if (!activeWindow) return 0;
    const span = Math.max(1, activeWindow.endSec - activeWindow.startSec);
    return Math.min(1, Math.max(0, (currentTimeSec - activeWindow.startSec) / span));
  }, [activeWindow, currentTimeSec]);

  useEffect(() => {
    if (activeWindow && onSceneChange) {
      onSceneChange(activeWindow.scene, activeWindow.index);
    }
  }, [activeWindow, onSceneChange]);

  // Reset timeline smoothly if the concept/scenes change
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTimeSec(0);
    lastTickRef.current = null;
    lastSpokenSceneIdRef.current = null;
    if (speechAvailable) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cleanup failures
      }
    }
  }, [scenes, speechAvailable]);

  // Frame-accurate animation clock
  useEffect(() => {
    if (!isPlaying) {
      lastTickRef.current = null;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = (now: number) => {
      if (lastTickRef.current === null) {
        lastTickRef.current = now;
      }
      const deltaSec = ((now - lastTickRef.current) / 1000) * playbackRate;
      lastTickRef.current = now;

      setCurrentTimeSec((prev) => {
        const next = prev + deltaSec;
        if (next >= effectiveTotalDuration) {
          setIsPlaying(false);
          return effectiveTotalDuration;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, playbackRate, effectiveTotalDuration]);

  // Optional free native browser voiceover synchronization
  useEffect(() => {
    if (!speechAvailable) return;
    if (!voiceEnabled || !isPlaying || !activeWindow) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
      if (!isPlaying) {
        lastSpokenSceneIdRef.current = null;
      }
      return;
    }

    if (lastSpokenSceneIdRef.current === activeWindow.scene.id) {
      return;
    }

    lastSpokenSceneIdRef.current = activeWindow.scene.id;
    try {
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(
        activeWindow.scene.narrationText || activeWindow.scene.caption
      );
      utterance.rate = playbackRate;
      utterance.pitch = 1;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Fail gracefully without blocking visual playback
    }
  }, [voiceEnabled, isPlaying, activeWindow, playbackRate, speechAvailable]);

  useEffect(() => {
    return () => {
      if (speechAvailable) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, [speechAvailable]);

  const handleTogglePlay = () => {
    if (currentTimeSec >= effectiveTotalDuration - 0.05) {
      setCurrentTimeSec(0);
      lastSpokenSceneIdRef.current = null;
    }
    setIsPlaying((prev) => !prev);
  };

  const handleReplay = () => {
    setCurrentTimeSec(0);
    lastSpokenSceneIdRef.current = null;
    setIsPlaying(true);
  };

  const handleSeek = (nextSec: number) => {
    const clamped = Math.min(effectiveTotalDuration, Math.max(0, nextSec));
    setCurrentTimeSec(clamped);
    lastSpokenSceneIdRef.current = null;
  };

  if (!activeWindow) {
    return null;
  }

  const activeScene = activeWindow.scene;
  const overallPct = Math.min(100, (currentTimeSec / effectiveTotalDuration) * 100);

  return (
    <div
      data-testid="learning-video-player"
      className="border border-nm-border-subtle bg-nm-bg-card overflow-hidden"
    >
      {/* Top Player Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-nm-border-subtle bg-nm-bg-secondary">
        <div className="flex items-center gap-2 min-w-0">
          <Film className="w-3.5 h-3.5 text-nm-green shrink-0" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-nm-text-primary truncate">
            {title}
          </span>
        </div>
        <div className="flex items-center gap-3 text-[10px] font-mono text-nm-text-secondary">
          <span className="text-nm-blue uppercase tracking-wider">
            {TEMPLATE_LABELS[activeScene.visualType]}
          </span>
          <span className="tabular-nums text-nm-text-primary">
            Scene {activeWindow.index + 1}/{windows.length}
          </span>
        </div>
      </div>

      {/* Animated SVG + Motion Stage */}
      <div
        className={`relative w-full bg-nm-bg-primary select-none overflow-hidden ${
          compact ? 'min-h-[220px] sm:min-h-[250px]' : 'min-h-[250px] sm:min-h-[320px] md:min-h-[350px]'
        } flex flex-col justify-between p-4 sm:p-6`}
      >
        {/* Subtle institutional coordinate grid backdrop */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-40"
        >
          <defs>
            <pattern id="nm-stage-grid" width="36" height="36" patternUnits="userSpaceOnUse">
              <path
                d="M 36 0 L 0 0 0 36"
                fill="none"
                stroke="var(--nm-border-subtle)"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#nm-stage-grid)" />
        </svg>

        {/* Scene Top Overlay */}
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-nm-green">
              NORTHMAN EXPLAINER ENGINE
            </div>
            <h4 className="text-sm sm:text-base font-semibold text-nm-text-primary mt-0.5">
              {activeScene.title}
            </h4>
          </div>
          {activeScene.highlightMetric && (
            <div className="px-2.5 py-1 border border-nm-green/40 bg-nm-green/10 text-nm-green text-[11px] sm:text-xs font-mono font-semibold tabular-nums">
              {activeScene.highlightMetric}
            </div>
          )}
        </div>

        {/* Dynamic Template Stage */}
        <div className="relative z-10 my-auto py-3">
          <SceneVisualCanvas scene={activeScene} progress={sceneProgress} isPlaying={isPlaying} />
        </div>

        {/* Scene Segment Markers */}
        <div className="relative z-10 flex items-center gap-1 pt-2">
          {windows.map((win) => {
            const isPast = currentTimeSec >= win.endSec;
            const isActive = win.index === activeWindow.index;
            const fillPct = isPast ? 100 : isActive ? sceneProgress * 100 : 0;
            return (
              <button
                key={win.scene.id}
                type="button"
                onClick={() => handleSeek(win.startSec)}
                title={`Jump to Scene ${win.index + 1}: ${win.scene.title}`}
                aria-label={`Jump to Scene ${win.index + 1}: ${win.scene.title}`}
                className="flex-1 h-1.5 bg-nm-bg-elevated overflow-hidden cursor-pointer hover:bg-nm-bg-hover transition-colors"
              >
                <div
                  className="h-full bg-nm-green"
                  style={{ width: `${Math.min(100, Math.max(0, fillPct))}%` }}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Synchronized Caption Strip */}
      <div className="px-4 py-2.5 border-t border-nm-border-subtle bg-nm-bg-card">
        <p
          data-testid="learning-video-caption"
          className="text-xs sm:text-[13px] leading-relaxed text-nm-text-primary"
        >
          {activeScene.caption}
        </p>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 border-t border-nm-border-subtle bg-nm-bg-secondary">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause explainer video' : 'Play explainer video'}
            data-testid="video-play-toggle"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-nm-green text-white text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : currentTimeSec >= effectiveTotalDuration - 0.05 ? 'Replay' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={handleReplay}
            aria-label="Replay explainer video from start"
            data-testid="video-replay-btn"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-nm-border bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary text-xs cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Replay</span>
          </button>

          <span
            data-testid="video-time-display"
            className="text-[11px] font-mono tabular-nums text-nm-text-secondary ml-1"
          >
            {formatClock(currentTimeSec)} / {formatClock(effectiveTotalDuration)}
          </span>
        </div>

        {/* Scrubber Slider */}
        <div className="flex-1 min-w-[140px] max-w-md px-1 flex items-center">
          <input
            type="range"
            min={0}
            max={effectiveTotalDuration}
            step={0.1}
            value={currentTimeSec}
            aria-label="Seek explainer timeline"
            data-testid="video-seek-slider"
            onChange={(e) => handleSeek(Number(e.target.value))}
            className="w-full h-1.5 accent-nm-green cursor-pointer bg-nm-bg-elevated"
          />
          <span className="sr-only">{Math.round(overallPct)}%</span>
        </div>

        {/* Speed & Free Browser Voiceover */}
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center border border-nm-border bg-nm-bg-card">
            {SPEED_OPTIONS.map((rate) => {
              const selected = playbackRate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  aria-label={`Set playback speed ${rate}x`}
                  data-testid={`video-speed-${rate}`}
                  className={`px-2 py-1 text-[10px] font-mono tabular-nums cursor-pointer transition-colors ${
                    selected
                      ? 'bg-nm-green/20 text-nm-green font-semibold'
                      : 'text-nm-text-muted hover:text-nm-text-primary'
                  }`}
                >
                  {rate}x
                </button>
              );
            })}
          </div>

          {speechAvailable ? (
            <button
              type="button"
              onClick={() => setVoiceEnabled((prev) => !prev)}
              aria-label={voiceEnabled ? 'Mute voice narration' : 'Enable voice narration'}
              data-testid="video-voice-toggle"
              className={`inline-flex items-center gap-1 px-2.5 py-1 border text-[11px] cursor-pointer transition-colors ${
                voiceEnabled
                  ? 'border-nm-green/50 bg-nm-green/15 text-nm-green'
                  : 'border-nm-border bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{voiceEnabled ? 'Voice On' : 'Voice'}</span>
            </button>
          ) : (
            <span className="text-[10px] font-mono text-nm-text-muted">Captions</span>
          )}
        </div>
      </div>
    </div>
  );
};

interface SceneVisualCanvasProps {
  scene: VideoSceneData;
  progress: number;
  isPlaying: boolean;
}

const SceneVisualCanvas: React.FC<SceneVisualCanvasProps> = ({
  scene,
  progress,
  isPlaying,
}) => {
  const { chartPalette } = useResolvedTheme();
  // Subtle baseline progression even while paused at t=0 so first frame is fully informative
  const animFactor = isPlaying || progress > 0.04 ? Math.max(0.28, progress) : 1;

  if (scene.visualType === 'formula_explanation') {
    const parts = scene.formulaParts ?? [
      scene.leftValue ?? 'Numerator',
      scene.rightValue ?? 'Denominator',
      scene.resultValue ?? 'Result',
    ];
    return (
      <div className="flex flex-col items-center gap-4">
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 w-full">
          <div className="border border-nm-border bg-nm-bg-card px-3.5 py-2.5 text-center min-w-[115px]">
            <div className="text-[10px] font-mono uppercase text-nm-text-muted">
              {scene.leftLabel ?? 'Input A'}
            </div>
            <div className="text-sm sm:text-base font-mono font-semibold text-nm-text-primary mt-0.5 tabular-nums">
              {parts[0]}
            </div>
          </div>
          <span className="text-sm font-mono text-nm-blue font-bold">÷</span>
          <div className="border border-nm-border bg-nm-bg-card px-3.5 py-2.5 text-center min-w-[115px]">
            <div className="text-[10px] font-mono uppercase text-nm-text-muted">
              {scene.rightLabel ?? 'Input B'}
            </div>
            <div className="text-sm sm:text-base font-mono font-semibold text-nm-text-primary mt-0.5 tabular-nums">
              {parts[1]}
            </div>
          </div>
          <span className="text-sm font-mono text-nm-green font-bold">=</span>
          <div className="border border-nm-green/50 bg-nm-green/10 px-4 py-2.5 text-center min-w-[125px]">
            <div className="text-[10px] font-mono uppercase text-nm-green">
              {scene.resultLabel ?? 'Output'}
            </div>
            <div className="text-base sm:text-lg font-mono font-bold text-nm-text-primary mt-0.5 tabular-nums">
              {parts[2]}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (scene.visualType === 'step_by_step_calculation') {
    const steps = scene.steps ?? [];
    const activeIdx = Math.min(
      Math.max(0, steps.length - 1),
      Math.floor(animFactor * Math.max(1, steps.length))
    );
    return (
      <div className="max-w-xl mx-auto space-y-2">
        {steps.map((step, idx) => {
          const highlighted = idx <= activeIdx;
          return (
            <div
              key={`${idx}-${step}`}
              className={`flex items-center gap-3 px-3 py-2 border transition-all ${
                highlighted
                  ? 'border-nm-green/50 bg-nm-green/10 text-nm-text-primary'
                  : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-muted'
              }`}
            >
              <span
                className={`text-[11px] font-mono font-bold w-5 h-5 flex items-center justify-center shrink-0 ${
                  highlighted ? 'bg-nm-green text-white' : 'bg-nm-bg-elevated text-nm-text-muted'
                }`}
              >
                {idx + 1}
              </span>
              <span className="text-xs sm:text-[13px] font-mono">{step}</span>
            </div>
          );
        })}
        {scene.resultLabel && scene.resultValue && (
          <div className="flex items-center justify-between px-3.5 py-2 border border-nm-blue/50 bg-nm-blue/10">
            <span className="text-[11px] font-mono uppercase text-nm-blue">
              {scene.resultLabel}
            </span>
            <span className="text-sm font-mono font-bold text-nm-text-primary tabular-nums">
              {scene.resultValue}
            </span>
          </div>
        )}
      </div>
    );
  }

  if (scene.visualType === 'two_company_comparison') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-2xl mx-auto items-stretch">
        <div className="border border-nm-border bg-nm-bg-card p-3 flex flex-col justify-between">
          <div className="text-[10px] font-mono uppercase text-nm-text-muted">
            {scene.leftLabel ?? 'Asset A'}
          </div>
          <div className="text-sm sm:text-base font-mono font-bold text-nm-green mt-1 tabular-nums">
            {scene.leftValue ?? '—'}
          </div>
        </div>
        <div className="border border-nm-border bg-nm-bg-card p-3 flex flex-col justify-between">
          <div className="text-[10px] font-mono uppercase text-nm-text-muted">
            {scene.rightLabel ?? 'Asset B'}
          </div>
          <div className="text-sm sm:text-base font-mono font-bold text-nm-amber mt-1 tabular-nums">
            {scene.rightValue ?? '—'}
          </div>
        </div>
        <div className="border border-nm-blue/50 bg-nm-blue/10 p-3 flex flex-col justify-between">
          <div className="text-[10px] font-mono uppercase text-nm-blue">
            {scene.resultLabel ?? 'Takeaway'}
          </div>
          <div className="text-xs sm:text-sm font-mono font-semibold text-nm-text-primary mt-1 tabular-nums">
            {scene.resultValue ?? scene.highlightMetric ?? 'Compare Context'}
          </div>
        </div>
      </div>
    );
  }

  if (scene.visualType === 'business_analogy') {
    return (
      <div className="max-w-2xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div className="border border-nm-border bg-nm-bg-card p-3.5 text-center">
          <div className="text-[10px] font-mono uppercase text-nm-text-muted">
            {scene.leftLabel ?? 'Real-World Anchor'}
          </div>
          <div className="text-sm font-semibold text-nm-text-primary mt-1">{scene.leftValue ?? 'Value'}</div>
        </div>
        <div className="border border-nm-amber/40 bg-nm-amber/10 p-3.5 text-center">
          <div className="text-[10px] font-mono uppercase text-nm-amber">
            {scene.rightLabel ?? 'Comparison Factor'}
          </div>
          <div className="text-sm font-semibold text-nm-text-primary mt-1">{scene.rightValue ?? 'Scale'}</div>
        </div>
        <div className="border border-nm-green/45 bg-nm-green/10 p-3.5 text-center">
          <Sparkles className="w-3.5 h-3.5 text-nm-green mx-auto mb-1" />
          <div className="text-[10px] font-mono uppercase text-nm-green">
            {scene.resultLabel ?? 'Mental Model'}
          </div>
          <div className="text-xs sm:text-sm font-semibold text-nm-text-primary mt-1">
            {scene.resultValue ?? scene.highlightMetric ?? 'Key Insight'}
          </div>
        </div>
      </div>
    );
  }

  if (
    scene.visualType === 'financial_statement_breakdown' ||
    scene.visualType === 'cash_flow_animation' ||
    scene.visualType === 'portfolio_allocation'
  ) {
    const bars = scene.bars ?? [];
    const maxVal = Math.max(1, ...bars.map((b) => Math.abs(b.value)));
    return (
      <div className="max-w-xl mx-auto space-y-2.5">
        {bars.map((bar) => {
          const widthPct = Math.min(100, (Math.abs(bar.value) / maxVal) * 100 * animFactor);
          const hex = BAR_COLOR_HEX[bar.color ?? 'emerald'];
          return (
            <div key={bar.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-nm-text-secondary">{bar.label}</span>
                <span className="text-nm-text-primary font-semibold tabular-nums">{bar.display}</span>
              </div>
              <div className="h-2.5 w-full bg-nm-bg-elevated overflow-hidden">
                <div
                  className="h-full transition-all duration-150"
                  style={{ width: `${widthPct}%`, backgroundColor: hex }}
                />
              </div>
            </div>
          );
        })}
        {scene.resultLabel && scene.resultValue && (
          <div className="flex items-center justify-between pt-2 border-t border-nm-border-subtle text-xs font-mono">
            <span className="text-nm-text-muted">{scene.resultLabel}</span>
            <span className="text-nm-green font-semibold tabular-nums">{scene.resultValue}</span>
          </div>
        )}
      </div>
    );
  }

  if (
    scene.visualType === 'market_price_movement' ||
    scene.visualType === 'risk_return_demonstration' ||
    scene.visualType === 'technical_indicator_explanation' ||
    scene.visualType === 'bond_yield_rate_movement'
  ) {
    const pts = scene.points && scene.points.length >= 2 ? scene.points : [30, 42, 38, 56, 51, 68];
    const minP = Math.min(...pts);
    const maxP = Math.max(...pts);
    const span = Math.max(1, maxP - minP);
    const width = 440;
    const height = 128;
    const padX = 14;
    const padY = 14;

    const coords = pts.map((val, idx) => {
      const x = padX + (idx / (pts.length - 1)) * (width - padX * 2);
      const y = height - padY - ((val - minP) / span) * (height - padY * 2);
      return { x, y, val };
    });

    const visibleCount = Math.max(2, Math.ceil(coords.length * animFactor));
    const drawnCoords = coords.slice(0, visibleCount);
    const pathD = drawnCoords.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
    const strokeHex =
      scene.visualType === 'bond_yield_rate_movement'
        ? chartPalette.amber
        : scene.visualType === 'risk_return_demonstration'
        ? chartPalette.red
        : chartPalette.green;

    const lastPt = drawnCoords[drawnCoords.length - 1];

    return (
      <div className="max-w-2xl mx-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-32 sm:h-36 bg-nm-bg-card border border-nm-border-subtle"
          role="img"
          aria-label={scene.title}
        >
          {scene.visualType === 'technical_indicator_explanation' && (
            <>
              <line x1={padX} y1={28} x2={width - padX} y2={28} stroke={chartPalette.red} strokeDasharray="4 4" strokeOpacity="0.45" />
              <line x1={padX} y1={height - 28} x2={width - padX} y2={height - 28} stroke={chartPalette.green} strokeDasharray="4 4" strokeOpacity="0.45" />
            </>
          )}
          <path d={pathD} fill="none" stroke={strokeHex} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          {drawnCoords.map((pt, idx) => (
            <circle
              key={idx}
              cx={pt.x}
              cy={pt.y}
              r={idx === drawnCoords.length - 1 ? 4.5 : 2.5}
              fill={idx === drawnCoords.length - 1 ? chartPalette.text : strokeHex}
            />
          ))}
          {lastPt && (
            <text
              x={Math.min(width - 42, lastPt.x + 8)}
              y={Math.max(16, lastPt.y - 6)}
              fill={chartPalette.text}
              fontSize="10"
              fontFamily="monospace"
            >
              {lastPt.val}
            </text>
          )}
        </svg>
        {(scene.leftLabel || scene.rightLabel || scene.resultLabel) && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            {scene.leftLabel && (
              <span className="text-nm-text-muted">
                {scene.leftLabel}: <strong className="text-nm-text-primary">{scene.leftValue}</strong>
              </span>
            )}
            {scene.rightLabel && (
              <span className="text-nm-text-muted">
                {scene.rightLabel}: <strong className="text-nm-text-primary">{scene.rightValue}</strong>
              </span>
            )}
            {scene.resultLabel && (
              <span className="text-nm-green">
                {scene.resultLabel}: <strong>{scene.resultValue}</strong>
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  // Default & timeline_explanation template
  const timelineSteps = scene.steps ?? [
    scene.leftLabel ? `${scene.leftLabel}: ${scene.leftValue ?? ''}` : 'Step 1: Identify input',
    scene.rightLabel ? `${scene.rightLabel}: ${scene.rightValue ?? ''}` : 'Step 2: Apply metric',
    scene.resultLabel ? `${scene.resultLabel}: ${scene.resultValue ?? ''}` : 'Step 3: Interpret context',
  ];
  const activeStepIdx = Math.min(
    Math.max(0, timelineSteps.length - 1),
    Math.floor(animFactor * Math.max(1, timelineSteps.length))
  );

  return (
    <div className="max-w-2xl mx-auto">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {timelineSteps.map((stepText, idx) => {
          const lit = idx <= activeStepIdx;
          return (
            <div
              key={`${idx}-${stepText}`}
              className={`border p-3 transition-colors ${
                lit
                  ? 'border-nm-green/45 bg-nm-green/10 text-nm-text-primary'
                  : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-muted'
              }`}
            >
              <div className="text-[10px] font-mono uppercase text-nm-green mb-1">
                Phase 0{idx + 1}
              </div>
              <div className="text-xs font-mono leading-snug">{stepText}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
