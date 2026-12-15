import assert from 'node:assert/strict';
import test from 'node:test';
import { isAllowedOrigin, isAllowedWebSocketOrigin } from './originPolicy.ts';

test('isAllowedOrigin permits production domains, Capacitor origins, and same-host Railway origin', () => {
  assert.equal(isAllowedOrigin('https://www.northmananalytics.in', 'northman-analytics-production.up.railway.app', {}), true);
  assert.equal(isAllowedOrigin('https://northmananalytics.in', 'northman-analytics-production.up.railway.app', {}), true);
  assert.equal(isAllowedOrigin('https://localhost', 'northman-analytics-production.up.railway.app', {}), true);
  assert.equal(isAllowedOrigin('capacitor://localhost', 'northman-analytics-production.up.railway.app', {}), true);
  assert.equal(
    isAllowedOrigin(
      'https://northman-analytics-production.up.railway.app',
      'northman-analytics-production.up.railway.app',
      {}
    ),
    true
  );
  assert.equal(isAllowedOrigin('http://localhost:3000', 'localhost:3000', {}), true);
});

test('isAllowedOrigin rejects untrusted external origins and null literal', () => {
  assert.equal(isAllowedOrigin('https://evil.example.com', 'northman-analytics-production.up.railway.app', {}), false);
  assert.equal(isAllowedOrigin('https://fake-northman.vercel.app', 'northman-analytics-production.up.railway.app', {}), false);
  assert.equal(isAllowedOrigin('null', 'northman-analytics-production.up.railway.app', {}), false);
  assert.equal(isAllowedOrigin(undefined, 'northman-analytics-production.up.railway.app', {}), false);
});

test('isAllowedWebSocketOrigin allows absent Origin for non-browser sockets while blocking untrusted Origin headers', () => {
  assert.equal(isAllowedWebSocketOrigin(undefined, 'northman-analytics-production.up.railway.app', {}), true);
  assert.equal(isAllowedWebSocketOrigin('https://www.northmananalytics.in', 'northman-analytics-production.up.railway.app', {}), true);
  assert.equal(isAllowedWebSocketOrigin('https://localhost', 'northman-analytics-production.up.railway.app', {}), true);
  assert.equal(isAllowedWebSocketOrigin('https://attacker.example', 'northman-analytics-production.up.railway.app', {}), false);
});
