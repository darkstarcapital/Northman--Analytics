import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PRODUCTION_BACKEND_ORIGIN,
  resolveHttpApiUrl,
  resolvePaperWebSocketUrl,
} from './networkUrls.ts';

test('resolveHttpApiUrl keeps relative /api paths on web even when VITE_API_BASE_URL is set', () => {
  assert.equal(
    resolveHttpApiUrl('/api/market-overview', {
      isNative: false,
      apiBaseUrl: DEFAULT_PRODUCTION_BACKEND_ORIGIN,
    }),
    '/api/market-overview'
  );
  assert.equal(
    resolveHttpApiUrl('api/health', {
      isNative: false,
      apiBaseUrl: DEFAULT_PRODUCTION_BACKEND_ORIGIN,
    }),
    '/api/health'
  );
});

test('resolveHttpApiUrl routes native Capacitor /api calls directly to Railway backend', () => {
  assert.equal(
    resolveHttpApiUrl('/api/paper/workspace?accountId=1', {
      isNative: true,
      apiBaseUrl: 'https://northman-analytics-production.up.railway.app/',
    }),
    'https://northman-analytics-production.up.railway.app/api/paper/workspace?accountId=1'
  );
  assert.equal(
    resolveHttpApiUrl('/api/health', {
      isNative: true,
      apiBaseUrl: '',
    }),
    'https://northman-analytics-production.up.railway.app/api/health'
  );
});

test('resolvePaperWebSocketUrl converts HTTPS Railway backend to WSS directly on web and Capacitor', () => {
  assert.equal(
    resolvePaperWebSocketUrl('abc.123+token', {
      isNative: false,
      apiBaseUrl: 'https://northman-analytics-production.up.railway.app',
      locationProtocol: 'https:',
      locationHost: 'www.northmananalytics.in',
      locationHostname: 'www.northmananalytics.in',
    }),
    'wss://northman-analytics-production.up.railway.app/ws/paper?token=abc.123%2Btoken'
  );

  assert.equal(
    resolvePaperWebSocketUrl('cap-token', {
      isNative: true,
      apiBaseUrl: 'https://northman-analytics-production.up.railway.app',
      locationProtocol: 'https:',
      locationHost: 'localhost',
      locationHostname: 'localhost',
    }),
    'wss://northman-analytics-production.up.railway.app/ws/paper?token=cap-token'
  );
});

test('resolvePaperWebSocketUrl falls back cleanly for northmananalytics.in vs local dev', () => {
  assert.equal(
    resolvePaperWebSocketUrl('t1', {
      isNative: false,
      apiBaseUrl: '',
      locationProtocol: 'https:',
      locationHost: 'www.northmananalytics.in',
      locationHostname: 'www.northmananalytics.in',
    }),
    'wss://northman-analytics-production.up.railway.app/ws/paper?token=t1'
  );

  assert.equal(
    resolvePaperWebSocketUrl('t2', {
      isNative: false,
      apiBaseUrl: '',
      locationProtocol: 'http:',
      locationHost: 'localhost:3000',
      locationHostname: 'localhost',
    }),
    'ws://localhost:3000/ws/paper?token=t2'
  );
});
