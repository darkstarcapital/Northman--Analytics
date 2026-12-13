import crypto from 'crypto';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AiChatMessage,
  AiConversationDetail,
  AiConversationSummary,
  ResearchPortfolioHoldingInput,
} from '../../src/types/northmanAi.ts';

const NORTHMAN_AI_DB_PATH =
  process.env.NORTHMAN_AI_DB_PATH || path.join(os.tmpdir(), 'northman-ai.sqlite');

export interface CallerIdentity {
  ownerUid: string | null;
  guestSessionId: string | null;
}

export function isValidGuestSessionId(raw: unknown): raw is string {
  return (
    typeof raw === 'string' &&
    /^[a-zA-Z0-9_-]{12,64}$/.test(raw.trim())
  );
}

export class NorthManAiSqliteStore {
  private db: DatabaseSync;
  private rateBuckets = new Map<string, number[]>();

  constructor(dbPath = NORTHMAN_AI_DB_PATH) {
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ai_conversations (
        id TEXT PRIMARY KEY,
        owner_uid TEXT,
        guest_session_id TEXT,
        title TEXT NOT NULL,
        active_instruments_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_ai_conv_owner ON ai_conversations(owner_uid, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_conv_guest ON ai_conversations(guest_session_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS ai_messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_ai_msg_conv ON ai_messages(conversation_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS ai_research_portfolios (
        id TEXT PRIMARY KEY,
        owner_uid TEXT,
        guest_session_id TEXT,
        name TEXT NOT NULL,
        holdings_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  checkRateLimit(key: string, maxRequests = 30, windowMs = 5 * 60 * 1000): {
    allowed: boolean;
    retryAfterSec: number;
  } {
    const now = Date.now();
    const prev = this.rateBuckets.get(key) ?? [];
    const active = prev.filter((ts) => now - ts < windowMs);
    if (active.length >= maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      this.rateBuckets.set(key, active);
      return { allowed: false, retryAfterSec };
    }
    active.push(now);
    this.rateBuckets.set(key, active);
    return { allowed: true, retryAfterSec: 0 };
  }

  private canAccessRow(
    caller: CallerIdentity,
    rowOwnerUid: string | null,
    rowGuestId: string | null
  ): boolean {
    if (caller.ownerUid) {
      return rowOwnerUid === caller.ownerUid;
    }
    if (caller.guestSessionId) {
      // Guest sessions NEVER access authenticated user records
      return rowOwnerUid === null && rowGuestId === caller.guestSessionId;
    }
    return false;
  }

  listConversations(caller: CallerIdentity, limit = 30): AiConversationSummary[] {
    if (!caller.ownerUid && !caller.guestSessionId) return [];
    const rows = caller.ownerUid
      ? (this.db
          .prepare(
            `SELECT c.id, c.title, c.active_instruments_json, c.created_at, c.updated_at,
                    (SELECT COUNT(*) FROM ai_messages m WHERE m.conversation_id = c.id) AS message_count
             FROM ai_conversations c
             WHERE c.owner_uid = ?
             ORDER BY c.updated_at DESC
             LIMIT ?`
          )
          .all(caller.ownerUid, limit) as Array<{
          id: string;
          title: string;
          active_instruments_json: string;
          created_at: string;
          updated_at: string;
          message_count: number;
        }>)
      : (this.db
          .prepare(
            `SELECT c.id, c.title, c.active_instruments_json, c.created_at, c.updated_at,
                    (SELECT COUNT(*) FROM ai_messages m WHERE m.conversation_id = c.id) AS message_count
             FROM ai_conversations c
             WHERE c.owner_uid IS NULL AND c.guest_session_id = ?
             ORDER BY c.updated_at DESC
             LIMIT ?`
          )
          .all(caller.guestSessionId!, limit) as Array<{
          id: string;
          title: string;
          active_instruments_json: string;
          created_at: string;
          updated_at: string;
          message_count: number;
        }>);

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      activeInstruments: safeJsonParse<string[]>(r.active_instruments_json, []),
      messageCount: Number(r.message_count ?? 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  getConversation(caller: CallerIdentity, conversationId: string): AiConversationDetail | null {
    const row = this.db
      .prepare(
        `SELECT id, owner_uid, guest_session_id, title, active_instruments_json, created_at, updated_at
         FROM ai_conversations
         WHERE id = ?`
      )
      .get(conversationId) as
      | {
          id: string;
          owner_uid: string | null;
          guest_session_id: string | null;
          title: string;
          active_instruments_json: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!row) return null;
    if (!this.canAccessRow(caller, row.owner_uid, row.guest_session_id)) return null;

    const msgRows = this.db
      .prepare(
        `SELECT payload_json FROM ai_messages
         WHERE conversation_id = ?
         ORDER BY created_at ASC`
      )
      .all(conversationId) as Array<{ payload_json: string }>;

    const messages = msgRows
      .map((m) => safeJsonParse<AiChatMessage | null>(m.payload_json, null))
      .filter((m): m is AiChatMessage => m !== null);

    return {
      id: row.id,
      title: row.title,
      activeInstruments: safeJsonParse<string[]>(row.active_instruments_json, []),
      messageCount: messages.length,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      messages,
    };
  }

  createOrGetConversation(
    caller: CallerIdentity,
    opts: { conversationId?: string | null; title?: string; activeInstruments?: string[] }
  ): AiConversationDetail {
    if (opts.conversationId) {
      const existing = this.getConversation(caller, opts.conversationId);
      if (existing) return existing;
    }

    const id = `conv-${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const title = (opts.title || 'New Financial Research').slice(0, 120);
    const activeInstruments = (opts.activeInstruments ?? []).slice(0, 10);

    this.db
      .prepare(
        `INSERT INTO ai_conversations (id, owner_uid, guest_session_id, title, active_instruments_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        caller.ownerUid ?? null,
        caller.ownerUid ? null : caller.guestSessionId,
        title,
        JSON.stringify(activeInstruments),
        now,
        now
      );

    return {
      id,
      title,
      activeInstruments,
      messageCount: 0,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
  }

  appendMessage(
    caller: CallerIdentity,
    conversationId: string,
    message: AiChatMessage,
    opts?: { newTitle?: string; activeInstruments?: string[] }
  ): boolean {
    const conv = this.getConversation(caller, conversationId);
    if (!conv) return false;

    this.db
      .prepare(
        `INSERT OR REPLACE INTO ai_messages (id, conversation_id, role, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(message.id, conversationId, message.role, JSON.stringify(message), message.createdAt);

    const mergedInstruments = Array.from(
      new Set([...(conv.activeInstruments ?? []), ...(opts?.activeInstruments ?? [])])
    ).slice(-12);

    this.db
      .prepare(
        `UPDATE ai_conversations
         SET title = ?, active_instruments_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        (opts?.newTitle ?? conv.title).slice(0, 120),
        JSON.stringify(mergedInstruments),
        new Date().toISOString(),
        conversationId
      );

    return true;
  }

  deleteConversation(caller: CallerIdentity, conversationId: string): boolean {
    const conv = this.getConversation(caller, conversationId);
    if (!conv) return false;
    this.db.prepare('DELETE FROM ai_messages WHERE conversation_id = ?').run(conversationId);
    this.db.prepare('DELETE FROM ai_conversations WHERE id = ?').run(conversationId);
    return true;
  }

  clearAllConversations(caller: CallerIdentity): number {
    const list = this.listConversations(caller, 200);
    for (const c of list) {
      this.db.prepare('DELETE FROM ai_messages WHERE conversation_id = ?').run(c.id);
      this.db.prepare('DELETE FROM ai_conversations WHERE id = ?').run(c.id);
    }
    return list.length;
  }

  saveResearchPortfolio(
    caller: CallerIdentity,
    name: string,
    holdings: ResearchPortfolioHoldingInput[]
  ): { id: string; name: string; holdings: ResearchPortfolioHoldingInput[]; updatedAt: string } | null {
    if (!caller.ownerUid && !caller.guestSessionId) return null;
    const id = caller.ownerUid ? `pf-user-${caller.ownerUid}` : `pf-guest-${caller.guestSessionId}`;
    const updatedAt = new Date().toISOString();
    const cleanHoldings = holdings.slice(0, 50);
    this.db
      .prepare(
        `INSERT INTO ai_research_portfolios (id, owner_uid, guest_session_id, name, holdings_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           holdings_json = excluded.holdings_json,
           updated_at = excluded.updated_at`
      )
      .run(
        id,
        caller.ownerUid ?? null,
        caller.ownerUid ? null : caller.guestSessionId,
        name.slice(0, 80) || 'Research Portfolio',
        JSON.stringify(cleanHoldings),
        updatedAt
      );
    return { id, name: name.slice(0, 80) || 'Research Portfolio', holdings: cleanHoldings, updatedAt };
  }

  getResearchPortfolio(
    caller: CallerIdentity
  ): { id: string; name: string; holdings: ResearchPortfolioHoldingInput[]; updatedAt: string } | null {
    if (!caller.ownerUid && !caller.guestSessionId) return null;
    const id = caller.ownerUid ? `pf-user-${caller.ownerUid}` : `pf-guest-${caller.guestSessionId}`;
    const row = this.db
      .prepare('SELECT id, name, holdings_json, updated_at FROM ai_research_portfolios WHERE id = ?')
      .get(id) as
      | { id: string; name: string; holdings_json: string; updated_at: string }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      holdings: safeJsonParse<ResearchPortfolioHoldingInput[]>(row.holdings_json, []),
      updatedAt: row.updated_at,
    };
  }
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const northmanAiStore = new NorthManAiSqliteStore();
