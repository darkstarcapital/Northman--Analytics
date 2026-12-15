import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('Firebase Security Rules & Blueprint Invariants', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
  ) as {
    entities: Record<string, { required?: string[]; properties?: Record<string, unknown> }>;
  };

  it('denies default root access and requires authenticated UID ownership everywhere', () => {
    assert.match(rulesText, /rules_version = '2'/);
    assert.match(rulesText, /allow read, write: if false;/);
    assert.match(rulesText, /function isOwner\(userId\)/);
    assert.match(rulesText, /request\.auth != null && request\.auth\.token\.email_verified == true/);
    assert.match(rulesText, /isSignedIn\(\) && request\.auth\.uid == userId/);
    assert.ok(!rulesText.includes('allow read: if true'), 'Must never open user trading data to public read');
    assert.ok(!rulesText.includes('allow write: if true'), 'Must never open user trading data to public write');
  });

  it('validates all blueprint entities with immutable ownerUid & createdAt', () => {
    assert.ok(blueprint.entities.UserProfile);
    assert.ok(blueprint.entities.PaperAccountDoc);
    assert.ok(blueprint.entities.PaperWatchlistDoc);
    assert.ok(blueprint.entities.PaperPrefsDoc);
    assert.ok(blueprint.entities.UserAppearanceDoc);

    assert.match(rulesText, /isValidUserAppearanceDoc/);
    assert.match(rulesText, /match \/appearance\/\{docId\}/);
    assert.match(rulesText, /incoming\(\)\.ownerUid == existing\(\)\.ownerUid/);
    assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
    assert.match(rulesText, /data\.ownerUid is string && data\.ownerUid == userId/);
  });
});
