import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  NM_MOTION_DURATION,
  NM_MOTION_EASE,
  NM_MOTION_SPRING,
  NM_STAGGER_MAX_DELAY,
  NM_STAGGER_STEP,
} from './tokens.ts';

describe('NorthMan Motion Tokens', () => {
  it('keeps interaction and transition durations restrained for institutional UX', () => {
    assert.ok(NM_MOTION_DURATION.micro > 0 && NM_MOTION_DURATION.micro <= 0.16);
    assert.ok(NM_MOTION_DURATION.interaction >= 0.12 && NM_MOTION_DURATION.interaction <= 0.25);
    assert.ok(NM_MOTION_DURATION.icon >= 0.18 && NM_MOTION_DURATION.icon <= 0.35);
    assert.ok(NM_MOTION_DURATION.panel >= 0.18 && NM_MOTION_DURATION.panel <= 0.35);
    assert.ok(NM_MOTION_DURATION.page >= 0.15 && NM_MOTION_DURATION.page <= 0.3);
    assert.ok(NM_MOTION_DURATION.card >= 0.2 && NM_MOTION_DURATION.card <= 0.45);
    assert.ok(NM_MOTION_DURATION.chart >= 0.45 && NM_MOTION_DURATION.chart <= 0.9);
    assert.ok(NM_MOTION_DURATION.sweep >= 0.35 && NM_MOTION_DURATION.sweep <= 0.65);
  });

  it('defines valid cubic-bezier easing tuples and damped spring config', () => {
    for (const [name, curve] of Object.entries(NM_MOTION_EASE)) {
      assert.equal(curve.length, 4, `${name} must have 4 control points`);
      assert.ok(curve[0] >= 0 && curve[0] <= 1, `${name} x1 out of range`);
      assert.ok(curve[2] >= 0 && curve[2] <= 1, `${name} x2 out of range`);
    }

    assert.equal(NM_MOTION_SPRING.nav.type, 'spring');
    assert.ok(NM_MOTION_SPRING.nav.stiffness >= 300);
    assert.ok(NM_MOTION_SPRING.nav.damping >= 28);
  });

  it('keeps stagger cadence tight so content is never delayed', () => {
    assert.ok(NM_STAGGER_STEP > 0 && NM_STAGGER_STEP <= 0.08);
    assert.ok(NM_STAGGER_MAX_DELAY <= 0.3);
  });
});
