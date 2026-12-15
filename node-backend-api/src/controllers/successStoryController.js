'use strict';

/**
 * Port of successStoryConlroller::successStory (public).
 * Members submit stories (id empty -> insert). Editing an existing story (id > 0) also
 * publishes it (status = 1), so that branch now needs an admin token.
 */
const db = require('../config/database');
const storage = require('../services/fileStorageService');
const php = require('../utils/php');
const { HttpError } = require('../utils/httpError');
const { send } = require('../utils/response');
const { rawObj } = require('../helpers/input');
const { isAdmin } = require('../middleware/jwtAuth');

const FIELDS = ['life_after_marriage', 'login_name', 'marriage_date', 'our_wedding_day', 'partner_name', 'ring_exchange_date', 'the_proposal', 'how_we_met'];

function undefinedResult() {
  return new HttpError(500, 'Undefined variable $user_arr', { expose: false });
}

/** PHP 8 `$id > 0` */
function greaterThanZero(id) {
  if (typeof id === 'number') return id > 0;
  if (typeof id === 'boolean') return id;
  if (php.isNumericString(String(id))) return Number(id) > 0;
  return String(id) > '0';
}

async function savePhoto(dataUri) {
  const parsed = storage.parseDataUri(dataUri);
  if (!parsed) throw new HttpError(500, 'Undefined array key 1', { expose: false });
  const name = `${php.uniqid()}.${parsed.ext}`;
  if (!(await storage.writeFile('successstory', name, parsed.buffer))) throw undefinedResult();
  return name;
}

async function insertStory(values, extra = {}) {
  const row = { ...values, ...extra };
  const cols = Object.keys(row);
  const r = await db.query(
    `INSERT INTO success_story_by_user (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    cols.map((c) => row[c])
  );
  return r.affectedRows > 0;
}

async function updateStory(id, values, extra) {
  const row = { ...values, ...extra };
  const cols = Object.keys(row);
  const r = await db.query(`UPDATE success_story_by_user SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => row[c]), id]);
  return r.changedRows > 0;
}

async function successStory(req, res) {
  const data = rawObj(req);
  const get = (k) => (data && typeof data === 'object' && data[k] !== undefined && data[k] !== null ? data[k] : '');
  const values = {
    life_after_marriage: get('life_after_marriage'),
    login_name: get('login_name'),
    marriage_date: get('marriage_date'),
    our_wedding_day: get('our_edding_day'),
    partner_name: get('partner_name'),
    ring_exchange_date: get('ring_exchange_date'),
    the_proposal: get('the_proposal'),
    how_we_met: get('how_we_met'),
  };
  const id = get('id');
  const photo = get('wedding_photo');
  const loginId = get('login_id');
  const hasExistingFile = typeof photo === 'string' && photo.includes('.') && !photo.startsWith('data:');

  if (php.looseEquals(id, '')) {
    const file = await savePhoto(photo);
    const ok = await insertStory(values, { wedding_photo: file, login_id: loginId });
    return send(res, ok ? { success: true, message: 'Data inserted successfully' } : { success: false, message: 'Data not inserted successfully' });
  }

  if (greaterThanZero(id)) {
    if (!isAdmin(req)) return send(res, { error: 'Token not provided' }, 401);
    if (typeof photo === 'string' && photo.includes('.') && hasExistingFile) {
      const ok = await updateStory(id, values, { status: 1 });
      return send(res, ok ? { success: true, message: 'Data Updated successfully' } : { success: false, message: 'Data not inserted successfully' });
    }
    const file = await savePhoto(photo);
    const ok = await updateStory(id, values, { wedding_photo: file, status: 1 });
    return send(res, ok ? { success: true, message: 'Data inserted successfully' } : { success: false, message: 'Data not inserted successfully' });
  }

  // id <= 0: insert without login_id
  if (hasExistingFile) {
    const ok = await insertStory(values);
    return send(res, ok ? { success: true, message: 'Data inserted successfully' } : { success: false, message: 'Data not inserted successfully' });
  }
  const file = await savePhoto(photo);
  const ok = await insertStory(values, { wedding_photo: file });
  if (ok === undefined) throw undefinedResult();
  return send(res, ok ? { success: true, message: 'Data inserted successfully' } : { success: false, message: 'Data not inserted successfully' });
}

module.exports = { successStory, FIELDS };
