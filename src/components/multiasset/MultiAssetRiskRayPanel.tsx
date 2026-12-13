import React from 'react';
import { ShieldAlert } from 'lucide-react';
import type { MultiAssetRiskRayAssessment } from '../../types/multiAsset';
import { cn } from '../../utils/cn';
import { ProvenanceTag } from './ProvenanceBadge';
import { LearnTermButton } from '../learning/LearnTermButton';

export function MultiAssetRiskRayPanel({
  assessment,
}: {
  assessment: MultiAssetRiskRayAssessment;
}) {
  const bandTone =
    assessment.riskBand === 'Low'
      ? 'text-nm-green'
      : assessment.riskBand === 'Moderate'
        ? 'text-nm-blue'
        : assessment.riskBand === 'Elevated'
          ? 'text-nm-amber'
          : assessment.riskBand === 'High'
            ? 'text-nm-red'
            : 'text-nm-text-muted';

  return (
    <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-nm-border-subtle pb-3.5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-nm-amber">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{assessment.modelName}</span>
            <LearnTermButton term="RiskRay" />
          </div>
          <p className="mt-1 text-xs text-nm-text-secondary">{assessment.summary}</p>
        </div>

        <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums">
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-[0.05em] text-nm-text-muted">Composite Score</div>
            <div className={cn('text-lg font-semibold', bandTone)}>
              {assessment.overallScore !== null ? `${assessment.overallScore}/100` : 'UNAVAILABLE'}
              <span className="ml-2 text-xs">({assessment.riskBand})</span>
            </div>
          </div>
          <div className="text-right border-l border-nm-border-subtle pl-4">
            <div className="text-[10px] uppercase tracking-[0.05em] text-nm-text-muted">Coverage</div>
            <div className="text-sm font-semibold text-nm-text-primary">{assessment.dataCompletenessPct}%</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {assessment.factors.map((f) => (
          <div
            key={f.id}
            className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3.5 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-nm-blue">
                  {f.category} · Weight {f.weight}%
                </div>
                <div className="inline-flex items-center gap-1 text-xs font-semibold text-nm-text-primary mt-0.5">
                  <span>{f.name}</span>
                  <LearnTermButton term={f.name} />
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono text-xs font-semibold text-nm-text-primary tabular-nums">
                  {f.valueDisplay}
                </div>
                <div className="mt-0.5 flex items-center justify-end gap-1.5">
                  {f.score !== null && (
                    <span className="font-mono text-[10px] text-nm-text-secondary">
                      Risk {f.score}/100
                    </span>
                  )}
                  <ProvenanceTag status={f.status === 'AVAILABLE' ? 'CALCULATED' : 'UNAVAILABLE'} />
                </div>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-nm-text-muted">{f.explanation}</p>
            <div className="flex items-center justify-between text-[10px] text-nm-text-muted pt-1 border-t border-nm-border-subtle">
              <span>{f.source}</span>
              <span className="font-mono">{f.asOfDate ?? 'No obs date'}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="text-[11px] text-nm-text-muted border-t border-nm-border-subtle pt-2.5">
        {assessment.methodologyNote} (Model {assessment.modelVersion})
      </div>
    </section>
  );
}
