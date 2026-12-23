'use strict';

/**
 * Turns one outbox event into the requests of the integration API, from this website's current,
 * approved data. The first event of a member who is not on ChoiceMarriage yet sends the member
 * completely (registration, approval, approved photos and documents); so do MEMBER_SYNC and a new consent.
 *
 * A step is { activity, method, path, recordId?, json?, form?, file?: { field, path } }.
 *   optional: a missing file skips only this step
 *   gone:     "not found there" is the wished result (removals)
 */
const fs = require('fs');
const config = require('../../config/environment');
const db = require('../../config/database');
const storage = require('../fileStorageService');
const watermark = require('../watermarkService');
const { SECTIONS, DOCUMENTS } = require('./shared');

/** Nothing to send, and that is right: consent missing, record gone or no longer approved. */
class Skip extends Error {}

const MD5 = /^[a-f0-9]{32}$/i;
/** The stored login hash, only where both sides are set up to share it. */
const sharedHash = (m) => (config.centralSync.sendPasswords && MD5.test(String(m.auth.auth_password || '')) ? m.auth.auth_password : null);
const sendsDocuments = (consent) => config.centralSync.sendDocuments && Number(consent.consent_documents) === 1;
const one = async (sql, params) => (await db.query(sql, params))[0] || null;
const blank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const base = (name) => String(name || '').split(/[\\/]/).pop();
const userPath = (id, rest = '') => `/users/${encodeURIComponent(id)}${rest}`;

async function member(userId) {
  const info = await one('SELECT *, CAST(status AS UNSIGNED) AS st, CAST(deleted AS UNSIGNED) AS del FROM user_info WHERE user_id = ? LIMIT 1', [userId]);
  const auth = await one('SELECT auth_email, auth_phone_no, auth_password FROM auth_user WHERE auth_ID = ? LIMIT 1', [userId]);
  if (!info || !auth) throw new Skip('the member no longer exists on this website');
  return { info, auth, approved: info.user_status === 'Approved', visible: Number(info.st) === 1 && Number(info.del) === 1 };
}

async function sections(userId, info) {
  const out = {};
  for (const [table, s] of Object.entries(SECTIONS)) {
    // eslint-disable-next-line no-await-in-loop
    const row = table === 'user_info' ? info : await one(`SELECT * FROM ${table} WHERE \`${s.key}\` = ? LIMIT 1`, [userId]);
    if (!row) continue;
    const data = {};
    for (const c of s.columns) {
      if (row[c] === undefined || (blank(row[c]) && (s.notEmpty || []).includes(c))) continue;
      data[c] = blank(row[c]) ? null : row[c];
    }
    if (Object.keys(data).length) out[table] = data;
  }
  return out;
}

function account({ info, auth }) {
  const a = {
    auth_email: auth.auth_email || info.user_email,
    auth_phone_no: auth.auth_phone_no || info.user_phone_no,
    country_code: info.country_code,
    user_whatsapp_no: info.user_whatsapp_no,
    whats_app_c_code: info.whats_app_c_code,
    user_gender: info.user_gender,
  };
  return Object.fromEntries(Object.entries(a).filter(([, v]) => !blank(v)).map(([k, v]) => [k, String(v)]));
}

// ------------------------------------------------------------------ steps

const profileStep = async (id, m) => ({ activity: 'PROFILE_UPDATE', method: 'PUT', path: userPath(id, '/profile'), json: await sections(id, m.info) });
const accountStep = (id, m) => ({ activity: 'ACCOUNT_UPDATE', method: 'PATCH', path: userPath(id, '/account'), json: account(m) });
const credentialSteps = (id, m) =>
  sharedHash(m) ? [{ activity: 'CREDENTIAL_UPDATE', method: 'PATCH', path: userPath(id, '/credentials'), json: { auth_password: sharedHash(m) } }] : [];

/** Which documents this website verified: the states only, never a file, its name or its id. */
async function verificationStep(id) {
  const json = {};
  for (const [table, doc] of Object.entries(DOCUMENTS)) {
    // eslint-disable-next-line no-await-in-loop
    const d = await one(`SELECT *, CAST(status AS UNSIGNED) AS verified FROM ${table} WHERE user_ID = ? ORDER BY id DESC LIMIT 1`, [id]); // review_status is an optional column
    json[doc.verification] = !d ? 'none' : Number(d.verified) === 1 ? 'approved' : d.review_status === 'rejected' ? 'rejected' : 'pending';
  }
  return { activity: 'VERIFICATION_UPDATE', method: 'PATCH', path: userPath(id, '/verification'), json };
}
const statusStep = (id, active, reason) => ({ activity: 'ACCOUNT_STATUS', method: 'PATCH', path: userPath(id, '/status'), json: { status: active ? 'active' : 'inactive', ...(reason ? { reason } : {}) } });
const approvalStep = (id) => ({ activity: 'INITIAL_APPROVAL', method: 'PATCH', path: userPath(id, '/initial-approval'), json: { status: 'approved' } });

async function registerStep(id, m, consent) {
  const { user_info: info, ...rest } = await sections(id, m.info);
  const { auth_email: email, auth_phone_no: phone, ...contact } = account(m);
  return {
    activity: 'USER_REGISTER',
    method: 'POST',
    path: '/users/register',
    json: {
      userId: id,
      consent: { profileSharing: true, documentSharing: sendsDocuments(consent), acceptedAt: `${String(consent.consent_at).replace(' ', 'T')}Z` },
      auth_user: { auth_email: email, auth_phone_no: phone, ...(sharedHash(m) ? { auth_password: sharedHash(m) } : {}) },
      ...rest,
      user_info: { ...info, ...contact },
    },
  };
}

function filePath(folder, name) {
  if (!base(name)) return null;
  // the picture without this website's watermark when it was kept: ChoiceMarriage draws its own
  const places = folder ? [[folder]] : [[watermark.ORIGINALS], []];
  for (const p of places) {
    const full = storage.safePath(...p, base(name));
    if (fs.existsSync(full)) return full;
  }
  return null;
}

function photoSteps(id, p, info, optional = false) {
  const file = filePath('', p.file);
  if (!file) {
    if (optional) return [{ activity: 'PHOTO_UPLOAD', recordId: String(p.id), skip: 'the photo file is missing on this website' }];
    throw Object.assign(new Error('The photo file is missing on this website.'), { permanent: true });
  }
  const at = userPath(id, `/photos/${p.id}`);
  const isProfilePhoto = base(info.user_profile_image) === base(p.file);
  return [
    { activity: 'PHOTO_UPLOAD', method: 'POST', path: userPath(id, '/photos'), recordId: String(p.id), form: { photoId: String(p.id) }, file: { field: 'file', path: file } },
    { activity: 'PHOTO_APPROVAL', method: 'PATCH', path: `${at}/approval`, recordId: String(p.id), json: { status: 'approved', ...(isProfilePhoto ? { isProfilePhoto: true } : {}) } },
  ];
}

function documentSteps(id, table, d, consent, optional = false) {
  const doc = DOCUMENTS[table];
  const file = filePath(doc.folder, d.ID_image);
  if (!file) {
    if (optional) return [{ activity: doc.upload, recordId: String(d.id), skip: 'the document file is missing on this website' }];
    throw Object.assign(new Error('The document file is missing on this website.'), { permanent: true });
  }
  return [
    {
      activity: doc.upload, method: 'POST', path: userPath(id, `/${doc.path}`), recordId: String(d.id), file: { field: 'file', path: file },
      form: { documentId: String(d.id), documentConsent: 'true', consentAcceptedAt: `${String(consent.consent_at).replace(' ', 'T')}Z` },
    },
    { activity: doc.approval, method: 'PATCH', path: userPath(id, `/${doc.path}/approval`), recordId: String(d.id), json: { documentId: String(d.id), status: 'approved' } },
  ];
}

/** Everything about one member. A pending member is registered as pending, without photos and documents. */
async function full(id, consent) {
  const m = await member(id);
  const steps = [];
  if (!consent.central_member_id) {
    if (!m.visible) throw new Skip('the member is not published on this website');
    steps.push(await registerStep(id, m, consent));
  } else {
    steps.push(await profileStep(id, m), accountStep(id, m), ...credentialSteps(id, m), statusStep(id, m.visible));
  }
  steps.push(await verificationStep(id));
  if (!m.approved || !m.visible) return steps;
  steps.push(approvalStep(id));
  for (const p of await db.query("SELECT id, user_profile_images AS file FROM user_profile_images WHERE user_ID = ? AND status = 'approved' ORDER BY id", [id])) steps.push(...photoSteps(id, p, m.info, true));
  if (sendsDocuments(consent)) {
    for (const table of Object.keys(DOCUMENTS)) {
      // eslint-disable-next-line no-await-in-loop
      const d = await one(`SELECT id, ID_image, CAST(status AS UNSIGNED) AS status FROM ${table} WHERE user_ID = ? ORDER BY id DESC LIMIT 1`, [id]);
      if (d && Number(d.status) === 1) steps.push(...documentSteps(id, table, d, consent, true));
    }
  }
  return steps;
}

const documentOf = (type, key) => Object.keys(DOCUMENTS).find((t) => DOCUMENTS[t][key] === type);

/**
 * @param {object} e        outbox row
 * @param {object|null} c   central_sync_member row
 * @returns {Promise<{full: boolean, steps: object[]}>}
 */
async function plan(e, c) {
  const id = e.user_id;
  const known = Boolean(c && c.central_member_id);
  const agreed = Boolean(c && Number(c.consent_profile) === 1);
  const steps = (...list) => ({ full: false, steps: list });

  // removals: also after the consent was withdrawn, but only for members ChoiceMarriage has
  const rejectedTable = documentOf(e.event_type, 'rejected');
  if (e.event_type === 'DELETE_REQUEST_ACCEPTED' || e.event_type === 'PHOTO_REMOVED' || rejectedTable) {
    if (!known) throw new Skip('the member is not on ChoiceMarriage');
    if (e.event_type === 'DELETE_REQUEST_ACCEPTED') return steps({ activity: 'USER_DELETE', method: 'DELETE', path: userPath(id), gone: true });
    if (e.event_type === 'PHOTO_REMOVED') return steps({ activity: 'PHOTO_DELETE', method: 'DELETE', path: userPath(id, `/photos/${encodeURIComponent(e.source_id)}`), recordId: e.source_id, gone: true });
    if (!config.centralSync.sendDocuments) return steps({ ...(await verificationStep(id)), gone: true });
    const doc = DOCUMENTS[rejectedTable];
    const now = await one(`SELECT CAST(status AS UNSIGNED) AS status FROM ${rejectedTable} WHERE id = ? AND user_ID = ? LIMIT 1`, [e.source_id, id]);
    if (now && Number(now.status) === 1) throw new Skip('the document is verified again');
    const reason = e.snapshot ? JSON.parse(e.snapshot).reason : null;
    return steps({ activity: doc.approval, method: 'PATCH', path: userPath(id, `/${doc.path}/approval`), recordId: e.source_id, json: { documentId: String(e.source_id), status: 'rejected', ...(reason ? { reason } : {}) }, gone: true }, { ...(await verificationStep(id)), gone: true });
  }
  if (!agreed) {
    if (known && ['CONSENT_UPDATED', 'MEMBER_SYNC', 'MEMBER_STATUS_CHANGED'].includes(e.event_type)) return steps({ ...statusStep(id, false, 'The member no longer shares the profile'), gone: true });
    throw new Skip('the member has not agreed to appear on ChoiceMarriage');
  }
  if (!known || e.event_type === 'CONSENT_UPDATED' || e.event_type === 'MEMBER_SYNC') return { full: true, steps: await full(id, c) };

  const m = await member(id);
  switch (e.event_type) {
    case 'MEMBER_REGISTERED':
    case 'PROFILE_UPDATED':
    case 'ACCOUNT_INFORMATION_UPDATED':
      return steps(await profileStep(id, m));
    case 'MEMBER_APPROVED':
      return { full: true, steps: await full(id, c) };
    case 'MEMBER_STATUS_CHANGED':
      // published again: also what was approved in the meantime
      return m.visible ? { full: true, steps: await full(id, c) } : steps(statusStep(id, false, 'Unpublished by the website'));
    case 'GENDER_UPDATED':
    case 'EMAIL_UPDATED':
    case 'MOBILE_UPDATED':
    case 'WHATSAPP_UPDATED':
      return steps(accountStep(id, m));
    case 'PASSWORD_UPDATED': {
      const s = credentialSteps(id, m);
      if (!s.length) throw new Skip('passwords are not shared with ChoiceMarriage');
      return steps(...s);
    }
    case 'PHOTO_APPROVED': {
      const p = await one('SELECT id, user_profile_images AS file, status FROM user_profile_images WHERE id = ? AND user_ID = ? LIMIT 1', [e.source_id, id]);
      if (!p || String(p.status) !== 'approved') throw new Skip('the photo is no longer approved');
      return steps(...photoSteps(id, p, m.info));
    }
    default: {
      const table = documentOf(e.event_type, 'approved');
      if (!table) throw new Skip('this kind of record is not part of the integration');
      if (!sendsDocuments(c)) return steps(await verificationStep(id));
      const d = await one(`SELECT id, ID_image, CAST(status AS UNSIGNED) AS status FROM ${table} WHERE id = ? AND user_ID = ? LIMIT 1`, [e.source_id, id]);
      if (!d || Number(d.status) !== 1) throw new Skip('the document is no longer verified');
      return steps(...documentSteps(id, table, d, c), await verificationStep(id));
    }
  }
}

module.exports = { plan, Skip, _internal: { sections, account } };
