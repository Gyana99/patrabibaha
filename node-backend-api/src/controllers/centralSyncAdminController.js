'use strict';

/**
 * Admin -> Central Synchronization, and the member's own sharing decision (integration protocol).
 * JWT + admin (routes/index.js ADMIN_ONLY). Every query is limited to the site id of this deployment,
 * which comes from the server configuration and never from the request.
 *
 *   POST /admin/centralSync/overview   configuration, counts, last successful sync
 *   POST /admin/centralSync/members    { search?, state?, page?, pageSize? }
 *   POST /admin/centralSync/history    { eventId }    requests that were sent for one event
 *   POST /admin/centralSync/resync     { userId }     send one member completely again
 *   POST /admin/centralSync/bulk       { cursor? }    SUPER_ADMIN: queue the next page of approved, sharing members
 *   POST /admin/centralSync/test       SUPER_ADMIN: does ChoiceMarriage answer and accept the key?
 *   POST /member/centralSharing        { profile?, documents? }  own decision; without fields: read it
 */
const config = require('../config/environment');
const db = require('../config/database');
const { send } = require('../utils/response');
const { opt } = require('../helpers/input');
const { audit } = require('../helpers/adminReview');
const { profileIdOf } = require('../helpers/memberIdentity');
const { isSuperAdmin } = require('../middleware/jwtAuth');
const outbox = require('../services/centralSync/outbox');
const worker = require('../services/centralSync/worker');
const members = require('../services/centralSync/members');
const sender = require('../services/centralSync/integrationSender');
const branding = require('../services/brandingService');

const ok = (res, extra = {}) => send(res, { status: true, success: true, ...extra });
const fail = (res, message, http = 200) => send(res, { status: false, success: false, message }, http);
const NOT_INSTALLED = 'Run the database update 20261227_central_sync_members.sql first.';
const PAGE = 200;
const like = (v) => `%${String(v).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const site = () => config.centralSync.siteId;
/** Stored in UTC. */
const utc = (v) => (v ? `${String(v).replace(' ', 'T')}Z` : null);

/** Installed, integration protocol and correctly configured; answers itself and returns false otherwise. */
async function ready(res) {
  if (!(await members.installed())) return fail(res, NOT_INSTALLED) && false;
  const problems = outbox.integration() ? worker.configProblems() : ['CENTRAL_SYNC_PROTOCOL is not "integration".'];
  if (problems.length) return fail(res, problems.join(' ')) && false;
  return true;
}

async function overview(req, res) {
  const installed = await members.installed();
  const problems = worker.configProblems();
  const out = {
    installed, enabled: config.centralSync.enabled, siteId: site() || null, website: ((await branding.load()).settings.general || {}).websiteName || null,
    ready: installed && problems.length === 0, problems: installed ? problems : [NOT_INSTALLED, ...problems], canManage: isSuperAdmin(req),
    counts: { pending: 0, sent: 0, failed: 0, refused: 0, conflict: 0, skipped: 0 }, members: { sharing: 0, connected: 0, waiting: 0 }, lastSuccessAt: null, paused: null,
  };
  if (installed) {
    const [counts, m, waiting, paused] = await Promise.all([
      db.query(`SELECT status, COUNT(*) AS n FROM ${outbox.TABLE} WHERE site_id = ? GROUP BY status`, [site()]),
      db.query(`SELECT SUM(consent_profile = 1) AS sharing, SUM(central_member_id IS NOT NULL) AS connected, MAX(last_sync_at) AS last FROM ${members.TABLE} WHERE site_id = ?`, [site()]),
      db.query(`SELECT COUNT(*) AS n FROM ${members.TABLE} m JOIN user_info u ON u.user_id = m.user_id WHERE m.site_id = ? AND m.consent_profile = 1 AND m.central_member_id IS NULL AND u.user_status = 'Approved'`, [site()]),
      db.query(`SELECT last_error, next_attempt_at FROM ${outbox.TABLE} WHERE site_id = ? AND status = 'pending' AND last_code = 'OUTAGE' ORDER BY id LIMIT 1`, [site()]),
    ]);
    for (const r of counts) out.counts[r.status] = Number(r.n);
    out.members = { sharing: Number(m[0].sharing || 0), connected: Number(m[0].connected || 0), waiting: Number(waiting[0].n) };
    out.lastSuccessAt = utc(m[0].last);
    if (paused.length) out.paused = paused[0].last_error;
  }
  return ok(res, out);
}

const STATES = {
  synced: "m.central_member_id IS NOT NULL AND m.consent_profile = 1 AND COALESCE(m.last_status, 'sent') = 'sent' AND q.pending IS NULL",
  pending: 'q.pending > 0',
  failed: "m.last_status IN ('failed', 'refused', 'conflict')",
  notshared: 'm.consent_profile = 0',
  notsynced: "m.central_member_id IS NULL AND q.pending IS NULL AND COALESCE(m.last_status, 'sent') NOT IN ('failed', 'refused', 'conflict')",
};
/** These lists start from all members of this website, also those who were never asked or never agreed. */
const EVERYONE = new Set(['', 'notsynced']);

async function list(req, res) {
  if (!(await members.installed())) return ok(res, { installed: false, rows: [], total: 0 });
  const pageSize = [10, 25, 50, 100].includes(Number(opt(req.input, 'pageSize'))) ? Number(opt(req.input, 'pageSize')) : 25;
  const page = Math.max(1, Math.floor(Number(opt(req.input, 'page', 1)) || 1));
  const state = String(opt(req.input, 'state', '') || '');
  const everyone = EVERYONE.has(state);
  // a row of another website id (a changed CENTRAL_SYNC_SITE_ID) is never shown
  const where = [everyone ? '(m.user_id IS NULL OR m.site_id = ?)' : 'm.site_id = ?'];
  const args = [site()];
  if (Object.prototype.hasOwnProperty.call(STATES, state)) where.push(STATES[state]);
  const search = String(opt(req.input, 'search', '') || '').trim().slice(0, 100);
  if (search) {
    where.push(`(${everyone ? 'u' : 'm'}.user_id LIKE ? OR m.central_member_id LIKE ? OR u.user_full_name LIKE ?)`);
    args.push(like(search), like(search), like(search));
  }
  const from = `FROM ${everyone ? `user_info u LEFT JOIN ${members.TABLE} m` : `${members.TABLE} m LEFT JOIN user_info u`} ON u.user_id = m.user_id
    LEFT JOIN (SELECT user_id, COUNT(*) AS pending FROM ${outbox.TABLE} WHERE site_id = ? AND status = 'pending' GROUP BY user_id) q ON q.user_id = m.user_id WHERE ${where.join(' AND ')}`;
  const [rows, total] = await Promise.all([
    db.query(`SELECT m.*, COALESCE(m.user_id, u.user_id) AS user_id, u.user_id AS here, u.user_full_name AS name, u.user_status, q.pending ${from} ORDER BY m.updated_at DESC, u.Id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, [site(), ...args]),
    db.query(`SELECT COUNT(*) AS n ${from}`, [site(), ...args]),
  ]);
  return ok(res, {
    installed: true, page, pageSize, total: Number(total[0].n),
    rows: rows.map((r) => ({
      userId: r.user_id, name: r.name || null, exists: r.here !== null, userStatus: r.user_status || null, centralId: r.central_member_id || null,
      sharesProfile: Number(r.consent_profile) === 1, sharesDocuments: Number(r.consent_documents) === 1, consentAt: utc(r.consent_at),
      lastSyncAt: utc(r.last_sync_at), pending: Number(r.pending || 0), lastStatus: r.last_status || null, error: r.last_error || null,
      state: ['failed', 'refused', 'conflict'].includes(r.last_status) ? 'failed' : Number(r.pending) ? 'pending' : r.central_member_id ? (Number(r.consent_profile) ? 'synced' : 'notshared') : 'notsynced',
    })),
  });
}

async function history(req, res) {
  const id = Number(opt(req.input, 'eventId'));
  if (!Number.isInteger(id) || id < 1) return fail(res, 'Choose an event.');
  if (!(await members.installed())) return fail(res, NOT_INSTALLED);
  const rows = await db.query('SELECT * FROM central_sync_log WHERE outbox_id = ? AND site_id = ? ORDER BY id LIMIT 200', [id, site()]);
  return ok(res, {
    rows: rows.map((r) => ({ id: Number(r.id), activity: r.activity, recordId: r.record_id, httpStatus: r.http_status, result: r.result, code: r.code, message: r.message, at: r.created_at, requestId: r.api_event_id })),
  });
}

async function resync(req, res) {
  const userId = String(opt(req.input, 'userId', '') || '').trim();
  if (!/^[A-Za-z0-9_@-]{1,64}$/.test(userId)) return fail(res, 'Invalid member ID.');
  if (!(await ready(res))) return undefined;
  const m = await members.get(db, userId);
  if (!m || !Number(m.consent_profile)) return fail(res, 'This member has not agreed to appear on ChoiceMarriage, so nothing is sent. The member can agree under Account → ChoiceMarriage sharing.');
  await outbox.record(db, { type: 'MEMBER_SYNC', userId, sourceTable: 'user_info', sourceId: userId, req });
  await audit(req, '/admin/centralSync/resync', 'Synchronize Member', members.TABLE, userId);
  worker.processQueue();
  return ok(res, { message: 'The member is being sent to ChoiceMarriage.' });
}

async function bulk(req, res) {
  if (!isSuperAdmin(req)) return fail(res, 'Only the Super Admin can start a complete synchronization.', 403);
  if (!(await ready(res))) return undefined;
  const cursor = String(opt(req.input, 'cursor', '') || '').slice(0, 100);
  const rows = await db.query(
    `SELECT m.user_id FROM ${members.TABLE} m JOIN user_info u ON u.user_id = m.user_id
      WHERE m.site_id = ? AND m.consent_profile = 1 AND u.user_status = 'Approved' AND m.user_id > ? ORDER BY m.user_id LIMIT ${PAGE + 1}`,
    [site(), cursor]
  );
  const items = rows.slice(0, PAGE).map((r) => r.user_id);
  let queued = 0;
  for (const userId of items) {
    // eslint-disable-next-line no-await-in-loop
    const open = await db.query(`SELECT 1 FROM ${outbox.TABLE} WHERE user_id = ? AND site_id = ? AND event_type = 'MEMBER_SYNC' AND status = 'pending' LIMIT 1`, [userId, site()]);
    // eslint-disable-next-line no-await-in-loop
    if (!open.length && (await outbox.record(db, { type: 'MEMBER_SYNC', userId, sourceTable: 'user_info', sourceId: userId, req }))) queued += 1;
  }
  if (!cursor) await audit(req, '/admin/centralSync/bulk', 'Synchronize All Members', members.TABLE, null);
  worker.processQueue();
  return ok(res, { queued, nextCursor: rows.length > PAGE ? items[items.length - 1] : null });
}

async function test(req, res) {
  if (!isSuperAdmin(req)) return fail(res, 'Only the Super Admin can test the connection.', 403);
  if (!(await ready(res))) return undefined;
  const r = await sender.test();
  return r.ok ? ok(res, { message: r.message }) : fail(res, r.message);
}

async function sharing(req, res) {
  const id = await profileIdOf(req);
  if (!id) return fail(res, 'Unauthorized Access', 403);
  const available = outbox.active() && outbox.integration() && (await members.installed());
  if (!available) return ok(res, { available: false });
  const profile = opt(req.input, 'profile');
  const documents = opt(req.input, 'documents');
  if (profile !== undefined && profile !== null) {
    if (typeof profile !== 'boolean' || (documents !== undefined && documents !== null && typeof documents !== 'boolean')) return fail(res, 'Invalid request.');
    await db.transaction(async (tx) => {
      const before = await members.get(tx, id);
      const next = { profile, documents: profile && documents === true };
      if (!before ? !profile : Number(before.consent_profile) === Number(next.profile) && Number(before.consent_documents) === Number(next.documents)) return;
      await members.saveConsent(tx, id, next, 'settings');
      await outbox.record(tx, { type: 'CONSENT_UPDATED', userId: id, sourceTable: members.TABLE, sourceId: id });
    });
    worker.processQueue();
  }
  const m = await members.get(db, id);
  return ok(res, {
    available: true, documentsAvailable: config.centralSync.sendDocuments, profile: Boolean(m && Number(m.consent_profile)), documents: Boolean(m && Number(m.consent_documents)),
    centralId: m && Number(m.consent_profile) ? m.central_member_id : null, changedAt: utc(m && m.consent_at),
  });
}

module.exports = { overview, list, history, resync, bulk, test, sharing };
