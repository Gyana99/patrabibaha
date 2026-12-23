'use strict';

/**
 * Sends outbox events to the integration API of ChoiceMarriage (CENTRAL_SYNC_PROTOCOL=integration):
 *
 *   <CENTRAL_API_BASE_URL>v1/integration/...   X-Sync-Site, Authorization: Bearer, X-Event-Id, X-Record-Version
 *
 * One-way: only the acknowledgement of a request is read, never member data, so nothing can come back
 * in a circle. Outcome of an event:
 *   sent       stored there, already there, or ChoiceMarriage keeps its own decision (noted in the log)
 *   pending    no connection, rate limit or refused credentials: repeated until it works, never given up;
 *              a server error is repeated CENTRAL_SYNC_MAX_RETRIES times, then "failed"
 *   conflict   an e-mail or mobile number belongs to another account: a person has to decide
 *   refused    the data is not acceptable (message names the fields)
 *   skipped    nothing to send: no consent, or the record is gone
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../../config/environment');
const db = require('../../config/database');
const logger = require('../../utils/logger');
const members = require('./members');
const { plan, Skip } = require('./integrationPlan');

const OUTBOX = 'central_sync_outbox';
const BATCH = 25;
const BACKOFF_MINUTES = [1, 5, 15, 60];
const LEASE_MINUTES = 10;
const cfg = () => config.centralSync;
const short = (s, n = 250) => String(s == null ? '' : s).slice(0, n);

/** ChoiceMarriage keeps what its own admin or the member decided there. Repeating changes nothing. */
const KEPT = new Set(['PASSWORD_CHANGED_ON_CHOICEMARRIAGE', 'REVIEWED_ON_CHOICEMARRIAGE', 'LOCAL_DOCUMENT_EXISTS', 'ALREADY_APPROVED', 'DUPLICATE_FILE', 'USER_SUSPENDED']);
const GONE = new Set(['USER_NOT_REGISTERED', 'USER_REMOVED', 'PHOTO_NOT_FOUND', 'DOCUMENT_NOT_FOUND', 'STORY_NOT_FOUND']);
/** The connection or the credentials do not work: true for every event, so the round stops. */
const OUTAGE_CODES = new Set(['INVALID_CREDENTIALS', 'SITE_DISABLED', 'HTTPS_REQUIRED']);

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
/** The same content of the same event always gets the same id, so a repeated request is applied once. */
function eventId(...parts) {
  const h = sha256(JSON.stringify(parts));
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// ------------------------------------------------------------------ one request

async function request(method, url, { headers = {}, body } = {}) {
  let res;
  try {
    res = await fetch(`${cfg().apiBaseUrl}v1/integration${url}`, {
      method,
      headers: { Accept: 'application/json', Authorization: `Bearer ${cfg().apiKey}`, 'X-Sync-Site': cfg().siteId, ...headers },
      body,
      redirect: 'error', // never hand the key to another address
      signal: AbortSignal.timeout(cfg().timeoutMs),
    });
  } catch (e) {
    const timeout = e.name === 'TimeoutError';
    return { http: 0, outage: true, code: timeout ? 'TIMEOUT' : 'NOT_REACHABLE', message: timeout ? 'ChoiceMarriage did not answer in time.' : `ChoiceMarriage is not reachable (${(e.cause && e.cause.code) || e.name}).` };
  }
  const answer = await res.json().catch(() => null);
  const error = (answer && answer.error) || {};
  const ours = Boolean(answer && (answer.success === true || error.code)); // an answer of the API, not of a proxy or an error page
  const code = ours ? error.code || null : `HTTP_${res.status}`;
  return {
    http: res.status, answer, code, message: error.message || (ours ? null : `ChoiceMarriage answered HTTP ${res.status}.`), fields: error.fields || null,
    ok: res.ok && ours && answer.success === true,
    outage: !ours || [429, 502, 503, 504].includes(res.status) || OUTAGE_CODES.has(code),
    retryAfter: Number(res.headers.get('retry-after')) || 0,
  };
}

async function sendStep(e, step, index) {
  const headers = { 'X-Record-Version': String(Number(e.id) * 1e6 + Math.min(Number(e.deliveries), 999) * 1000 + index) };
  let body;
  if (step.file) {
    const buf = await fs.promises.readFile(step.file.path);
    if (buf.length > cfg().maxFileBytes) return { http: 0, code: 'FILE_TOO_LARGE', message: `The file has more than ${Math.round(cfg().maxFileBytes / 1048576)} MB.` };
    headers['X-Event-Id'] = eventId(e.event_id, step.activity, step.recordId || null, step.json || step.form, sha256(buf));
    body = new FormData();
    if (step.json) body.append('payload', JSON.stringify(step.json));
    for (const [k, v] of Object.entries(step.form || {})) body.append(k, v);
    body.append(step.file.field, new Blob([buf]), path.basename(step.file.path));
  } else {
    headers['X-Event-Id'] = eventId(e.event_id, step.activity, step.recordId || null, step.json || null);
    if (step.json) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(step.json);
    }
  }
  return { ...(await request(step.method, step.path, { headers, body })), eventId: headers['X-Event-Id'] };
}

const log = (e, step, r, result, message = r.message) =>
  db.query(
    'INSERT INTO central_sync_log (site_id, outbox_id, user_id, activity, record_id, api_event_id, http_status, result, code, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [e.site_id, e.id, e.user_id, step.activity, step.recordId || null, r.eventId || null, r.http || null, result, r.code || null, message ? short(message) : null]
  );

/** Old records may hold values the API refuses: they are left out, the rest is sent. False when nothing could be removed. */
const REQUIRED = /^(auth_user|consent|userId|user_religion\.user_(religion|caste)$|user_info\.(user_fname|user_lname|user_dob|user_gender|user_marital_status)$)/;
function withoutFields(json, fields) {
  const names = Object.keys(fields || {});
  if (!names.length || names.some((n) => REQUIRED.test(n))) return null;
  const copy = JSON.parse(JSON.stringify(json));
  let removed = 0;
  for (const n of names) {
    const [table, column] = n.split('.');
    if (column && copy[table] && column in copy[table]) {
      delete copy[table][column];
      if (!Object.keys(copy[table]).length) delete copy[table];
      removed += 1;
    } else if (table in copy) { // "required the first time": the section cannot be sent without that value
      delete copy[table];
      removed += 1;
    }
  }
  return removed && Object.keys(copy).length ? copy : null;
}

// ------------------------------------------------------------------ one event

/** @returns {Promise<{status: 'sent'|'retry'|'conflict'|'refused'|'skipped', message?: string, code?: string, outage?: boolean, retryAfter?: number, full?: boolean}>} */
async function deliver(e) {
  let index = 0;
  let notes = [];
  for (let round = 0; round < 3; round += 1) {
    /* eslint-disable no-await-in-loop */
    let work;
    try {
      work = await plan(e, await members.get(db, e.user_id));
    } catch (err) {
      if (err instanceof Skip) return { status: 'skipped', message: err.message };
      if (err.permanent) return { status: 'refused', code: 'FILE_MISSING', message: err.message };
      throw err;
    }
    let again = false;
    notes = [];
    const dropped = new Set(); // photos ChoiceMarriage already has under another id
    for (const step of work.steps) {
      if (step.activity === 'PHOTO_APPROVAL' && dropped.has(step.recordId)) continue;
      if (step.skip) {
        notes.push(step.skip);
        await log(e, step, {}, 'skipped', step.skip);
        continue;
      }
      const left = [];
      let r;
      for (let tries = 0; ; tries += 1) {
        index += 1;
        r = await sendStep(e, step, index);
        const json = r.code === 'VALIDATION_FAILED' && step.json && tries < 10 ? withoutFields(step.json, r.fields) : null;
        if (!json) break;
        left.push(...Object.keys(r.fields));
        step.json = json;
      }
      if (r.ok) {
        if (step.activity === 'USER_REGISTER') await members.setCentralId(e.user_id, String(r.answer.choiceMarriageUserId || ''));
        if (step.activity === 'USER_DELETE') await members.setCentralId(e.user_id, null);
        const note = left.length ? `Not accepted and left out: ${left.join(', ')}` : null;
        if (note) notes.push(note);
        await log(e, step, r, r.answer.result, note);
        if (step.activity === 'USER_REGISTER' && r.answer.result === 'duplicate') again = true; // the answer has no id: look it up
        else continue;
      }
      if (r.code === 'STALE_VERSION') {
        await log(e, step, r, 'stale');
        continue;
      }
      if (step.gone && GONE.has(r.code)) {
        await log(e, step, r, 'unchanged');
        continue;
      }
      if (KEPT.has(r.code) || (work.full && r.code === 'PHOTO_NOT_FOUND')) {
        if (r.code === 'DUPLICATE_FILE') dropped.add(step.recordId);
        notes.push(r.message);
        await log(e, step, r, 'kept');
        continue;
      }
      if (again || r.code === 'USER_ALREADY_REGISTERED') { // the first answer was lost, or this website's table was restored
        if (!again) await log(e, step, r, 'unchanged');
        const found = await request('GET', `/users/${encodeURIComponent(e.user_id)}`);
        if (!found.ok) return { status: 'retry', code: found.code, message: found.message || 'The ChoiceMarriage user id could not be read.', outage: found.outage, retryAfter: found.retryAfter };
        await members.setCentralId(e.user_id, found.answer.user.choiceMarriageUserId);
        again = true;
        break;
      }
      if (r.code === 'USER_NOT_REGISTERED') { // ChoiceMarriage does not know the member (any more): start again with the registration
        await log(e, step, r, 'retry');
        await members.setCentralId(e.user_id, null);
        again = true;
        break;
      }
      const fields = r.fields ? ` ${Object.entries(r.fields).map(([k, v]) => `${k} ${v}`).join('; ')}` : '';
      const message = `${r.message || r.code}${fields}`;
      if (r.outage || (!step.optional && (r.http === 408 || r.http === 425 || r.http >= 500))) {
        await log(e, step, r, 'retry');
        return { status: 'retry', code: r.code, message, outage: r.outage, retryAfter: r.retryAfter };
      }
      const status = r.http === 409 || r.http === 410 ? 'conflict' : 'refused';
      if (step.optional) {
        notes.push(message);
        await log(e, step, r, status, message);
        continue;
      }
      await log(e, step, r, status, message);
      return { status, code: r.code, message };
    }
    if (!again) return { status: 'sent', message: notes.length ? [...new Set(notes)].join(' ') : null, full: work.full };
    /* eslint-enable no-await-in-loop */
  }
  return { status: 'retry', code: 'NOT_SETTLED', message: 'The registration on ChoiceMarriage could not be settled.' };
}

// ------------------------------------------------------------------ the queue

async function finish(e, out) {
  const attempts = Number(e.attempts) + 1;
  const error = out.message ? short(out.message) : null;
  const code = out.code ? short(out.code, 40) : null;
  if (out.status === 'retry' && (out.outage || attempts < cfg().maxRetries)) {
    const wait = Math.max(BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)], Math.ceil((out.retryAfter || 0) / 60));
    await db.query(`UPDATE ${OUTBOX} SET attempts = ?, last_error = ?, last_code = ?, next_attempt_at = CURRENT_TIMESTAMP + INTERVAL ? MINUTE WHERE id = ?`, [attempts, error, out.outage ? 'OUTAGE' : code, wait, e.id]);
    return;
  }
  const status = out.status === 'retry' ? 'failed' : out.status;
  const row = await members.get(db, e.user_id);
  await db.query(
    `UPDATE ${OUTBOX} SET status = ?, attempts = ?, last_error = ?, last_code = ?, central_member_id = COALESCE(?, central_member_id)${status === 'sent' ? ', sent_at = CURRENT_TIMESTAMP' : ''} WHERE id = ?`,
    [status, attempts, error, code, row ? row.central_member_id : null, e.id]
  );
  if (e.event_type === 'DELETE_REQUEST_ACCEPTED' && ['sent', 'skipped'].includes(status)) await members.forgetDeleted(e.user_id);
  if (status !== 'skipped') await members.setOutcome(e.user_id, status, status === 'sent' ? null : error);
  if (status === 'sent' && out.full) {
    // the member was sent completely: earlier problems of the same member are settled
    await db.query(`UPDATE ${OUTBOX} SET status = 'sent', last_error = 'Covered by a later synchronization', sent_at = CURRENT_TIMESTAMP WHERE user_id = ? AND site_id = ? AND id < ? AND status IN ('failed', 'conflict', 'refused')
       AND event_type NOT IN ('DELETE_REQUEST_ACCEPTED', 'PHOTO_REMOVED', 'PHOTO_REJECTED', 'SUCCESS_STORY_REMOVED', 'CHANGE_REQUEST_REJECTED', 'DELETE_REQUEST_REJECTED')`, [e.user_id, e.site_id, e.id]);
  }
}

/** Sends what is due. Several API processes may run: each event is claimed first. */
async function runOnce(stopping = () => false) {
  if (!(await members.installed())) return 0;
  let handled = 0;
  for (;;) {
    /* eslint-disable no-await-in-loop */
    const due = await db.query(`SELECT * FROM ${OUTBOX} WHERE site_id = ? AND status = 'pending' AND next_attempt_at <= CURRENT_TIMESTAMP ORDER BY id LIMIT ${BATCH}`, [cfg().siteId]);
    let progress = 0;
    const blocked = new Set();
    for (const e of due) {
      if (stopping()) return handled;
      if (blocked.has(e.user_id)) continue;
      // one member's events go in order: wait for an earlier one that is still waiting
      if ((await db.query(`SELECT 1 FROM ${OUTBOX} WHERE user_id = ? AND site_id = ? AND status = 'pending' AND id < ? LIMIT 1`, [e.user_id, e.site_id, e.id])).length) {
        blocked.add(e.user_id);
        await db.query(`UPDATE ${OUTBOX} SET next_attempt_at = CURRENT_TIMESTAMP + INTERVAL 1 MINUTE WHERE id = ? AND status = 'pending'`, [e.id]);
        continue;
      }
      const claim = await db.query(
        `UPDATE ${OUTBOX} SET deliveries = deliveries + 1, next_attempt_at = CURRENT_TIMESTAMP + INTERVAL ${LEASE_MINUTES} MINUTE WHERE id = ? AND status = 'pending' AND deliveries = ? AND next_attempt_at <= CURRENT_TIMESTAMP`,
        [e.id, e.deliveries]
      );
      if (!claim.affectedRows) continue;
      e.deliveries = Number(e.deliveries) + 1;
      let out;
      try {
        out = await deliver(e);
      } catch (err) {
        logger.error(`[central-sync] event ${e.id} (${e.event_type}): ${err.code || err.message}`);
        out = { status: 'retry', code: 'INTERNAL', message: 'The event could not be prepared on this website; see the server log.' };
      }
      await finish(e, out);
      handled += 1;
      progress += 1;
      if (out.outage) {
        logger.warn(`[central-sync] paused: ${short(out.message, 150)} The queue is kept and sent later.`);
        return handled;
      }
      if (out.status === 'retry') blocked.add(e.user_id);
      else {
        // it works again: what waits only because of the outage goes now; the member's next event too
        await db.query(`UPDATE ${OUTBOX} SET next_attempt_at = CURRENT_TIMESTAMP WHERE site_id = ? AND status = 'pending' AND next_attempt_at > CURRENT_TIMESTAMP AND (last_code = 'OUTAGE' OR (user_id = ? AND attempts = 0 AND deliveries = 0))`, [e.site_id, e.user_id]);
      }
      if (['conflict', 'refused'].includes(out.status)) logger.warn(`[central-sync] ${e.event_type} ${e.user_id} ${out.status}: ${short(out.code || out.message, 60)}`);
    }
    if (!progress) return handled;
    /* eslint-enable no-await-in-loop */
  }
}

/** Does the address answer and accept the key? */
async function test() {
  const r = await request('GET', '/health');
  return r.ok ? { ok: true, message: 'ChoiceMarriage answers and accepts the key.' } : { ok: false, message: r.message || r.code };
}

module.exports = { runOnce, deliver, test, _internal: { withoutFields, eventId } };
