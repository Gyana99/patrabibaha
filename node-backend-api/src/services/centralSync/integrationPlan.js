'use strict';

/**
 * Turns one outbox event into the requests of the integration API, from this website's current,
 * approved data. The first event of a member who is not on ChoiceMarriage yet sends the member
 * completely (registration, approval, approved photos and documents); so do MEMBER_SYNC and a new consent.
 *
 * A step is { activity, method, path, recordId?, json?, form?, file?: { field, path } }. json together with a
 * file travels as the form field "payload".
 *   optional: when it is refused, the next steps are still sent
 *   gone:     "not found there" is the wished result (removals)
 */
const fs = require('fs');
const config = require('../../config/environment');
const db = require('../../config/database');
const storage = require('../fileStorageService');
const watermark = require('../watermarkService');
const stories = require('../successStoryService');
const { SECTIONS, DOCUMENTS, CHANGES } = require('./shared');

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

/** The state of each document and the reason of a rejection: never a file, its name or its id. */
async function verificationStep(id) {
  const json = {};
  const reasons = {};
  for (const [table, doc] of Object.entries(DOCUMENTS)) {
    // eslint-disable-next-line no-await-in-loop
    const d = await one(`SELECT *, CAST(status AS UNSIGNED) AS verified FROM ${table} WHERE user_ID = ? ORDER BY id DESC LIMIT 1`, [id]); // review_status is an optional column
    json[doc.verification] = !d ? 'none' : Number(d.verified) === 1 ? 'approved' : d.review_status === 'rejected' ? 'rejected' : 'pending';
    if (json[doc.verification] === 'rejected' && !blank(d.review_note)) reasons[doc.verification] = String(d.review_note).slice(0, 500);
  }
  if (Object.keys(reasons).length) json.reasons = reasons;
  return { activity: 'VERIFICATION_UPDATE', method: 'PATCH', path: userPath(id, '/verification'), json };
}
const statusStep = (id, active, reason) => ({ activity: 'ACCOUNT_STATUS', method: 'PATCH', path: userPath(id, '/status'), json: { status: active ? 'active' : 'inactive', ...(reason ? { reason } : {}) } });
const approvalStep = (id, status = 'approved') => ({ activity: 'INITIAL_APPROVAL', method: 'PATCH', path: userPath(id, '/initial-approval'), json: { status } });
const utc = (v) => (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(String(v || '')) && !String(v).startsWith('0000') ? `${String(v).slice(0, 19).replace(' ', 'T')}Z` : null);
const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => !blank(v)));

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

/** The photo and its state here: waiting, approved (and main picture) or rejected with the reason. */
function photoSteps(id, p, info, optional = false) {
  const file = filePath('', p.file);
  const rejected = p.status === 'reject';
  const reject = { activity: 'PHOTO_APPROVAL', method: 'PATCH', path: userPath(id, `/photos/${p.id}/approval`), recordId: String(p.id), gone: true, json: { status: 'rejected', ...(blank(p.review_note) ? {} : { reason: String(p.review_note).slice(0, 500) }) } };
  if (!file) {
    if (rejected) return [reject];
    if (optional) return [{ activity: 'PHOTO_UPLOAD', recordId: String(p.id), skip: 'the photo file is missing on this website' }];
    throw Object.assign(new Error('The photo file is missing on this website.'), { permanent: true });
  }
  const at = userPath(id, `/photos/${p.id}`);
  const isProfilePhoto = base(info.user_profile_image) === base(p.file);
  const upload = { activity: 'PHOTO_UPLOAD', method: 'POST', path: userPath(id, '/photos'), recordId: String(p.id), form: { photoId: String(p.id) }, file: { field: 'file', path: file } };
  if (rejected) return [upload, reject];
  if (p.status !== 'approved') return [upload];
  return [
    upload,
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

/** A success story with its photo and state. */
async function storyStep(id, storyId) {
  const review = await stories.reviewReady();
  const s = await one(`SELECT s.*, ${stories.approvalSql(review)} AS approval, CAST(s.status AS UNSIGNED) AS shown FROM ${stories.TABLE} s WHERE s.id = ? AND s.login_id = ? LIMIT 1`, [storyId, id]);
  if (!s) return null;
  const text = (v, max) => stories.cleanText(v, max);
  const file = filePath(stories.PHOTO_FOLDER, s.wedding_photo);
  return {
    activity: 'SUCCESS_STORY', method: 'PUT', path: userPath(id, `/success-stories/${s.id}`), recordId: String(s.id),
    json: {
      status: s.approval, published: s.approval === 'approved' && Number(s.shown) === 1,
      ...given({ reason: s.approval === 'rejected' ? s.review_note : null, submittedAt: utc(s.created_At), partnerUserId: s.partner_id }),
      story: given({
        login_name: text(s.login_name, stories.NAME_MAX), partner_name: text(s.partner_name, stories.NAME_MAX), marriage_date: stories.validDate(s.marriage_date), ring_exchange_date: stories.validDate(s.ring_exchange_date),
        ...Object.fromEntries(stories.TEXT_FIELDS.map((f) => [f, text(s[f], stories.TEXT_MAX)])),
      }),
    },
    ...(file ? { file: { field: 'photo', path: file } } : {}),
  };
}
const storyDeleteStep = (id, storyId) => ({ activity: 'SUCCESS_STORY_DELETE', method: 'DELETE', path: userPath(id, `/success-stories/${encodeURIComponent(storyId)}`), recordId: String(storyId), gone: true });
const storiesOf = (id) => db.query(`SELECT id FROM ${stories.TABLE} WHERE login_id = ? ORDER BY id`, [id]);

/** A request to change e-mail, mobile, WhatsApp or gender with its decision. The value in use travels with accountStep. */
async function changeStep(id, table, requestId) {
  const c = CHANGES[table];
  const r = await one(`SELECT *, CAST(change_states AS UNSIGNED) AS done FROM ${table} WHERE id = ? AND user_id = ? LIMIT 1`, [requestId, id]);
  if (!r) return null;
  const status = !Number(r.done) ? 'pending' : r.review_status === 'rejected' ? 'rejected' : 'approved';
  return {
    activity: 'CHANGE_REQUEST', method: 'PUT', path: userPath(id, `/change-requests/${r.id}`), recordId: String(r.id),
    json: { kind: c.kind, status, requested: String(r[c.to] ?? ''), ...given({ previous: r[c.from] === null ? null : String(r[c.from]), countryCode: c.code && r.c_code ? String(r.c_code) : null, reason: status === 'rejected' ? r.review_note : null, requestedAt: utc(r.created_At) }) },
  };
}

/** A delete request that waits or was rejected. The accepted one is the deletion itself. */
async function deleteRequestStep(id, requestId, state = null) {
  const r = await one('SELECT *, CAST(states AS UNSIGNED) AS done FROM user_delete_request WHERE request_id = ? AND user_id = ? LIMIT 1', [requestId, id]);
  if (!r || (!state && Number(r.done) === 1)) return null;
  const status = state || (r.review_status === 'rejected' ? 'rejected' : 'pending');
  return {
    activity: 'DELETE_REQUEST', method: 'PUT', path: userPath(id, `/delete-requests/${r.request_id}`), recordId: String(r.request_id),
    json: { status, ...given({ cause: r.user_cause ? String(r.user_cause).slice(0, 2000) : null, reason: status === 'rejected' ? r.review_note : null, requestedAt: utc(r.created_At) }) },
  };
}

/** What still waits for a review here, and the member's stories. */
async function openSteps(id) {
  const steps = [];
  /* eslint-disable no-await-in-loop */
  for (const s of await storiesOf(id)) steps.push(await storyStep(id, s.id));
  for (const table of Object.keys(CHANGES)) for (const r of await db.query(`SELECT id FROM ${table} WHERE user_id = ? AND change_states = 0 ORDER BY id`, [id])) steps.push(await changeStep(id, table, r.id));
  for (const r of await db.query('SELECT request_id AS id FROM user_delete_request WHERE user_id = ? AND states = 0 ORDER BY request_id DESC LIMIT 1', [id])) steps.push(await deleteRequestStep(id, r.id));
  /* eslint-enable no-await-in-loop */
  return steps.filter(Boolean);
}

/** Everything about one member. A pending member is registered as pending. */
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
  if (m.approved && m.visible) steps.push(approvalStep(id));
  else if (m.info.user_status === 'Rejected') steps.push(approvalStep(id, 'rejected'));
  if (!m.visible) return steps;
  for (const p of await db.query("SELECT id, user_profile_images AS file, COALESCE(status, 'pending') AS status FROM user_profile_images WHERE user_ID = ? AND COALESCE(status, 'pending') <> 'reject' ORDER BY id", [id])) steps.push(...photoSteps(id, p, m.info, true));
  steps.push(...(await openSteps(id)));
  if (m.approved && sendsDocuments(consent)) {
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
  if (['DELETE_REQUEST_ACCEPTED', 'PHOTO_REMOVED', 'SUCCESS_STORY_REMOVED'].includes(e.event_type) || rejectedTable) {
    if (!known) throw new Skip('the member is not on ChoiceMarriage');
    if (e.event_type === 'DELETE_REQUEST_ACCEPTED') {
      // the request first, so that it appears there as approved; the deletion never waits for it
      const request = e.source_table === 'user_delete_request' ? await deleteRequestStep(id, e.source_id, 'pending') : null;
      return steps(...(request ? [{ ...request, gone: true, optional: true }] : []), { activity: 'USER_DELETE', method: 'DELETE', path: userPath(id), gone: true });
    }
    if (e.event_type === 'SUCCESS_STORY_REMOVED') return steps(storyDeleteStep(id, e.source_id));
    if (e.event_type === 'PHOTO_REMOVED') return steps({ activity: 'PHOTO_DELETE', method: 'DELETE', path: userPath(id, `/photos/${encodeURIComponent(e.source_id)}`), recordId: e.source_id, gone: true });
    // a file that was shared earlier goes with this state
    return steps({ ...(await verificationStep(id)), gone: true });
  }
  if (!agreed) {
    if (known && ['CONSENT_UPDATED', 'MEMBER_SYNC', 'MEMBER_STATUS_CHANGED'].includes(e.event_type)) return steps({ ...statusStep(id, false, 'The member no longer shares the profile'), gone: true }, ...(await storiesOf(id)).map((s) => storyDeleteStep(id, s.id)));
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
    case 'WHATSAPP_UPDATED': {
      const request = CHANGES[e.source_table] ? await changeStep(id, e.source_table, e.source_id) : null;
      return steps(accountStep(id, m), ...(request ? [request] : []));
    }
    case 'CHANGE_REQUESTED':
    case 'CHANGE_REQUEST_REJECTED': {
      const request = CHANGES[e.source_table] ? await changeStep(id, e.source_table, e.source_id) : null;
      if (!request) throw new Skip('the request no longer exists');
      return steps(...(request.json.status === 'approved' ? [accountStep(id, m)] : []), request);
    }
    case 'DELETE_REQUESTED':
    case 'DELETE_REQUEST_REJECTED': {
      const request = await deleteRequestStep(id, e.source_id);
      if (!request) throw new Skip('the request no longer exists or was accepted');
      return steps(request);
    }
    case 'SUCCESS_STORY_APPROVED':
    case 'SUCCESS_STORY_CHANGED': {
      const story = await storyStep(id, e.source_id);
      if (!story) throw new Skip('the story no longer exists');
      return steps(story);
    }
    case 'PASSWORD_UPDATED': {
      const s = credentialSteps(id, m);
      if (!s.length) throw new Skip('passwords are not shared with ChoiceMarriage');
      return steps(...s);
    }
    case 'PHOTO_UPLOADED':
    case 'PHOTO_REJECTED':
    case 'PHOTO_APPROVED': {
      const p = await one('SELECT *, user_profile_images AS file FROM user_profile_images WHERE id = ? AND user_ID = ? LIMIT 1', [e.source_id, id]);
      if (!p) throw new Skip('the photo no longer exists');
      return steps(...photoSteps(id, p, m.info));
    }
    default: {
      const table = documentOf(e.event_type, 'approved') || documentOf(e.event_type, 'uploaded');
      if (!table) throw new Skip('this kind of record is not part of the integration');
      if (!sendsDocuments(c)) return steps(await verificationStep(id));
      const d = await one(`SELECT id, ID_image, CAST(status AS UNSIGNED) AS status FROM ${table} WHERE id = ? AND user_ID = ? LIMIT 1`, [e.source_id, id]);
      if (!d || Number(d.status) !== 1) return steps(await verificationStep(id));
      return steps(...documentSteps(id, table, d, c), await verificationStep(id));
    }
  }
}

module.exports = { plan, Skip, _internal: { sections, account } };
