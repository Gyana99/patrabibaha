#!/usr/bin/env node
'use strict';

/**
 * Maintenance of the background synchronization, for the person who runs the server. The admin panel
 * and the website show nothing about it. Run it in the folder of the API, with the API's .env:
 *
 *   node scripts/central-sync.js status            configuration and counts
 *   node scripts/central-sync.js test              does the main website answer and accept the key?
 *   node scripts/central-sync.js failed [n]        the latest events that were not accepted
 *   node scripts/central-sync.js member <userId>   the latest events of one member
 *   node scripts/central-sync.js log <eventNo>     the requests that were sent for one event
 *   node scripts/central-sync.js retry <eventNo>|all   send failed events again
 *   node scripts/central-sync.js resync <userId>|all   send members who agreed completely again
 *
 * retry and resync only queue the work; the running API sends it within its normal interval.
 */
const config = require('../src/config/environment');
const db = require('../src/config/database');
const outbox = require('../src/services/centralSync/outbox');
const members = require('../src/services/centralSync/members');
const worker = require('../src/services/centralSync/worker');
const sender = require('../src/services/centralSync/integrationSender');

const [cmd, arg] = process.argv.slice(2);
const site = config.centralSync.siteId;
const FAILED = "status IN ('failed', 'refused', 'conflict')";
const COLUMNS = 'id, event_type, user_id, source_id, status, attempts, last_code, last_error, created_at, sent_at';

const show = (rows) => (rows.length ? console.table(rows) : console.log('nothing found'));
function need(value, what) {
  if (!value) throw new Error(`${what} is missing; see the comment at the top of this file`);
  return value;
}
const eventNo = () => {
  if (!/^[1-9]\d*$/.test(need(arg, 'the event number'))) throw new Error('the event number must be a whole number');
  return Number(arg);
};

const COMMANDS = {
  async status() {
    const problems = worker.configProblems();
    console.log(`website: ${site || '-'}\nstate: ${problems.length ? problems.join(' ') : 'ready'}`);
    show(await db.query(`SELECT status, COUNT(*) AS events, MAX(sent_at) AS last_sent FROM ${outbox.TABLE} WHERE site_id = ? GROUP BY status`, [site]));
    show(await db.query(`SELECT SUM(consent_profile = 1) AS sharing, SUM(central_member_id IS NOT NULL) AS connected, MAX(last_sync_at) AS last_sync FROM ${members.TABLE} WHERE site_id = ?`, [site]));
  },
  async test() {
    const r = await sender.test();
    console.log(r.message);
    if (!r.ok) process.exitCode = 1;
  },
  async failed() {
    show(await db.query(`SELECT ${COLUMNS} FROM ${outbox.TABLE} WHERE site_id = ? AND ${FAILED} ORDER BY id DESC LIMIT ${Math.min(500, Number(arg) || 50)}`, [site]));
  },
  async member() {
    show(await db.query(`SELECT ${COLUMNS} FROM ${outbox.TABLE} WHERE site_id = ? AND user_id = ? ORDER BY id DESC LIMIT 100`, [site, need(arg, 'the member id')]));
  },
  async log() {
    show(await db.query('SELECT id, activity, record_id, http_status, result, code, message, created_at FROM central_sync_log WHERE site_id = ? AND outbox_id = ? ORDER BY id LIMIT 200', [site, eventNo()]));
  },
  async retry() {
    const one = need(arg, 'the event number or "all"') !== 'all';
    const r = await db.query(
      `UPDATE ${outbox.TABLE} SET status = 'pending', attempts = 0, next_attempt_at = CURRENT_TIMESTAMP, last_error = NULL WHERE site_id = ? AND ${FAILED}${one ? ' AND id = ?' : ''}`,
      one ? [site, eventNo()] : [site]
    );
    console.log(`${r.affectedRows} event(s) will be sent again`);
  },
  async resync() {
    const one = need(arg, 'the member id or "all"') !== 'all';
    const rows = await db.query(
      `SELECT m.user_id FROM ${members.TABLE} m JOIN user_info u ON u.user_id = m.user_id WHERE m.site_id = ? AND m.consent_profile = 1${one ? ' AND m.user_id = ?' : ''}
        AND NOT EXISTS (SELECT 1 FROM ${outbox.TABLE} o WHERE o.user_id = m.user_id AND o.site_id = m.site_id AND o.event_type = 'MEMBER_SYNC' AND o.status = 'pending') ORDER BY m.user_id`,
      one ? [site, arg] : [site]
    );
    for (const m of rows) {
      // eslint-disable-next-line no-await-in-loop
      await outbox.record(db, { type: 'MEMBER_SYNC', userId: m.user_id, sourceTable: 'user_info', sourceId: m.user_id });
    }
    console.log(rows.length || !one ? `${rows.length} member(s) queued` : 'nothing queued: the member has not agreed to share the profile, does not exist or is already queued');
  },
};

(async () => {
  if (!Object.prototype.hasOwnProperty.call(COMMANDS, String(cmd))) throw new Error('Usage: see the comment at the top of scripts/central-sync.js');
  if (!(await members.installed())) throw new Error('Run the database update 20261227_central_sync_members.sql first.');
  await COMMANDS[cmd]();
})()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());
