import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import type {
  AlertCondition,
  ChartPreferences,
  CorporateActionEvent,
  JournalEntry,
  LedgerEntry,
  PaperAccount,
  PaperFill,
  PaperOrder,
  PaperTaxLot,
  PaperWatchlist,
  PriceAlert,
} from '../../src/types/paper.ts';

const DB_PATH =
  process.env.PAPER_DB_PATH || path.join(os.tmpdir(), 'northman-paper-trading.sqlite');

export const DEFAULT_CHART_PREFS: ChartPreferences = {
  chartStyle: 'candlestick',
  timeframe: '1D',
  indicators: [
    { id: 'sma-20', type: 'SMA', enabled: true, period: 20, color: '#3185FF' },
    { id: 'ema-50', type: 'EMA', enabled: false, period: 50, color: '#F5B942' },
    { id: 'vwap', type: 'VWAP', enabled: false, period: 14, color: '#A855F7' },
    { id: 'bollinger', type: 'BOLLINGER', enabled: false, period: 20, stdDev: 2, color: '#38BDF8' },
    { id: 'volume', type: 'VOLUME', enabled: true, period: 1, color: '#00D084' },
    { id: 'rsi', type: 'RSI', enabled: false, period: 14, color: '#F5B942' },
    { id: 'macd', type: 'MACD', enabled: false, period: 12, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, color: '#00D084' },
    { id: 'atr', type: 'ATR', enabled: false, period: 14, color: '#FF4567' },
  ],
  drawings: [],
};

export interface StoredUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  createdAt: string;
  updatedAt: string;
}

export class PaperTradingStore {
  private db: DatabaseSync;

  constructor(dbPath = DB_PATH) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS user_profiles (
        uid TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        display_name TEXT NOT NULL,
        photo_url TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        owner_uid TEXT NOT NULL DEFAULT '__legacy__',
        name TEXT NOT NULL,
        account_type TEXT NOT NULL,
        initial_capital REAL NOT NULL,
        cash_balance REAL NOT NULL,
        short_proceeds REAL NOT NULL,
        short_selling_enabled INTEGER NOT NULL,
        extended_hours_enabled INTEGER NOT NULL,
        fractional_enabled INTEGER NOT NULL,
        slippage_bps_base REAL NOT NULL,
        borrow_rate_annual REAL NOT NULL,
        initial_margin_ratio REAL NOT NULL,
        maintenance_margin_ratio REAL NOT NULL,
        reset_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        ticker TEXT NOT NULL,
        side TEXT NOT NULL,
        order_type TEXT NOT NULL,
        quantity REAL NOT NULL,
        filled_quantity REAL NOT NULL,
        remaining_quantity REAL NOT NULL,
        avg_fill_price REAL,
        limit_price REAL,
        stop_price REAL,
        trail_amount REAL,
        trail_percent REAL,
        trail_anchor_price REAL,
        take_profit_price REAL,
        stop_loss_price REAL,
        parent_order_id TEXT,
        oco_group_id TEXT,
        time_in_force TEXT NOT NULL,
        extended_hours INTEGER NOT NULL,
        status TEXT NOT NULL,
        reject_reason TEXT,
        execution_notes TEXT,
        submitted_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        filled_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_orders_acct_status ON orders(account_id, status);

      CREATE TABLE IF NOT EXISTS fills (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        account_id TEXT NOT NULL,
        ticker TEXT NOT NULL,
        side TEXT NOT NULL,
        quantity REAL NOT NULL,
        price REAL NOT NULL,
        reference_bid REAL,
        reference_ask REAL,
        slippage_bps REAL NOT NULL,
        spread_cost REAL NOT NULL,
        realised_pnl REAL,
        feed_source TEXT NOT NULL,
        execution_mode TEXT NOT NULL,
        notes TEXT NOT NULL,
        executed_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_fills_acct_time ON fills(account_id, executed_at DESC);

      CREATE TABLE IF NOT EXISTS lots (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        ticker TEXT NOT NULL,
        side TEXT NOT NULL,
        quantity_open REAL NOT NULL,
        entry_price REAL NOT NULL,
        stop_loss_price REAL,
        take_profit_price REAL,
        opened_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_lots_acct ON lots(account_id, ticker);

      CREATE TABLE IF NOT EXISTS ledger (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        type TEXT NOT NULL,
        ticker TEXT,
        amount_cash REAL NOT NULL,
        balance_after REAL NOT NULL,
        description TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_ledger_acct ON ledger(account_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS equity_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id TEXT NOT NULL,
        time TEXT NOT NULL,
        equity REAL NOT NULL,
        cash REAL NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_eq_acct ON equity_history(account_id, id ASC);

      CREATE TABLE IF NOT EXISTS corporate_actions (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        ticker TEXT NOT NULL,
        action_type TEXT NOT NULL,
        ex_date TEXT NOT NULL,
        pay_date TEXT,
        ratio_or_amount REAL NOT NULL,
        cash_credit REAL NOT NULL,
        shares_delta REAL NOT NULL,
        description TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS journal (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        fill_id TEXT,
        ticker TEXT NOT NULL,
        side TEXT,
        strategy TEXT NOT NULL,
        rationale TEXT NOT NULL,
        entry_strategy TEXT NOT NULL,
        exit_strategy TEXT NOT NULL,
        intended_risk_usd REAL,
        actual_outcome_usd REAL,
        lessons_learned TEXT NOT NULL,
        notes TEXT NOT NULL,
        order_type TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS watchlists (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        name TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        tickers_json TEXT NOT NULL,
        favorites_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS alerts (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        ticker TEXT NOT NULL,
        condition TEXT NOT NULL,
        threshold REAL NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        triggered_at TEXT,
        triggered_price REAL,
        message TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS chart_prefs (
        id TEXT PRIMARY KEY,
        owner_uid TEXT NOT NULL DEFAULT '__legacy__',
        prefs_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    // Migrate pre-existing SQLite databases cleanly without destroying historical records
    const acctCols = this.db.prepare(`PRAGMA table_info(accounts)`).all() as Array<{ name: string }>;
    if (!acctCols.some((c) => c.name === 'owner_uid')) {
      this.db.exec(`ALTER TABLE accounts ADD COLUMN owner_uid TEXT NOT NULL DEFAULT '__legacy__';`);
    }
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_accounts_owner ON accounts(owner_uid);`);

    const prefsCols = this.db.prepare(`PRAGMA table_info(chart_prefs)`).all() as Array<{ name: string }>;
    if (!prefsCols.some((c) => c.name === 'owner_uid')) {
      this.db.exec(`ALTER TABLE chart_prefs ADD COLUMN owner_uid TEXT NOT NULL DEFAULT '__legacy__';`);
    }
  }

  runTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  }

  upsertUserProfile(user: {
    uid: string;
    email: string;
    displayName: string;
    photoURL: string | null;
  }): StoredUserProfile {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO user_profiles (uid, email, display_name, photo_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(uid) DO UPDATE SET
           email = excluded.email,
           display_name = excluded.display_name,
           photo_url = excluded.photo_url,
           updated_at = excluded.updated_at`
      )
      .run(user.uid, user.email, user.displayName, user.photoURL, now, now);

    const row = this.db
      .prepare('SELECT * FROM user_profiles WHERE uid = ?')
      .get(user.uid) as Record<string, unknown>;
    return {
      uid: String(row.uid),
      email: String(row.email),
      displayName: String(row.display_name),
      photoURL: row.photo_url ? String(row.photo_url) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  /**
   * Ensures a signed-in user has one starter Paper Trading account + default watchlists.
   * Safe on repeated logins: never duplicates starter accounts once created.
   */
  ensureUserWorkspace(ownerUid: string): PaperAccount {
    const existing = this.listAccounts(ownerUid);
    if (existing.length > 0) return existing[0];

    const now = new Date().toISOString();
    const accountId = `acct-${crypto.randomUUID().slice(0, 12)}`;
    this.runTransaction(() => {
      // Double-check inside write transaction to avoid race condition on concurrent mounts
      const countRow = this.db
        .prepare('SELECT COUNT(*) as cnt FROM accounts WHERE owner_uid = ?')
        .get(ownerUid) as { cnt: number };
      if (countRow.cnt > 0) return;

      this.db
        .prepare(
          `INSERT INTO accounts (
            id, owner_uid, name, account_type, initial_capital, cash_balance, short_proceeds,
            short_selling_enabled, extended_hours_enabled, fractional_enabled,
            slippage_bps_base, borrow_rate_annual, initial_margin_ratio,
            maintenance_margin_ratio, reset_count, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          accountId,
          ownerUid,
          'Core US Margin Simulator',
          'MARGIN',
          100_000,
          100_000,
          0,
          1,
          1,
          1,
          2.0,
          0.035,
          0.5,
          0.25,
          0,
          now,
          now
        );

      this.db
        .prepare(
          `INSERT INTO ledger (id, account_id, type, ticker, amount_cash, balance_after, description, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `ldg-${crypto.randomUUID().slice(0, 8)}`,
          accountId,
          'ACCOUNT_INIT',
          null,
          100_000,
          100_000,
          'Initialized Core US Margin Simulator with $100,000.00 virtual USD',
          now
        );

      this.db
        .prepare(`INSERT INTO equity_history (account_id, time, equity, cash) VALUES (?, ?, ?, ?)`)
        .run(accountId, now, 100_000, 100_000);

      this.db
        .prepare(
          `INSERT INTO watchlists (id, account_id, name, is_default, tickers_json, favorites_json)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          `wl-${crypto.randomUUID().slice(0, 8)}`,
          accountId,
          'US Core Leaders',
          1,
          JSON.stringify(['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'TSLA', 'JPM', 'SPY', 'QQQ']),
          JSON.stringify(['AAPL', 'NVDA', 'SPY'])
        );

      this.db
        .prepare(
          `INSERT INTO watchlists (id, account_id, name, is_default, tickers_json, favorites_json)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          `wl-${crypto.randomUUID().slice(0, 8)}`,
          accountId,
          'Semiconductors & Macro ETFs',
          0,
          JSON.stringify(['NVDA', 'AMD', 'AVGO', 'TSM', 'ASML', 'SMH', 'QQQ', 'IWM', 'GLD', 'TLT']),
          JSON.stringify(['NVDA', 'SMH'])
        );
    });

    return this.listAccounts(ownerUid)[0];
  }

  private mapAccountRow(r: Record<string, unknown>): PaperAccount {
    return {
      id: String(r.id),
      name: String(r.name),
      accountType: r.account_type as PaperAccount['accountType'],
      initialCapital: Number(r.initial_capital),
      cashBalance: Number(r.cash_balance),
      shortProceeds: Number(r.short_proceeds),
      shortSellingEnabled: Boolean(r.short_selling_enabled),
      extendedHoursEnabled: Boolean(r.extended_hours_enabled),
      fractionalEnabled: Boolean(r.fractional_enabled),
      slippageBpsBase: Number(r.slippage_bps_base),
      borrowRateAnnual: Number(r.borrow_rate_annual),
      initialMarginRatio: Number(r.initial_margin_ratio),
      maintenanceMarginRatio: Number(r.maintenance_margin_ratio),
      resetCount: Number(r.reset_count),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  listAccounts(ownerUid: string): PaperAccount[] {
    const rows = this.db
      .prepare('SELECT * FROM accounts WHERE owner_uid = ? ORDER BY created_at ASC')
      .all(ownerUid) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapAccountRow(r));
  }

  getAccountOwnerUid(accountId: string): string | null {
    const row = this.db
      .prepare('SELECT owner_uid FROM accounts WHERE id = ?')
      .get(accountId) as { owner_uid?: string } | undefined;
    return row?.owner_uid ?? null;
  }

  getAccount(accountId: string): PaperAccount | null {
    const row = this.db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapAccountRow(row) : null;
  }

  /**
   * Strict owner-checked account lookup.
   * When `accountId` is supplied explicitly and does not belong to `ownerUid`, returns null (denying cross-user access).
   * When `accountId` is omitted, ensures the user has a starter workspace and returns their primary account.
   */
  getAccountForOwner(ownerUid: string, accountId?: string | null): PaperAccount | null {
    if (accountId) {
      const row = this.db
        .prepare('SELECT * FROM accounts WHERE id = ? AND owner_uid = ?')
        .get(accountId, ownerUid) as Record<string, unknown> | undefined;
      return row ? this.mapAccountRow(row) : null;
    }
    return this.ensureUserWorkspace(ownerUid);
  }

  createAccount(
    ownerUid: string,
    params: {
      name: string;
      accountType: PaperAccount['accountType'];
      initialCapital: number;
    }
  ): PaperAccount {
    const now = new Date().toISOString();
    const id = `acct-${crypto.randomUUID().slice(0, 12)}`;
    const isMargin = params.accountType === 'MARGIN';
    this.runTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO accounts (
            id, owner_uid, name, account_type, initial_capital, cash_balance, short_proceeds,
            short_selling_enabled, extended_hours_enabled, fractional_enabled,
            slippage_bps_base, borrow_rate_annual, initial_margin_ratio,
            maintenance_margin_ratio, reset_count, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          ownerUid,
          params.name.trim() || 'Virtual US Portfolio',
          params.accountType,
          params.initialCapital,
          params.initialCapital,
          0,
          isMargin ? 1 : 0,
          1,
          1,
          2.0,
          0.035,
          isMargin ? 0.5 : 1.0,
          isMargin ? 0.25 : 0.0,
          0,
          now,
          now
        );

      this.insertLedger({
        id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
        accountId: id,
        type: 'ACCOUNT_INIT',
        ticker: null,
        amountCash: params.initialCapital,
        balanceAfter: params.initialCapital,
        description: `Created ${params.accountType} paper account with $${params.initialCapital.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
        createdAt: now,
      });

      this.insertEquitySnapshot(id, now, params.initialCapital, params.initialCapital);

      this.db
        .prepare(
          `INSERT INTO watchlists (id, account_id, name, is_default, tickers_json, favorites_json)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          `wl-${crypto.randomUUID().slice(0, 8)}`,
          id,
          'Primary Watchlist',
          1,
          JSON.stringify(['AAPL', 'MSFT', 'NVDA', 'AMZN', 'SPY', 'QQQ']),
          JSON.stringify(['AAPL', 'NVDA'])
        );
    });
    return this.getAccountForOwner(ownerUid, id)!;
  }

  updateAccountSettings(
    ownerUid: string,
    accountId: string,
    patch: Partial<
      Pick<
        PaperAccount,
        | 'name'
        | 'accountType'
        | 'shortSellingEnabled'
        | 'extendedHoursEnabled'
        | 'fractionalEnabled'
        | 'slippageBpsBase'
        | 'borrowRateAnnual'
        | 'initialMarginRatio'
        | 'maintenanceMarginRatio'
      >
    >
  ): PaperAccount | null {
    const existing = this.getAccountForOwner(ownerUid, accountId);
    if (!existing) return null;
    const nextType = patch.accountType ?? existing.accountType;
    const isMargin = nextType === 'MARGIN';
    const nextShort = isMargin
      ? patch.shortSellingEnabled ?? existing.shortSellingEnabled
      : false;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE accounts SET
          name = ?, account_type = ?, short_selling_enabled = ?,
          extended_hours_enabled = ?, fractional_enabled = ?,
          slippage_bps_base = ?, borrow_rate_annual = ?,
          initial_margin_ratio = ?, maintenance_margin_ratio = ?, updated_at = ?
        WHERE id = ? AND owner_uid = ?`
      )
      .run(
        patch.name ?? existing.name,
        nextType,
        nextShort ? 1 : 0,
        (patch.extendedHoursEnabled ?? existing.extendedHoursEnabled) ? 1 : 0,
        (patch.fractionalEnabled ?? existing.fractionalEnabled) ? 1 : 0,
        patch.slippageBpsBase ?? existing.slippageBpsBase,
        patch.borrowRateAnnual ?? existing.borrowRateAnnual,
        isMargin ? patch.initialMarginRatio ?? existing.initialMarginRatio : 1.0,
        isMargin ? patch.maintenanceMarginRatio ?? existing.maintenanceMarginRatio : 0.0,
        now,
        existing.id,
        ownerUid
      );

    return this.getAccountForOwner(ownerUid, existing.id);
  }

  updateAccountBalances(
    accountId: string,
    cashBalance: number,
    shortProceeds: number,
    resetCount?: number,
    initialCapital?: number
  ) {
    const now = new Date().toISOString();
    if (typeof resetCount === 'number' && typeof initialCapital === 'number') {
      this.db
        .prepare(
          `UPDATE accounts SET cash_balance = ?, short_proceeds = ?, reset_count = ?, initial_capital = ?, updated_at = ? WHERE id = ?`
        )
        .run(cashBalance, shortProceeds, resetCount, initialCapital, now, accountId);
    } else {
      this.db
        .prepare(`UPDATE accounts SET cash_balance = ?, short_proceeds = ?, updated_at = ? WHERE id = ?`)
        .run(cashBalance, shortProceeds, now, accountId);
    }
  }

  private mapOrderRow(r: Record<string, unknown>): PaperOrder {
    return {
      id: String(r.id),
      accountId: String(r.account_id),
      ticker: String(r.ticker),
      side: r.side as PaperOrder['side'],
      orderType: r.order_type as PaperOrder['orderType'],
      quantity: Number(r.quantity),
      filledQuantity: Number(r.filled_quantity),
      remainingQuantity: Number(r.remaining_quantity),
      avgFillPrice: r.avg_fill_price !== null ? Number(r.avg_fill_price) : null,
      limitPrice: r.limit_price !== null ? Number(r.limit_price) : null,
      stopPrice: r.stop_price !== null ? Number(r.stop_price) : null,
      trailAmount: r.trail_amount !== null ? Number(r.trail_amount) : null,
      trailPercent: r.trail_percent !== null ? Number(r.trail_percent) : null,
      trailAnchorPrice: r.trail_anchor_price !== null ? Number(r.trail_anchor_price) : null,
      takeProfitPrice: r.take_profit_price !== null ? Number(r.take_profit_price) : null,
      stopLossPrice: r.stop_loss_price !== null ? Number(r.stop_loss_price) : null,
      parentOrderId: r.parent_order_id ? String(r.parent_order_id) : null,
      ocoGroupId: r.oco_group_id ? String(r.oco_group_id) : null,
      timeInForce: r.time_in_force as PaperOrder['timeInForce'],
      extendedHours: Boolean(r.extended_hours),
      status: r.status as PaperOrder['status'],
      rejectReason: r.reject_reason ? String(r.reject_reason) : null,
      executionNotes: r.execution_notes ? String(r.execution_notes) : null,
      submittedAt: String(r.submitted_at),
      updatedAt: String(r.updated_at),
      filledAt: r.filled_at ? String(r.filled_at) : null,
    };
  }

  listOrders(accountId: string): PaperOrder[] {
    const rows = this.db
      .prepare('SELECT * FROM orders WHERE account_id = ? ORDER BY submitted_at DESC')
      .all(accountId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapOrderRow(r));
  }

  listWorkingOrdersAllAccounts(): PaperOrder[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM orders WHERE status IN ('PENDING', 'ACCEPTED', 'PARTIALLY_FILLED') ORDER BY submitted_at ASC`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapOrderRow(r));
  }

  getOrder(orderId: string): PaperOrder | null {
    const row = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapOrderRow(row) : null;
  }

  upsertOrder(order: PaperOrder) {
    this.db
      .prepare(
        `INSERT INTO orders (
          id, account_id, ticker, side, order_type, quantity, filled_quantity,
          remaining_quantity, avg_fill_price, limit_price, stop_price,
          trail_amount, trail_percent, trail_anchor_price, take_profit_price,
          stop_loss_price, parent_order_id, oco_group_id, time_in_force,
          extended_hours, status, reject_reason, execution_notes,
          submitted_at, updated_at, filled_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          order_type = excluded.order_type,
          filled_quantity = excluded.filled_quantity,
          remaining_quantity = excluded.remaining_quantity,
          avg_fill_price = excluded.avg_fill_price,
          limit_price = excluded.limit_price,
          stop_price = excluded.stop_price,
          trail_anchor_price = excluded.trail_anchor_price,
          status = excluded.status,
          reject_reason = excluded.reject_reason,
          execution_notes = excluded.execution_notes,
          updated_at = excluded.updated_at,
          filled_at = excluded.filled_at`
      )
      .run(
        order.id,
        order.accountId,
        order.ticker,
        order.side,
        order.orderType,
        order.quantity,
        order.filledQuantity,
        order.remainingQuantity,
        order.avgFillPrice,
        order.limitPrice,
        order.stopPrice,
        order.trailAmount,
        order.trailPercent,
        order.trailAnchorPrice,
        order.takeProfitPrice,
        order.stopLossPrice,
        order.parentOrderId,
        order.ocoGroupId,
        order.timeInForce,
        order.extendedHours ? 1 : 0,
        order.status,
        order.rejectReason,
        order.executionNotes,
        order.submittedAt,
        order.updatedAt,
        order.filledAt
      );
  }

  listFills(accountId: string): PaperFill[] {
    const rows = this.db
      .prepare('SELECT * FROM fills WHERE account_id = ? ORDER BY executed_at DESC')
      .all(accountId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      orderId: String(r.order_id),
      accountId: String(r.account_id),
      ticker: String(r.ticker),
      side: r.side as PaperFill['side'],
      quantity: Number(r.quantity),
      price: Number(r.price),
      referenceBid: r.reference_bid !== null ? Number(r.reference_bid) : null,
      referenceAsk: r.reference_ask !== null ? Number(r.reference_ask) : null,
      slippageBps: Number(r.slippage_bps),
      spreadCost: Number(r.spread_cost),
      realisedPnl: r.realised_pnl !== null ? Number(r.realised_pnl) : null,
      feedSource: String(r.feed_source),
      executionMode: r.execution_mode as PaperFill['executionMode'],
      notes: String(r.notes),
      executedAt: String(r.executed_at),
    }));
  }

  insertFill(fill: PaperFill) {
    this.db
      .prepare(
        `INSERT INTO fills (
          id, order_id, account_id, ticker, side, quantity, price,
          reference_bid, reference_ask, slippage_bps, spread_cost, realised_pnl,
          feed_source, execution_mode, notes, executed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        fill.id,
        fill.orderId,
        fill.accountId,
        fill.ticker,
        fill.side,
        fill.quantity,
        fill.price,
        fill.referenceBid,
        fill.referenceAsk,
        fill.slippageBps,
        fill.spreadCost,
        fill.realisedPnl,
        fill.feedSource,
        fill.executionMode,
        fill.notes,
        fill.executedAt
      );
  }

  listLots(accountId: string): PaperTaxLot[] {
    const rows = this.db
      .prepare('SELECT * FROM lots WHERE account_id = ? ORDER BY opened_at ASC')
      .all(accountId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      accountId: String(r.account_id),
      ticker: String(r.ticker),
      side: r.side as PaperTaxLot['side'],
      quantityOpen: Number(r.quantity_open),
      entryPrice: Number(r.entry_price),
      stopLossPrice: r.stop_loss_price !== null ? Number(r.stop_loss_price) : null,
      takeProfitPrice: r.take_profit_price !== null ? Number(r.take_profit_price) : null,
      openedAt: String(r.opened_at),
    }));
  }

  replaceAccountLots(accountId: string, lots: PaperTaxLot[]) {
    this.db.prepare('DELETE FROM lots WHERE account_id = ?').run(accountId);
    const stmt = this.db.prepare(
      `INSERT INTO lots (id, account_id, ticker, side, quantity_open, entry_price, stop_loss_price, take_profit_price, opened_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const l of lots) {
      stmt.run(
        l.id,
        accountId,
        l.ticker,
        l.side,
        l.quantityOpen,
        l.entryPrice,
        l.stopLossPrice,
        l.takeProfitPrice,
        l.openedAt
      );
    }
  }

  listLedger(accountId: string): LedgerEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM ledger WHERE account_id = ? ORDER BY created_at DESC LIMIT 200')
      .all(accountId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      accountId: String(r.account_id),
      type: r.type as LedgerEntry['type'],
      ticker: r.ticker ? String(r.ticker) : null,
      amountCash: Number(r.amount_cash),
      balanceAfter: Number(r.balance_after),
      description: String(r.description),
      createdAt: String(r.created_at),
    }));
  }

  insertLedger(entry: LedgerEntry) {
    this.db
      .prepare(
        `INSERT INTO ledger (id, account_id, type, ticker, amount_cash, balance_after, description, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.id,
        entry.accountId,
        entry.type,
        entry.ticker,
        entry.amountCash,
        entry.balanceAfter,
        entry.description,
        entry.createdAt
      );
  }

  listEquityHistory(accountId: string): Array<{ time: string; equity: number; cash: number }> {
    const rows = this.db
      .prepare('SELECT time, equity, cash FROM equity_history WHERE account_id = ? ORDER BY id ASC LIMIT 500')
      .all(accountId) as Array<{ time: string; equity: number; cash: number }>;
    return rows;
  }

  insertEquitySnapshot(accountId: string, time: string, equity: number, cash: number) {
    this.db
      .prepare('INSERT INTO equity_history (account_id, time, equity, cash) VALUES (?, ?, ?, ?)')
      .run(accountId, time, equity, cash);
  }

  clearEquityHistory(accountId: string) {
    this.db.prepare('DELETE FROM equity_history WHERE account_id = ?').run(accountId);
  }

  listCorporateActions(accountId: string): CorporateActionEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM corporate_actions WHERE account_id = ? ORDER BY applied_at DESC')
      .all(accountId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      accountId: String(r.account_id),
      ticker: String(r.ticker),
      actionType: r.action_type as CorporateActionEvent['actionType'],
      exDate: String(r.ex_date),
      payDate: r.pay_date ? String(r.pay_date) : null,
      ratioOrAmount: Number(r.ratio_or_amount),
      cashCredit: Number(r.cash_credit),
      sharesDelta: Number(r.shares_delta),
      description: String(r.description),
      appliedAt: String(r.applied_at),
    }));
  }

  hasCorporateAction(accountId: string, ticker: string, actionType: string, exDate: string): boolean {
    const row = this.db
      .prepare(
        'SELECT 1 FROM corporate_actions WHERE account_id = ? AND ticker = ? AND action_type = ? AND ex_date = ?'
      )
      .get(accountId, ticker, actionType, exDate);
    return Boolean(row);
  }

  insertCorporateAction(ev: CorporateActionEvent) {
    this.db
      .prepare(
        `INSERT INTO corporate_actions (
          id, account_id, ticker, action_type, ex_date, pay_date,
          ratio_or_amount, cash_credit, shares_delta, description, applied_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        ev.id,
        ev.accountId,
        ev.ticker,
        ev.actionType,
        ev.exDate,
        ev.payDate,
        ev.ratioOrAmount,
        ev.cashCredit,
        ev.sharesDelta,
        ev.description,
        ev.appliedAt
      );
  }

  listJournal(accountId: string): JournalEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM journal WHERE account_id = ? ORDER BY created_at DESC')
      .all(accountId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      accountId: String(r.account_id),
      fillId: r.fill_id ? String(r.fill_id) : null,
      ticker: String(r.ticker),
      side: r.side ? (r.side as JournalEntry['side']) : null,
      strategy: String(r.strategy),
      rationale: String(r.rationale),
      entryStrategy: String(r.entry_strategy),
      exitStrategy: String(r.exit_strategy),
      intendedRiskUsd: r.intended_risk_usd !== null ? Number(r.intended_risk_usd) : null,
      actualOutcomeUsd: r.actual_outcome_usd !== null ? Number(r.actual_outcome_usd) : null,
      lessonsLearned: String(r.lessons_learned),
      notes: String(r.notes),
      orderType: r.order_type ? (r.order_type as JournalEntry['orderType']) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  upsertJournalEntry(entry: JournalEntry): JournalEntry {
    this.db
      .prepare(
        `INSERT INTO journal (
          id, account_id, fill_id, ticker, side, strategy, rationale,
          entry_strategy, exit_strategy, intended_risk_usd, actual_outcome_usd,
          lessons_learned, notes, order_type, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          fill_id = excluded.fill_id,
          ticker = excluded.ticker,
          side = excluded.side,
          strategy = excluded.strategy,
          rationale = excluded.rationale,
          entry_strategy = excluded.entry_strategy,
          exit_strategy = excluded.exit_strategy,
          intended_risk_usd = excluded.intended_risk_usd,
          actual_outcome_usd = excluded.actual_outcome_usd,
          lessons_learned = excluded.lessons_learned,
          notes = excluded.notes,
          order_type = excluded.order_type,
          updated_at = excluded.updated_at`
      )
      .run(
        entry.id,
        entry.accountId,
        entry.fillId,
        entry.ticker,
        entry.side,
        entry.strategy,
        entry.rationale,
        entry.entryStrategy,
        entry.exitStrategy,
        entry.intendedRiskUsd,
        entry.actualOutcomeUsd,
        entry.lessonsLearned,
        entry.notes,
        entry.orderType,
        entry.createdAt,
        entry.updatedAt
      );
    return entry;
  }

  deleteJournalEntryForOwner(ownerUid: string, id: string): boolean {
    const info = this.db
      .prepare(
        `DELETE FROM journal
         WHERE id = ? AND account_id IN (SELECT id FROM accounts WHERE owner_uid = ?)`
      )
      .run(id, ownerUid);
    return Number(info.changes) > 0;
  }

  listWatchlists(accountId: string): PaperWatchlist[] {
    const rows = this.db
      .prepare('SELECT * FROM watchlists WHERE account_id = ? ORDER BY is_default DESC, name ASC')
      .all(accountId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      accountId: String(r.account_id),
      name: String(r.name),
      isDefault: Boolean(r.is_default),
      tickers: JSON.parse(String(r.tickers_json)) as string[],
      favorites: JSON.parse(String(r.favorites_json)) as string[],
    }));
  }

  upsertWatchlist(wl: PaperWatchlist) {
    this.db
      .prepare(
        `INSERT INTO watchlists (id, account_id, name, is_default, tickers_json, favorites_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           is_default = excluded.is_default,
           tickers_json = excluded.tickers_json,
           favorites_json = excluded.favorites_json`
      )
      .run(
        wl.id,
        wl.accountId,
        wl.name,
        wl.isDefault ? 1 : 0,
        JSON.stringify(wl.tickers),
        JSON.stringify(wl.favorites)
      );
  }

  deleteWatchlistForOwner(ownerUid: string, id: string): boolean {
    const info = this.db
      .prepare(
        `DELETE FROM watchlists
         WHERE id = ? AND is_default = 0 AND account_id IN (SELECT id FROM accounts WHERE owner_uid = ?)`
      )
      .run(id, ownerUid);
    return Number(info.changes) > 0;
  }

  listAlerts(accountId?: string): PriceAlert[] {
    const rows = accountId
      ? (this.db
          .prepare('SELECT * FROM alerts WHERE account_id = ? ORDER BY created_at DESC')
          .all(accountId) as Array<Record<string, unknown>>)
      : (this.db.prepare('SELECT * FROM alerts WHERE active = 1').all() as Array<
          Record<string, unknown>
        >);
    return rows.map((r) => ({
      id: String(r.id),
      accountId: String(r.account_id),
      ticker: String(r.ticker),
      condition: r.condition as AlertCondition,
      threshold: Number(r.threshold),
      active: Boolean(r.active),
      triggeredAt: r.triggered_at ? String(r.triggered_at) : null,
      triggeredPrice: r.triggered_price !== null ? Number(r.triggered_price) : null,
      message: r.message ? String(r.message) : null,
      createdAt: String(r.created_at),
    }));
  }

  upsertAlert(alert: PriceAlert) {
    this.db
      .prepare(
        `INSERT INTO alerts (
          id, account_id, ticker, condition, threshold, active,
          triggered_at, triggered_price, message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          active = excluded.active,
          triggered_at = excluded.triggered_at,
          triggered_price = excluded.triggered_price,
          message = excluded.message`
      )
      .run(
        alert.id,
        alert.accountId,
        alert.ticker,
        alert.condition,
        alert.threshold,
        alert.active ? 1 : 0,
        alert.triggeredAt,
        alert.triggeredPrice,
        alert.message,
        alert.createdAt
      );
  }

  deleteAlertForOwner(ownerUid: string, id: string): boolean {
    const info = this.db
      .prepare(
        `DELETE FROM alerts
         WHERE id = ? AND account_id IN (SELECT id FROM accounts WHERE owner_uid = ?)`
      )
      .run(id, ownerUid);
    return Number(info.changes) > 0;
  }

  getChartPrefs(ownerUid: string): ChartPreferences {
    const key = `prefs-${ownerUid}`;
    const row = this.db
      .prepare('SELECT prefs_json FROM chart_prefs WHERE id = ? AND owner_uid = ?')
      .get(key, ownerUid) as { prefs_json: string } | undefined;
    if (!row) return DEFAULT_CHART_PREFS;
    try {
      return JSON.parse(row.prefs_json) as ChartPreferences;
    } catch {
      return DEFAULT_CHART_PREFS;
    }
  }

  saveChartPrefs(ownerUid: string, prefs: ChartPreferences): ChartPreferences {
    const now = new Date().toISOString();
    const key = `prefs-${ownerUid}`;
    this.db
      .prepare(
        `INSERT INTO chart_prefs (id, owner_uid, prefs_json, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           owner_uid = excluded.owner_uid,
           prefs_json = excluded.prefs_json,
           updated_at = excluded.updated_at`
      )
      .run(key, ownerUid, JSON.stringify(prefs), now);
    return prefs;
  }

  exportUserData(ownerUid: string) {
    const profileRow = this.db
      .prepare('SELECT * FROM user_profiles WHERE uid = ?')
      .get(ownerUid) as Record<string, unknown> | undefined;
    const accounts = this.listAccounts(ownerUid);
    const bundledAccounts = accounts.map((acct) => ({
      account: acct,
      orders: this.listOrders(acct.id),
      fills: this.listFills(acct.id),
      lots: this.listLots(acct.id),
      ledger: this.listLedger(acct.id),
      equityHistory: this.listEquityHistory(acct.id),
      corporateActions: this.listCorporateActions(acct.id),
      journal: this.listJournal(acct.id),
      watchlists: this.listWatchlists(acct.id),
      alerts: this.listAlerts(acct.id),
    }));
    return {
      exportedAt: new Date().toISOString(),
      platform: 'NorthMan Paper Trading (Simulated US Equities)',
      user: profileRow
        ? {
            uid: String(profileRow.uid),
            email: String(profileRow.email),
            displayName: String(profileRow.display_name),
            createdAt: String(profileRow.created_at),
          }
        : { uid: ownerUid },
      chartPreferences: this.getChartPrefs(ownerUid),
      accounts: bundledAccounts,
    };
  }

  deleteUserWorkspace(ownerUid: string): { deletedAccounts: number } {
    const accounts = this.listAccounts(ownerUid);
    this.runTransaction(() => {
      for (const acct of accounts) {
        this.db.prepare('DELETE FROM fills WHERE account_id = ?').run(acct.id);
        this.db.prepare('DELETE FROM orders WHERE account_id = ?').run(acct.id);
        this.db.prepare('DELETE FROM lots WHERE account_id = ?').run(acct.id);
        this.db.prepare('DELETE FROM ledger WHERE account_id = ?').run(acct.id);
        this.db.prepare('DELETE FROM equity_history WHERE account_id = ?').run(acct.id);
        this.db.prepare('DELETE FROM corporate_actions WHERE account_id = ?').run(acct.id);
        this.db.prepare('DELETE FROM journal WHERE account_id = ?').run(acct.id);
        this.db.prepare('DELETE FROM watchlists WHERE account_id = ?').run(acct.id);
        this.db.prepare('DELETE FROM alerts WHERE account_id = ?').run(acct.id);
      }
      this.db.prepare('DELETE FROM accounts WHERE owner_uid = ?').run(ownerUid);
      this.db.prepare('DELETE FROM chart_prefs WHERE owner_uid = ?').run(ownerUid);
      this.db.prepare('DELETE FROM user_profiles WHERE uid = ?').run(ownerUid);
    });
    return { deletedAccounts: accounts.length };
  }
}

export const paperTradingStore = new PaperTradingStore();
