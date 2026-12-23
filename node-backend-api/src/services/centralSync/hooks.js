'use strict';

/**
 * Profile edits made through the generic save / update routes (/save, /update ...): when shared
 * columns of user_info / user_religion / user_education_occupations changed, one event per member is recorded.
 *   member editing their own profile (memberWriteGuard allows only their own row) -> PROFILE_UPDATED
 *   admin editing a member                                                       -> ACCOUNT_INFORMATION_UPDATED
 * Verified fields (gender, e-mail, phone, WhatsApp) cannot change here for members and travel only
 * with their approval events.
 */
const db = require('../../config/database');
const qb = require('../../helpers/queryBuilder');
const logger = require('../../utils/logger');
const outbox = require('./outbox');
const { PROFILE_FIELDS, RELIGION_FIELDS, EDUCATION_FIELDS } = require('./events');
const { SECTIONS, DOCUMENTS, REQUESTS } = require('./shared');

const SHARED = {
  user_info: { id: 'user_id', fields: PROFILE_FIELDS },
  user_religion: { id: 'user_ID', fields: RELIGION_FIELDS },
  user_education_occupations: { id: 'user_ID', fields: EDUCATION_FIELDS },
};
const MAX_MEMBERS = 50;

async function afterGenericUpdate(req, table, data, where) {
  try {
    const t = SHARED[table];
    if (!t || !outbox.active() || outbox.integration() || !data || typeof data !== 'object') return;
    if (!Object.keys(data).some((k) => t.fields.includes(k))) return;
    const params = [];
    const w = qb.buildWhereClause(where, [], params);
    if (!w) return;
    const rows = await db.query(`SELECT DISTINCT ${db.escapeId(t.id)} AS id FROM ${db.escapeId(table)}${w} LIMIT ${MAX_MEMBERS}`, params);
    const admin = req.auth && req.auth.loginFrom === 'ADMIN';
    for (const r of rows) {
      if (!r.id) continue;
      await outbox.record(db, { type: admin ? 'ACCOUNT_INFORMATION_UPDATED' : 'PROFILE_UPDATED', userId: String(r.id), sourceTable: 'user_info', sourceId: String(r.id), req });
    }
  } catch (e) {
    logger.error(`[central-sync] profile update event not recorded: ${e.code || e.message}`);
  }
}

/** A section saved for the first time (/save): same event as an update of that member. */
async function afterGenericSave(req, table, row) {
  const t = SHARED[table];
  if (!t || !row || typeof row !== 'object' || !row[t.id]) return;
  await afterGenericUpdate(req, table, row, { [t.id]: row[t.id] });
}

// ------------------------------------------------------------------ integration protocol

const SECTION_OWNER = Object.fromEntries(Object.entries(SECTIONS).filter(([t]) => t !== 'user_info').map(([t, s]) => [t, s.key]));
const MEMBER_LIMIT = 500;
const isOn = (v) => Number(Buffer.isBuffer(v) ? v[0] : v) === 1;

/** Events of a change to one user_info row, by the columns that were written. */
function userInfoEvents(data, admin) {
  const has = (...cols) => cols.some((c) => c in data);
  const out = [];
  if (admin && has('user_status')) out.push('MEMBER_SYNC');
  if (has('status', 'deleted')) out.push('MEMBER_STATUS_CHANGED');
  if (has(...SECTIONS.user_info.columns)) out.push(admin ? 'ACCOUNT_INFORMATION_UPDATED' : 'PROFILE_UPDATED');
  if (has('user_gender', 'user_email', 'user_phone_no', 'country_code', 'user_whatsapp_no', 'whats_app_c_code')) out.push('GENDER_UPDATED');
  return out;
}

/**
 * A write of the generic endpoints together with its outbox events, in one transaction. Tables that are
 * not shared, and websites without the integration, run the statement as before.
 * @param {{table: string, where?: object, ids?: any[], idColumn?: string, row?: object|null, data?: object, remove?: boolean}} o
 * @param {(handle: {query: Function}) => Promise<any>} write
 */
async function tracked(req, o, write) {
  const table = String(o.table).toLowerCase();
  const request = REQUESTS[table];
  const owner = request ? request.owner : table === 'user_info' ? 'user_id' : table === 'user_profile_images' || DOCUMENTS[table] ? 'user_ID' : SECTION_OWNER[table];
  if (!owner || !outbox.active() || !outbox.integration()) return write(db);
  const admin = Boolean(req.auth && req.auth.loginFrom === 'ADMIN');

  return db.transaction(async (tx) => {
    let rows = [];
    if (o.row) rows = [{ owner: o.row[owner] === undefined ? o.row[owner.toLowerCase()] : o.row[owner] }];
    else if (o.where || o.ids) {
      // before the change: the condition may no longer match afterwards
      const params = [];
      const w = o.ids ? ` WHERE ${db.escapeId(o.idColumn)} IN (${o.ids.map(() => '?').join(', ')})` : qb.buildWhereClause(o.where, [], params);
      if (o.ids) params.push(...o.ids);
      const extra = request ? `, ${request.key} AS id` : table === 'user_profile_images' || DOCUMENTS[table] ? ', id, status' : '';
      if (w) rows = await tx.query(`SELECT ${db.escapeId(owner)} AS owner${extra} FROM ${db.escapeId(table)}${w} LIMIT ${MEMBER_LIMIT} FOR UPDATE`, params);
    }
    const result = await write(tx);
    if (!(result && (result.changedRows || (result.changedRows === undefined || o.remove || o.row ? result.affectedRows : 0)))) return result;

    if (o.row && rows[0]) rows[0].id = result.insertId;

    const seen = new Set();
    const add = async (type, userId, sourceTable, sourceId) => {
      const key = `${type}|${userId}|${sourceId}`;
      if (!userId || seen.has(key)) return;
      seen.add(key);
      await outbox.record(tx, { type, userId: String(userId), sourceTable, sourceId, req });
    };
    /* eslint-disable no-await-in-loop */
    for (const r of rows) {
      if (request) {
        const type = o.remove ? request.removed : request.event;
        if (type) await add(type, r.owner, table, r.id);
      } else if (table === 'user_info') {
        if (o.remove) await add('DELETE_REQUEST_ACCEPTED', r.owner, table, r.owner);
        else {
          for (const type of userInfoEvents(o.data || {}, admin)) await add(type, r.owner, table, r.owner);
          if (o.data && o.data.user_profile_image) {
            const p = await tx.query("SELECT id FROM user_profile_images WHERE user_ID = ? AND status = 'approved' AND user_profile_images = ? LIMIT 1", [r.owner, String(o.data.user_profile_image).split('/').pop()]);
            if (p.length) await add('PHOTO_APPROVED', r.owner, 'user_profile_images', p[0].id);
          }
        }
      } else if (table === 'user_profile_images') {
        if (o.row) await add('PHOTO_UPLOADED', r.owner, table, r.id);
        else if (o.remove) await add('PHOTO_REMOVED', r.owner, table, r.id);
        else if (o.data && 'status' in o.data) {
          // waiting again: ChoiceMarriage must not keep showing it
          const type = { approved: 'PHOTO_APPROVED', reject: 'PHOTO_REJECTED' }[o.data.status] || (r.status === 'approved' ? 'PHOTO_REMOVED' : 'PHOTO_UPLOADED');
          await add(type, r.owner, table, r.id);
        }
      } else if (DOCUMENTS[table] && (o.row || (o.data && 'ID_image' in o.data))) await add(DOCUMENTS[table].uploaded, r.owner, table, r.id);
      else if (DOCUMENTS[table]) {
        const now = !o.remove && (!o.data || !('status' in o.data) ? isOn(r.status) : isOn(o.data.status));
        if (now !== isOn(r.status)) await add(DOCUMENTS[table][now ? 'approved' : 'rejected'], r.owner, table, r.id);
      } else if (!o.remove) await add(admin ? 'ACCOUNT_INFORMATION_UPDATED' : 'PROFILE_UPDATED', r.owner, 'user_info', r.owner);
    }
    /* eslint-enable no-await-in-loop */
    return result;
  });
}

module.exports = { afterGenericUpdate, afterGenericSave, tracked };
