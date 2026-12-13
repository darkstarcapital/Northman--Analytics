import test from 'node:test';
import assert from 'node:assert/strict';
import { NorthManAiSqliteStore } from './northmanAiStore.ts';

test('NorthManAiSqliteStore strictly isolates authenticated users and guest sessions', () => {
  const store = new NorthManAiSqliteStore(':memory:');
  const userA = { ownerUid: 'uid-alice-001', guestSessionId: null };
  const userB = { ownerUid: 'uid-bob-002', guestSessionId: null };
  const guest1 = { ownerUid: null, guestSessionId: 'guest-session-111111' };
  const guest2 = { ownerUid: null, guestSessionId: 'guest-session-222222' };

  const convA = store.createOrGetConversation(userA, { title: 'Alice Reliance Research', activeInstruments: ['RELIANCE'] });
  store.appendMessage(userA, convA.id, {
    id: 'm1',
    role: 'user',
    content: 'Analyse Reliance',
    createdAt: new Date().toISOString(),
  });

  const convG1 = store.createOrGetConversation(guest1, { title: 'Guest TCS Analysis', activeInstruments: ['TCS'] });
  store.appendMessage(guest1, convG1.id, {
    id: 'm2',
    role: 'user',
    content: 'Analyse TCS',
    createdAt: new Date().toISOString(),
  });

  // Cross-user and guest-to-user isolation checks
  assert.equal(store.getConversation(userA, convA.id)?.id, convA.id);
  assert.equal(store.getConversation(userB, convA.id), null);
  assert.equal(store.getConversation(guest1, convA.id), null);
  assert.equal(store.deleteConversation(userB, convA.id), false);

  assert.equal(store.getConversation(guest1, convG1.id)?.id, convG1.id);
  assert.equal(store.getConversation(guest2, convG1.id), null);
  assert.equal(store.listConversations(userB).length, 0);
  assert.equal(store.listConversations(guest2).length, 0);

  // Portfolio isolation
  store.saveResearchPortfolio(userA, 'Alice Portfolio', [{ identifier: 'RELIANCE', weightPct: 100 }]);
  assert.equal(store.getResearchPortfolio(userA)?.holdings.length, 1);
  assert.equal(store.getResearchPortfolio(userB), null);
  assert.equal(store.getResearchPortfolio(guest1), null);
});
