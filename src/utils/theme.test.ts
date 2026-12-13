import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getChartThemePalette,
  isValidThemePreference,
  resolveThemePreference,
} from './theme.ts';

test('resolveThemePreference handles dark, light, and system modes deterministically', () => {
  assert.equal(resolveThemePreference('dark', false), 'dark');
  assert.equal(resolveThemePreference('light', true), 'light');
  assert.equal(resolveThemePreference('system', true), 'dark');
  assert.equal(resolveThemePreference('system', false), 'light');
});

test('isValidThemePreference accepts only dark, light, system', () => {
  assert.equal(isValidThemePreference('dark'), true);
  assert.equal(isValidThemePreference('light'), true);
  assert.equal(isValidThemePreference('system'), true);
  assert.equal(isValidThemePreference('sepia'), false);
  assert.equal(isValidThemePreference(null), false);
});

test('getChartThemePalette returns high-contrast distinct surfaces for dark and light themes', () => {
  const light = getChartThemePalette('light');
  const dark = getChartThemePalette('dark');
  assert.equal(light.isDark, false);
  assert.equal(dark.isDark, true);
  assert.notEqual(light.background, dark.background);
  assert.notEqual(light.text, dark.text);
  assert.notEqual(light.grid, dark.grid);
});
