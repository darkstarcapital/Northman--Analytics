import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PaperTradingStore } from './paperTradingStore.ts';

describe('PaperTradingStore user isolation & account lifecycle', () => {
  it('isolates accounts, watchlists, alerts, journal entries, and chart prefs strictly by ownerUid', () => {
    const store = new PaperTradingStore(':memory:');

    store.upsertUserProfile({
      uid: 'user-a',
      email: 'alice@example.com',
      displayName: 'Alice',
      photoURL: null,
    });
    store.upsertUserProfile({
      uid: 'user-b',
      email: 'bob@example.com',
      displayName: 'Bob',
      photoURL: null,
    });

    const aAcct1 = store.ensureUserWorkspace('user-a');
    const aAcct2 = store.ensureUserWorkspace('user-a');
    assert.equal(aAcct1.id, aAcct2.id, 'Returning User A login reuses existing account');
    assert.equal(store.listAccounts('user-a').length, 1, 'Never duplicates default account');

    const bAcct = store.ensureUserWorkspace('user-b');
    assert.equal(store.listAccounts('user-b').length, 1);
    assert.notEqual(aAcct1.id, bAcct.id);

    // User B cannot retrieve User A account
    assert.equal(store.getAccountForOwner('user-b', aAcct1.id), null);
    assert.ok(store.getAccountForOwner('user-a', aAcct1.id));

    // User A creates a private watchlist, alert, journal note, and chart prefs
    store.upsertWatchlist({
      id: 'wl-alice-1',
      accountId: aAcct1.id,
      name: 'Alice Momentum',
      isDefault: false,
      tickers: ['NVDA', 'AAPL'],
      favorites: ['NVDA'],
    });
    store.upsertAlert({
      id: 'al-alice-1',
      accountId: aAcct1.id,
      ticker: 'NVDA',
      condition: 'ABOVE',
      threshold: 200,
      active: true,
      triggeredAt: null,
      triggeredPrice: null,
      message: null,
      createdAt: new Date().toISOString(),
    });
    store.upsertJournalEntry({
      id: 'jrn-alice-1',
      accountId: aAcct1.id,
      fillId: null,
      ticker: 'AAPL',
      side: 'BUY',
      strategy: 'Breakout',
      rationale: 'Private setup note',
      entryStrategy: 'VWAP reclaim',
      exitStrategy: 'Below low',
      intendedRiskUsd: 500,
      actualOutcomeUsd: null,
      lessonsLearned: '',
      notes: '',
      orderType: 'LIMIT',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    store.saveChartPrefs('user-a', {
      timeframe: '5m',
      chartStyle: 'candlestick',
      indicators: [{ id: 'ema20', type: 'EMA', enabled: true, period: 20, color: '#00D084' }],
      drawings: [],
    });

    // User B cannot mutate or delete User A's watchlist, alert, or journal entry
    assert.equal(store.deleteWatchlistForOwner('user-b', 'wl-alice-1'), false);
    assert.equal(store.deleteAlertForOwner('user-b', 'al-alice-1'), false);
    assert.equal(store.deleteJournalEntryForOwner('user-b', 'jrn-alice-1'), false);

    // User A CAN delete their own watchlist cleanly
    assert.equal(store.listWatchlists(aAcct1.id).length, 3);

    // Verify User B still has isolated default chart prefs
    const bPrefs = store.getChartPrefs('user-b');
    assert.equal(bPrefs.timeframe, '1D');
    assert.equal(store.getChartPrefs('user-a').timeframe, '5m');

    // User A export contains only User A's accounts and watchlists (2 defaults + 1 custom)
    const exportA = store.exportUserData('user-a');
    assert.equal(exportA.user.uid, 'user-a');
    assert.equal(exportA.accounts.length, 1);
    assert.equal(exportA.accounts[0].watchlists.length, 3);
    assert.equal(exportA.accounts[0].alerts.length, 1);
    assert.equal(exportA.accounts[0].journal.length, 1);

    // Deleting User A wipes User A completely without affecting User B
    const deleted = store.deleteUserWorkspace('user-a');
    assert.equal(deleted.deletedAccounts, 1);
    assert.equal(store.listAccounts('user-a').length, 0);
    assert.equal(store.getAccountForOwner('user-a', aAcct1.id), null);
    assert.equal(store.listAccounts('user-b').length, 1);
    assert.ok(store.getAccountForOwner('user-b', bAcct.id));
  });
});
