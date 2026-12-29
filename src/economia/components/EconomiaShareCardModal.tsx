import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import { formatEcoValue } from './EconomiaCommon';

export interface ShareCardStat {
  label: string;
  value: number | null;
  unit?: string | null;
  period?: string | null;
  rank?: number | null;
  totalRanked?: number | null;
}

interface EconomiaShareCardModalProps {
  open: boolean;
  onClose: () => void;
  countryName: string;
  countrySlug: string;
  flagEmoji?: string | null;
  region?: string | null;
  primaryRank?: number | null;
  primaryTotal?: number | null;
  primaryMetricLabel: string;
  stats: ShareCardStat[];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function EconomiaShareCardModal({
  open,
  onClose,
  countryName,
  countrySlug,
  flagEmoji,
  region,
  primaryRank,
  primaryTotal,
  primaryMetricLabel,
  stats,
}: EconomiaShareCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [renderingError, setRenderingError] = useState(false);

  const visibleStats = stats.slice(0, 4);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setStatusMsg(null);
    setRenderingError(false);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    try {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setRenderingError(true);
        return;
      }

      const W = 1200;
      const H = 630;
      canvas.width = W;
      canvas.height = H;

      // Clean light fintech canvas
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, W, H);

      // Subtle architectural grid lines
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (let gx = 80; gx < W; gx += 80) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 80; gy < H; gy += 80) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      // Main white elevated snapshot card
      drawRoundedRect(ctx, 56, 48, W - 112, H - 96, 28);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Top dark navy brand mark
      drawRoundedRect(ctx, 104, 96, 46, 46, 12);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.fillStyle = '#93c5fd';
      ctx.fillRect(114, 120, 7, 14);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(124, 111, 7, 23);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(134, 104, 7, 30);

      // Brand title
      ctx.font = '700 28px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#0f172a';
      ctx.fillText('NorthMan ', 166, 129);
      const nw = ctx.measureText('NorthMan ').width;
      ctx.fillStyle = '#2563eb';
      ctx.fillText('Economia', 166 + nw, 129);

      // Top-right snapshot tag (quiet unboxed text)
      ctx.textAlign = 'right';
      ctx.font = '600 18px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#64748b';
      ctx.fillText('COUNTRY SNAPSHOT', W - 104, 126);
      ctx.textAlign = 'left';

      // Hairline divider
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(104, 168);
      ctx.lineTo(W - 104, 168);
      ctx.stroke();

      // Country name + flag
      ctx.font = '700 54px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#0f172a';
      const titleText = `${flagEmoji ? `${flagEmoji}  ` : ''}${countryName}`;
      ctx.fillText(titleText, 104, 246, W - 360);

      // Region subtitle
      ctx.font = '500 22px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#64748b';
      ctx.fillText(
        region ? `${region} · Official World Bank data` : 'Official World Bank statistical profile',
        104,
        286
      );

      // Rank highlight on right
      if (primaryRank && primaryRank > 0) {
        drawRoundedRect(ctx, W - 310, 196, 206, 102, 18);
        ctx.fillStyle = '#eff6ff';
        ctx.fill();
        ctx.strokeStyle = '#bfdbfe';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.font = '700 40px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillStyle = '#2563eb';
        ctx.fillText(`#${primaryRank}`, W - 207, 248);

        ctx.font = '600 15px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillStyle = '#475569';
        const rankCaption = primaryTotal
          ? `${primaryMetricLabel} (of ${primaryTotal})`
          : primaryMetricLabel;
        ctx.fillText(rankCaption.slice(0, 24), W - 207, 278);
        ctx.textAlign = 'left';
      }

      // Stat Bento Row
      const cols = Math.max(1, visibleStats.length);
      const gridX = 104;
      const gridW = W - 208;
      const gap = 20;
      const cardW = (gridW - gap * (cols - 1)) / cols;
      const cardY = 334;
      const cardH = 150;

      visibleStats.forEach((st, idx) => {
        const cx = gridX + idx * (cardW + gap);
        drawRoundedRect(ctx, cx, cardY, cardW, cardH, 18);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.font = '600 17px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.fillText(st.label.slice(0, 20), cx + 22, cardY + 38, cardW - 44);

        const valStr = formatEcoValue(st.value, st.unit, true, st.label);
        ctx.font = '700 38px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillStyle = st.value !== null ? '#0f172a' : '#94a3b8';
        ctx.fillText(valStr, cx + 22, cardY + 94, cardW - 44);

        ctx.font = '500 16px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillStyle = '#64748b';
        const foot = [
          st.period ? `Ref ${st.period}` : 'Not reported',
          st.rank ? `Rank #${st.rank}` : null,
        ]
          .filter(Boolean)
          .join(' · ');
        ctx.fillText(foot, cx + 22, cardY + 128, cardW - 44);
      });

      // Footer attribution & watermark
      ctx.font = '500 18px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#64748b';
      ctx.fillText('Source: World Bank Open Data · CC BY 4.0', 104, 536);

      ctx.textAlign = 'right';
      ctx.font = '700 19px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#0f172a';
      ctx.fillText('northmananalytics.in', W - 104, 536);
      ctx.textAlign = 'left';
    } catch {
      setRenderingError(true);
    }
  }, [open, countryName, flagEmoji, region, primaryRank, primaryTotal, primaryMetricLabel, visibleStats]);

  if (!open) return null;

  const summaryText = [
    `${flagEmoji ? `${flagEmoji} ` : ''}${countryName} — NorthMan Economia Snapshot`,
    primaryRank ? `Global Rank: #${primaryRank}${primaryTotal ? ` of ${primaryTotal}` : ''} (${primaryMetricLabel})` : null,
    ...visibleStats.map(
      (s) => `${s.label}: ${formatEcoValue(s.value, s.unit, true, s.label)}${s.period ? ` (${s.period})` : ''}`
    ),
    `Explore: https://northmananalytics.in/economia/countries/${countrySlug}`,
  ]
    .filter(Boolean)
    .join('\n');

  const handleDownload = () => {
    try {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `northman-economia-${countrySlug}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setStatusMsg('PNG snapshot downloaded.');
    } catch {
      setStatusMsg('Could not export image in this browser.');
    }
  };

  const handleShare = async () => {
    const shareUrl = `https://northmananalytics.in/economia/countries/${countrySlug}`;
    try {
      if (navigator.share) {
        const canvas = canvasRef.current;
        if (canvas && canvas.toBlob && navigator.canShare) {
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/png')
          );
          if (blob) {
            const file = new File([blob], `northman-economia-${countrySlug}.png`, {
              type: 'image/png',
            });
            if (navigator.canShare({ files: [file] })) {
              await navigator.share({
                title: `${countryName} — NorthMan Economia`,
                text: summaryText,
                files: [file],
              });
              setStatusMsg('Snapshot shared.');
              return;
            }
          }
        }
        await navigator.share({
          title: `${countryName} — NorthMan Economia`,
          text: summaryText,
          url: shareUrl,
        });
        setStatusMsg('Link shared.');
        return;
      }
      await handleCopy();
    } catch {
      // User dismissed share sheet — do not show an error
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setStatusMsg('Summary copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatusMsg('Copy unavailable on this device.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#0f172a]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${countryName} snapshot card`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl border bg-white p-4 sm:p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
        style={{ borderColor: 'var(--eco-border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-[#cbd5e1] mx-auto -mt-1" aria-hidden="true" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold" style={{ color: 'var(--eco-ink)' }}>
              Share {flagEmoji ? `${flagEmoji} ` : ''}{countryName} Snapshot
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--eco-muted)' }}>
              Generated client-side from real World Bank observations.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[#f1f5f9] cursor-pointer shrink-0"
            style={{ color: 'var(--eco-muted)' }}
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div
          className="overflow-hidden rounded-xl border bg-[#f8fafc]"
          style={{ borderColor: 'var(--eco-border)' }}
        >
          {renderingError ? (
            <div className="p-8 text-center text-xs" style={{ color: 'var(--eco-muted)' }}>
              Preview image unavailable on this browser. You can still copy the summary text below.
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              className="w-full h-auto block"
              aria-label={`${countryName} economic snapshot preview`}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownload}
            disabled={renderingError}
            className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-2 rounded-xl px-4 min-h-[44px] text-xs font-semibold text-white bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Download PNG</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-2 rounded-xl px-4 min-h-[44px] text-xs font-semibold border bg-white hover:bg-[#f8fafc] cursor-pointer"
            style={{ borderColor: 'var(--eco-border-strong)', color: 'var(--eco-ink)' }}
          >
            <Share2 className="h-4 w-4" />
            <span>Share</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 min-h-[44px] text-xs font-semibold border bg-white hover:bg-[#f8fafc] cursor-pointer"
            style={{ borderColor: 'var(--eco-border-strong)', color: 'var(--eco-ink-soft)' }}
          >
            {copied ? <Check className="h-4 w-4 text-[#059669]" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Copied' : 'Copy text'}</span>
          </button>
        </div>

        {statusMsg && (
          <p className="text-xs font-medium" style={{ color: '#059669' }}>
            {statusMsg}
          </p>
        )}
      </div>
    </div>
  );
}
