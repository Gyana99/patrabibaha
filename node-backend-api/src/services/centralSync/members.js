'use strict';

/**
 * central_sync_member: which member agreed to appear on ChoiceMarriage, and the ChoiceMarriage user id
 * (20261227_central_sync_members.sql). Without a row, or without consent, nothing about a member leaves
 * this website.
 */
const config = require('../../config/environment');
const db = require('../../config/database');

const TABLE = 'central_sync_member';
let state = { at: 0, ok: false };

async function installed() {
  if (Date.now() - state.at < 60000) return state.ok;
  const r = await db.query(
    "SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND ((table_name = 'central_sync_member' AND column_name = 'consent_profile') OR (table_name = 'central_sync_outbox' AND column_name = 'deliveries') OR (table_name = 'central_sync_log' AND column_name = 'api_event_id'))"
  );
  state = { at: Date.now(), ok: Number(r[0].n) === 3 };
  return state.ok;
}
const resetCache = () => { state = { at: 0, ok: false }; };
const siteId = () => config.centralSync.siteId;

const get = async (handle, userId) => (await handle.query(`SELECT * FROM ${TABLE} WHERE user_id = ? AND site_id = ? LIMIT 1`, [String(userId), siteId()]))[0] || null;

/** Saves the member's decision. Documents are never shared without the profile. */
async function saveConsent(handle, userId, { profile, documents }, source) {
  await handle.query(
    `INSERT INTO ${TABLE} (user_id, site_id, consent_profile, consent_documents, consent_at, consent_source) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), ?)
     ON DUPLICATE KEY UPDATE consent_profile = VALUES(consent_profile), consent_documents = VALUES(consent_documents), consent_at = VALUES(consent_at), consent_source = VALUES(consent_source)`,
    [String(userId), siteId(), profile ? 1 : 0, profile && documents ? 1 : 0, source]
  );
}

const setCentralId = (userId, centralId) => db.query(`UPDATE ${TABLE} SET central_member_id = ? WHERE user_id = ? AND site_id = ?`, [centralId, String(userId), siteId()]);

const setOutcome = (userId, status, error) =>
  db.query(`UPDATE ${TABLE} SET last_status = ?, last_error = ?${status === 'sent' ? ', last_sync_at = UTC_TIMESTAMP()' : ''} WHERE user_id = ? AND site_id = ?`, [status, error, String(userId), siteId()]);

/** The profile is deleted here and there: the consent and the mapping go too. */
const forgetDeleted = (userId) => db.query(`DELETE FROM ${TABLE} WHERE user_id = ? AND site_id = ? AND NOT EXISTS (SELECT 1 FROM user_info u WHERE u.user_id = ${TABLE}.user_id)`, [String(userId), siteId()]);

module.exports = { TABLE, installed, resetCache, get, saveConsent, setCentralId, setOutcome, forgetDeleted };
