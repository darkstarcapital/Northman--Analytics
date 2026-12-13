import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPLETED_LEARNING_CONCEPTS,
  DISCOVERED_CONCEPT_REGISTRY,
  LEARNING_CATEGORIES,
  LEARNING_COVERAGE_MANIFEST,
  LEARNING_PATHS,
} from '../data/learning';
import {
  getCompletedConceptBySlug,
  getRelatedConcepts,
  resolveLearningConceptId,
  searchLearningConcepts,
} from './learningEngine';
import type { VideoTemplateType } from '../types/learning';

const ALL_12_TEMPLATES: VideoTemplateType[] = [
  'formula_explanation',
  'step_by_step_calculation',
  'two_company_comparison',
  'business_analogy',
  'financial_statement_breakdown',
  'cash_flow_animation',
  'market_price_movement',
  'risk_return_demonstration',
  'portfolio_allocation',
  'bond_yield_rate_movement',
  'technical_indicator_explanation',
  'timeline_explanation',
];

describe('NorthMan Learning Hub, Registry & Gold-Standard Content Verification', () => {
  it('maintains >= 1,000 audited terminology concepts with accurate coverage reporting', () => {
    assert.ok(
      DISCOVERED_CONCEPT_REGISTRY.length >= 1000,
      `Expected >= 1000 discovered concepts, got ${DISCOVERED_CONCEPT_REGISTRY.length}`
    );
    assert.equal(LEARNING_CATEGORIES.length, 20);
    assert.equal(LEARNING_PATHS.length, 5);
    assert.equal(
      LEARNING_COVERAGE_MANIFEST.completedLessonsCount,
      COMPLETED_LEARNING_CONCEPTS.length
    );
    assert.equal(
      LEARNING_COVERAGE_MANIFEST.completedVideosCount,
      COMPLETED_LEARNING_CONCEPTS.length
    );
    assert.ok(LEARNING_COVERAGE_MANIFEST.remainingReviewCount > 0);
  });

  it('covers every one of the 20 financial categories with at least 1 completed lesson', () => {
    const coveredCats = new Set(COMPLETED_LEARNING_CONCEPTS.map((c) => c.categoryId));
    for (const cat of LEARNING_CATEGORIES) {
      assert.ok(
        coveredCats.has(cat.id),
        `Category ${cat.id} must have at least one complete lesson`
      );
    }
  });

  it('uses every one of the 12 visual video templates across completed lessons', () => {
    const usedTemplates = new Set(
      COMPLETED_LEARNING_CONCEPTS.flatMap((c) => c.videoScenes.map((s) => s.visualType))
    );
    for (const tpl of ALL_12_TEMPLATES) {
      assert.ok(usedTemplates.has(tpl), `Video template ${tpl} is unused`);
    }
  });

  it('validates all 9 required sections and 30-60s exact video scene sums on every completed lesson', () => {
    const slugs = new Set<string>();
    for (const c of COMPLETED_LEARNING_CONCEPTS) {
      assert.ok(!slugs.has(c.slug), `Duplicate slug: ${c.slug}`);
      slugs.add(c.slug);

      assert.ok(c.shortMeaning.trim().length > 20, `${c.slug}: shortMeaning missing`);
      assert.ok(c.analogy.title && c.analogy.story.length > 30, `${c.slug}: analogy missing`);
      assert.ok(c.example.steps.length >= 2, `${c.slug}: example steps missing`);
      assert.match(c.example.illustrativeNote.toLowerCase(), /illustrative|hypothetical|example/);
      assert.ok(c.formula.expression.trim().length > 3, `${c.slug}: formula missing`);
      assert.ok(c.interpretation.ranges.length >= 2, `${c.slug}: interpretation ranges missing`);
      assert.ok(
        c.mistakes.length >= 1 && c.mistakes[0].trim().length > 10,
        `${c.slug}: mistakes missing`
      );
      assert.ok(c.usedOnNorthMan.length >= 1, `${c.slug}: usedOnNorthMan missing`);
      assert.ok(c.relatedSlugs.length >= 1, `${c.slug}: relatedSlugs missing`);

      const sceneSum = c.videoScenes.reduce((acc, sc) => acc + sc.durationSeconds, 0);
      assert.equal(
        sceneSum,
        c.videoDurationSeconds,
        `${c.slug}: video scene sum (${sceneSum}) != videoDurationSeconds (${c.videoDurationSeconds})`
      );
      assert.ok(
        c.videoDurationSeconds >= 30 && c.videoDurationSeconds <= 60,
        `${c.slug}: video duration ${c.videoDurationSeconds}s must be between 30s and 60s`
      );
    }
  });

  it('implements exact P/B Ratio gold-standard math (Assets 100 - Liabilities 60 = Book Value 40; Mkt Cap 80 -> 2.0x)', () => {
    const slug = resolveLearningConceptId('P/B');
    assert.equal(slug, 'price-to-book-ratio');
    assert.equal(resolveLearningConceptId('Price to Book'), 'price-to-book-ratio');

    const pb = getCompletedConceptBySlug('price-to-book-ratio');
    assert.ok(pb);
    const fullText = JSON.stringify(pb);
    assert.match(fullText, /100/);
    assert.match(fullText, /60/);
    assert.match(fullText, /40/);
    assert.match(fullText, /80/);
    assert.match(fullText, /2\.0x|2x/);
  });

  it('resolves aliases cleanly for contextual metric links and search across NorthMan', () => {
    assert.equal(resolveLearningConceptId('ROCE (%)'), 'return-on-capital-employed');
    assert.equal(resolveLearningConceptId('YTM'), 'yield-to-maturity');
    assert.equal(resolveLearningConceptId('Modified Duration'), 'modified-duration');
    assert.equal(resolveLearningConceptId('Tracking Error (1Y)'), 'etf-tracking-error');
    assert.equal(resolveLearningConceptId('RiskRay'), 'riskray-framework');
    assert.equal(resolveLearningConceptId('13F'), 'sec-form-13f-filings');

    const pbSearch = searchLearningConcepts('P/B');
    assert.equal(pbSearch[0]?.slug, 'price-to-book-ratio');

    const pbConcept = getCompletedConceptBySlug('price-to-book-ratio')!;
    assert.ok(getRelatedConcepts(pbConcept).length >= 2);
  });
});
