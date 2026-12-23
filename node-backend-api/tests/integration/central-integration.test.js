'use strict';

/**
 * This website and ChoiceMarriage end to end: this API with its own database, and the real ChoiceMarriage
 * backend as a second process with another database, talking over HTTP.
 *
 *   choicemarriage_child_sync_test   node scripts/create-sync-test-db.js <local database>
 *   CENTRAL_BACKEND_PATH             node-backend-api folder of the ChoiceMarriage repository
 *   CENTRAL_TEST_DB                  its test database (default choicemarriage_integration_test)
 *
 * Without the ChoiceMarriage code next to this repository the suite is skipped. Dummy members only; every
 * row and file made here is removed afterwards.
 */
process.env.DB_DATABASE = process.env.CHILD_SYNC_TEST_DB || 'choicemarriage_child_sync_test';

const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const crypto = require('crypto');
const { spawn } = require('child_process');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const sharp = require('sharp');
const config = require('../../src/config/environment');
const db = require('../../src/config/database');
const storage = require('../../src/services/fileStorageService');
const cryptoJsAes = require('../../src/utils/cryptoJsAes');
const php = require('../../src/utils/php');
const { createApp } = require('../../src/app');
const outbox = require('../../src/services/centralSync/outbox');
const worker = require('../../src/services/centralSync/worker');

const CENTRAL_PATH = process.env.CENTRAL_BACKEND_PATH || path.resolve(__dirname, '../../../../choicemarriage/backend/node-backend-api');
const CENTRAL_DB = process.env.CENTRAL_TEST_DB || 'choicemarriage_integration_test';
const available = fs.existsSync(path.join(CENTRAL_PATH, 'src/routes/integration.js'));
if (!available) console.warn(`ChoiceMarriage backend not found at ${CENTRAL_PATH}: end-to-end tests skipped`); // eslint-disable-line no-console
const suite = available ? describe : describe.skip;

const app = createApp();
const tag = `CI${Date.now().toString(36).toUpperCase()}`;
const token = (claims) => jwt.sign({ ...claims, exp: Math.floor(Date.now() / 1000) + 3600 }, config.jwt.secret, { noTimestamp: true });
const superAdmin = token({ user_id: `${tag}-admin`, role: 'SUPER_ADMIN', loginFrom: 'ADMIN' });
const subAdmin = token({ user_id: `${tag}-sub`, role: 'SUBADMIN', loginFrom: 'ADMIN' });
const memberToken = (id) => token({ user_id: id, role: 'user', loginFrom: 'FontendApplication' });
const SITE = { a: `${tag.toLowerCase()}-a`, b: `${tag.toLowerCase()}-b` };
const keys = {};
const saved = { ...config.centralSync };
const members = [];
const uploads = path.join(os.tmpdir(), `central-sync-test-${process.pid}`);
let central; // database handle, for checks only
let child;
let base;
let prefixAdded = false;
let countryAdded = false;
let phones = 0;
const phone = () => `7${String(Date.now()).slice(-6)}${String((phones += 1)).padStart(3, '0')}`;
const image = (r) => sharp({ create: { width: 60, height: 80, channels: 3, background: { r, g: 90, b: 40 } } }).jpeg().toBuffer();
const dataUri = async (r) => `data:image/jpeg;base64,${(await image(r)).toString('base64')}`;
const plain = (b) => (b && b.ct ? cryptoJsAes.decrypt(b) : b);
const row = async (h, sql, p) => (await h.query(sql, p))[0];

const call = async (url, body = {}, t = superAdmin, method = 'post') => {
  const r = request(app)[method](url);
  if (t) r.set('Authorization', `Bearer ${t}`);
  // the generic endpoints take the encrypted text body of the Angular apps
  const res = ['/save', '/update', '/delete', '/fetch'].includes(url) ? await r.set('Content-Type', 'text/plain').send(JSON.stringify(cryptoJsAes.encrypt(body))) : await r.send(body);
  return { http: res.status, ...plain(res.body) };
};
const centralCall = async (url, body, t = superAdmin) => plain(await (await fetch(`${base}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify(body) })).json());
const useSite = (s) => Object.assign(config.centralSync, { siteId: SITE[s], apiKey: keys[s] });

const flush = () => worker.processQueue();
const retryNow = () => db.query("UPDATE central_sync_outbox SET next_attempt_at = CURRENT_TIMESTAMP WHERE status = 'pending' AND site_id LIKE ?", [`${tag.toLowerCase()}%`]);
const events = (id) => db.query('SELECT * FROM central_sync_outbox WHERE user_id = ? ORDER BY id', [id]);
const last = async (id) => (await events(id)).pop();
const mapping = (id) => row(db, 'SELECT * FROM central_sync_member WHERE user_id = ?', [id]);
const there = async (id) => {
  const m = await row(central, 'SELECT * FROM sync_member_map WHERE source_member_id = ? AND site_id IN (?, ?)', [id, SITE.a, SITE.b]);
  return m ? { ...(await row(central, 'SELECT *, CAST(status AS UNSIGNED) AS st FROM user_info WHERE user_id = ?', [m.central_member_id])), map: m } : null;
};

/** Registers through the public form endpoint, as the website does. */
async function register(name, extra = {}) {
  const body = {
    profiletype: 'myself', email: `${tag.toLowerCase()}.${name.toLowerCase()}@example.test`, phone: phone(), password: 'secret-1', gender: 'Female', fname: 'Test', lname: name, dob: '1998-2-3',
    user_religion: 'Hindu', user_caste: 'Patara', user_subcaste: '', user_mother_toungh: 'Odia', user_marital_status: 'Single', ccode: '91', weside: 'child.example', central_consent: true, central_documents_consent: true, ...extra,
  };
  const res = await request(app).post('/addUserDataFirstApi').send(body);
  const out = plain(res.body);
  expect(out).toMatchObject({ success: true, profileID: expect.any(String) });
  members.push(out.profileID);
  return { ...body, id: out.profileID };
}
async function approved(name, extra) {
  const m = await register(name, extra);
  expect(await call('/userActivation', { id: m.id })).toMatchObject({ success: true });
  await flush();
  expect(await last(m.id)).toMatchObject({ status: 'sent' });
  return m;
}
async function photo(id, r) {
  const res = await request(app).post('/upload').set('Authorization', `Bearer ${memberToken(id)}`).field('q', id).attach('file', await image(r), 'p.jpg');
  expect(plain(res.body)).toMatchObject({ success: true });
  return (await row(db, 'SELECT * FROM user_profile_images WHERE user_ID = ? ORDER BY id DESC LIMIT 1', [id]));
}
async function document(url, table, id, r) {
  expect(await call(url, { data: await dataUri(r), user_Id: id }, memberToken(id))).toMatchObject({ success: true });
  return row(db, `SELECT * FROM ${table} WHERE user_ID = ?`, [id]);
}

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
let port;
async function startCentral() {
  child = spawn(process.execPath, ['src/server.js'], {
    cwd: CENTRAL_PATH,
    stdio: 'ignore',
    env: {
      ...process.env, DOTENV_PATH: path.join(uploads, 'none'), NODE_ENV: 'test', PORT: String(port), HOST: '127.0.0.1', DB_DATABASE: CENTRAL_DB, UPLOAD_PATH: uploads, APP_URL: base, CRON_ENABLED: 'false',
      INTEGRATION_API_ENABLED: 'true', INTEGRATION_REQUIRE_HTTPS: 'false', INTEGRATION_ACCEPT_DOCUMENTS: 'true', INTEGRATION_ACCEPT_PASSWORDS: 'true', INTEGRATION_RATE_PER_MINUTE: '5000', INTEGRATION_FAILED_AUTH_PER_MINUTE: '1000', CENTRAL_SYNC_ENABLED: 'false', MAIL_DRIVER: 'log', LOG_TO_FILE: 'false',
    },
  });
  for (let i = 0; i < 100; i += 1) {
    try {
      await fetch(`${base}v1/integration/users`); // eslint-disable-line no-await-in-loop
      return;
    } catch (e) {
      await new Promise((r) => { setTimeout(r, 150); }); // eslint-disable-line no-await-in-loop
    }
  }
  throw new Error('the ChoiceMarriage backend did not start');
}
const stopCentral = () => new Promise((resolve) => {
  if (!child || child.exitCode !== null || child.signalCode) return resolve();
  child.once('exit', resolve);
  return child.kill();
});

const PER_MEMBER = [['auth_user', 'auth_ID'], ...['user_info', 'user_horoscope', 'user_plan_deatils', 'plan_details', 'edited_plan_details'].map((t) => [t, 'user_id']),
  ...['user_religion', 'user_locations', 'user_family', 'user_physical_details', 'user_about', 'user_diet_hobbies', 'user_education_occupations', 'user_partnerpreference',
    'user_profile_images', 'use_id_upload', 'use_payment_slip_upload', 'use_horoscope_upload'].map((t) => [t, 'user_ID']),
  ...['user_delete_request', 'email_id_update', 'mobile_no_update', 'whatsapp_no_update', 'gender_update'].map((t) => [t, 'user_id']), ['success_story_by_user', 'login_id']];

suite('this website and ChoiceMarriage', () => {
  beforeAll(async () => {
    expect((await row(db, 'SELECT DATABASE() AS d')).d).toMatch(/test/);
    expect(CENTRAL_DB).toMatch(/test/);
    fs.mkdirSync(uploads, { recursive: true });
    central = db.createHandle(CENTRAL_DB);
    port = await freePort();
    base = `http://127.0.0.1:${port}/`;
    await startCentral();
    for (const s of ['a', 'b']) {
      const r = await centralCall('admin/integration/sites/save', { siteId: SITE[s], name: `Child ${s}`, domain: `${SITE[s]}.example.com`, isNew: true });
      expect(r).toMatchObject({ success: true, apiKey: expect.any(String) });
      keys[s] = r.apiKey;
    }
    if (!(await db.query('SELECT 1 FROM prefix_id LIMIT 1')).length) {
      await db.query("INSERT INTO prefix_id (prefix_id_name) VALUES ('CT')");
      prefixAdded = true;
    }
    if (!(await db.query("SELECT 1 FROM country WHERE phonecode IN ('91', '+91') LIMIT 1")).length) {
      await db.query("INSERT INTO country (name, phonecode) VALUES ('CT India', '91')");
      countryAdded = true;
    }
    outbox.resetCache();
    Object.assign(config.centralSync, { enabled: true, protocol: 'integration', receiverEnabled: false, apiBaseUrl: base, timeoutMs: 15000, maxRetries: 3, sendDocuments: true, sendPasswords: true });
    useSite('a');
  }, 60000);

  afterAll(async () => {
    await worker.stop();
    await stopCentral();
    Object.assign(config.centralSync, saved);
    const ids = (await central.query('SELECT central_member_id AS id FROM sync_member_map WHERE site_id IN (?, ?)', [SITE.a, SITE.b])).map((r) => r.id);
    for (const id of ids) for (const [t, c] of PER_MEMBER) await central.query(`DELETE FROM ${t} WHERE ${c} = ?`, [id]);
    for (const t of ['sync_member_state', 'sync_inbox', 'sync_record_map', 'sync_member_map', 'sync_site']) await central.query(`DELETE FROM ${t} WHERE site_id IN (?, ?)`, [SITE.a, SITE.b]);
    await central.query('DELETE FROM admin_activity_log WHERE admin_user_id LIKE ?', [`${tag}%`]);
    for (const id of members) for (const [t, c] of PER_MEMBER) await db.query(`DELETE FROM ${t} WHERE ${c} = ?`, [id]);
    for (const t of ['central_sync_log', 'central_sync_outbox', 'central_sync_member']) await db.query(`DELETE FROM ${t} WHERE site_id IN (?, ?)`, [SITE.a, SITE.b]);
    await db.query('DELETE FROM admin_activity_log WHERE admin_user_id LIKE ?', [`${tag}%`]);
    if (countryAdded) await db.query("DELETE FROM country WHERE name = 'CT India'");
    if (prefixAdded) await db.query("DELETE FROM prefix_id WHERE prefix_id_name = 'CT'");
    await central.close();
    await db.close();
    fs.rmSync(uploads, { recursive: true, force: true });
    if (/patrabibaha-node-test-uploads/.test(config.uploads.path)) fs.rmSync(config.uploads.path, { recursive: true, force: true });
  }, 60000);

  test('without consent nothing is recorded, nothing is sent', async () => {
    const m = await register('Private', { central_consent: 'true', central_documents_consent: undefined }); // text is not an agreement
    await call('/userActivation', { id: m.id });
    await flush();
    expect(await events(m.id)).toEqual([]);
    expect(await mapping(m.id)).toBeUndefined();
    expect(await there(m.id)).toBeNull();
    expect(await call('/admin/centralSync/resync', { userId: m.id })).toMatchObject({ success: false, message: expect.stringContaining('has not agreed') });
  });

  test('accepting the terms at the registration is the consent, never for document files', async () => {
    const m = await register('Terms', { central_consent: undefined, central_documents_consent: undefined, terms_accepted: true });
    await flush();
    expect(await there(m.id)).toMatchObject({ user_status: 'Pending', user_fname: 'Test' });
    expect(await row(db, 'SELECT consent_profile, consent_documents FROM central_sync_member WHERE user_id = ?', [m.id])).toEqual({ consent_profile: 1, consent_documents: 0 });
    const no = await register('NoTerms', { central_consent: undefined, central_documents_consent: undefined, terms_accepted: 'true' });
    await flush();
    expect(await there(no.id)).toBeNull();
  });

  test('registration → pending there; approval → visible there; membership and login', async () => {
    const m = await register('Flow');
    await flush();
    let c = await there(m.id);
    expect(c).toMatchObject({ user_status: 'Pending', user_fname: 'Test', user_email: m.email });
    const visible = async () => (await central.query("SELECT user_id FROM user_info WHERE user_status = 'Approved' AND status = 1 AND deleted = 1 AND user_id = ?", [c.user_id])).length;
    expect(await visible()).toBe(0);

    const planBefore = await db.query('SELECT * FROM user_plan_deatils WHERE user_id = ?', [m.id]);
    expect(planBefore).toEqual([]);
    expect(await call('/userActivation', { id: m.id })).toMatchObject({ success: true });
    await flush();
    c = await there(m.id);
    expect(c.user_status).toBe('Approved');
    expect(await visible()).toBe(1);
    expect(await mapping(m.id)).toMatchObject({ central_member_id: c.user_id, last_status: 'sent', last_sync_at: expect.any(String) });
    const profile = await centralCall('getAllDataById', { id: c.user_id });
    expect(profile).toMatchObject({ success: true, data: [expect.objectContaining({ user_lname: 'Flow', user_caste: 'Patara' })] });
    const auth = await row(central, 'SELECT auth_password, password_created_by_admin FROM auth_user WHERE auth_ID = ?', [c.user_id]);
    expect(auth.auth_password).toBe(php.md5('secret-1'));
    expect(auth.password_created_by_admin || '').not.toContain('secret-1');
    // no second free contact allowance through the other website; this website's plan is untouched by the sync
    expect(Number((await row(central, 'SELECT contact_view FROM plan_details WHERE user_id = ?', [c.user_id])).contact_view)).toBe(0);
    expect(await db.query('SELECT * FROM user_plan_deatils WHERE user_id = ?', [m.id])).toHaveLength(1);
  });

  test('every profile section is updated there, by the member and by the admin', async () => {
    const m = await approved('Update');
    const me = memberToken(m.id);
    expect(await call('/save', { table: 'user_family', data: { user_ID: m.id, user_family_type: 'Joint Family', user_father_name: 'Ram', completed: 1 } }, me)).toMatchObject({ success: true });
    expect(await call('/save', { table: 'user_education_occupations', data: { user_ID: m.id, user_highest_education: 'MCA', user_occupation: 'Engineer', completed: 1 } }, me)).toMatchObject({ success: true });
    expect(await call('/save', { table: 'user_partnerpreference', data: { user_ID: m.id, json_data: '{"age":"25-30"}' } }, me)).toMatchObject({ success: true });
    expect(await call('/update', { table: 'user_info', data: { user_lname: 'Changed' }, whereConditions: { user_id: m.id } }, me)).toMatchObject({ success: true });
    expect(await call('/update', { table: 'user_family', data: { user_father_name: 'Hari' }, whereConditions: { user_ID: m.id } })).toMatchObject({ success: true });
    await flush();
    const c = await there(m.id);
    expect(c.user_lname).toBe('Changed');
    expect(await row(central, 'SELECT user_family_type, user_father_name FROM user_family WHERE user_ID = ?', [c.user_id])).toEqual({ user_family_type: 'Joint Family', user_father_name: 'Hari' });
    expect(await row(central, 'SELECT user_highest_education AS e FROM user_education_occupations WHERE user_ID = ?', [c.user_id])).toEqual({ e: 'MCA' });
    expect(JSON.parse((await row(central, 'SELECT json_data FROM user_partnerpreference WHERE user_ID = ?', [c.user_id])).json_data)).toMatchObject({ age: '25-30' });
    expect((await events(m.id)).every((e) => e.status === 'sent')).toBe(true);
    // plans, notes and other columns are never part of it
    expect(await call('/update', { table: 'user_info', data: { online_status: 1 }, whereConditions: { user_id: m.id } })).toMatchObject({ success: true });
    const n = (await events(m.id)).length;
    await flush();
    expect(await events(m.id)).toHaveLength(n);
  });

  test('e-mail, mobile and gender changes', async () => {
    const m = await approved('Account');
    expect(await call('/admin/updateMemberContact', { id: m.id, kind: 'email', value: `new.${m.email}` })).toMatchObject({ success: true });
    const number = phone();
    expect(await call('/admin/updateMemberContact', { id: m.id, kind: 'phone', value: number, countryCode: '91' })).toMatchObject({ success: true });
    expect(await call('/update', { table: 'user_info', data: { user_gender: 'Male' }, whereConditions: { user_id: m.id } })).toMatchObject({ success: true });
    await flush();
    expect(await there(m.id)).toMatchObject({ user_email: `new.${m.email}`, user_phone_no: number, user_gender: 'Male' });
    const c = await there(m.id);
    expect(await row(central, 'SELECT auth_email, auth_phone_no FROM auth_user WHERE auth_ID = ?', [c.user_id])).toEqual({ auth_email: `new.${m.email}`, auth_phone_no: number });
  });

  test('photos: waiting ones are not public there, the original without watermark, rejected and removed', async () => {
    const m = await approved('Photo');
    const p1 = await photo(m.id, 200);
    await flush();
    const c = await there(m.id);
    const shared = () => central.query("SELECT * FROM user_profile_images WHERE user_ID = ? AND status = 'approved'", [c.user_id]);
    const all = () => central.query('SELECT status, review_note FROM user_profile_images WHERE user_ID = ? ORDER BY id', [c.user_id]);
    expect(await all()).toEqual([{ status: 'pending', review_note: null }]);
    expect(await call('/admin/reviewPhoto', { photoId: p1.id, action: 'approve' })).toMatchObject({ success: true });
    await flush();
    expect(await shared()).toHaveLength(1);
    const p2 = await photo(m.id, 20);
    await call('/admin/reviewPhoto', { photoId: p2.id, action: 'approve' });
    await flush();
    expect(await shared()).toHaveLength(2);
    // the member deletes one, the admin rejects the other
    expect(await call('/delete', { table: 'user_profile_images', whereConditions: { id: p1.id } }, memberToken(m.id), 'delete')).toMatchObject({ success: true });
    expect(await call('/admin/reviewPhoto', { photoId: p2.id, action: 'reject' })).toMatchObject({ success: true });
    await flush();
    expect(await shared()).toEqual([]);
    expect(await all()).toEqual([{ status: 'reject', review_note: expect.any(String) }]);
    // rejected in the approval list, with a reason; then deleted by the admin
    const p3 = await photo(m.id, 120);
    expect(await call('/admin/approvals/reject', { kind: 'photo', id: p3.id, reason: 'The face is not visible' })).toMatchObject({ success: true });
    await flush();
    expect((await all())[1]).toEqual({ status: 'reject', review_note: 'The face is not visible' });
    expect(await call('/admin/reviewPhoto', { photoId: p3.id, action: 'delete' })).toMatchObject({ success: true });
    await flush();
    expect(await all()).toHaveLength(1);
    expect((await events(m.id)).map((e) => e.status)).toEqual((await events(m.id)).map(() => 'sent'));
  });

  test('ID proof, salary slip and horoscope: after verification, with the member\'s separate consent', async () => {
    const m = await approved('Docs');
    const kinds = [['/idProofUplode', 'use_id_upload', 'idProof', 11], ['/paymentSlipUplode', 'use_payment_slip_upload', 'paymentSlip', 22], ['/horoscopeUplode', 'use_horoscope_upload', 'horoscope', 33]];
    const c = await there(m.id);
    for (const [url, table, kind, r] of kinds) {
      const d = await document(url, table, m.id, r);
      await flush();
      expect(await central.query(`SELECT CAST(status AS UNSIGNED) AS s, ID_image FROM ${table} WHERE user_ID = ?`, [c.user_id])).toEqual([{ s: 0, ID_image: null }]);
      expect(await call('/admin/reviewDocument', { kind, docId: d.id, action: 'approve' })).toMatchObject({ success: true });
      await flush();
      expect(await row(central, `SELECT CAST(status AS UNSIGNED) AS s FROM ${table} WHERE user_ID = ?`, [c.user_id])).toEqual({ s: 1 });
    }
    // a new file waits for review here, so it is no longer verified there
    await document('/idProofUplode', 'use_id_upload', m.id, 44);
    await flush();
    expect(await row(central, 'SELECT CAST(status AS UNSIGNED) AS s FROM use_id_upload WHERE user_ID = ?', [c.user_id])).toEqual({ s: 0 });

    const n = await approved('NoDocs', { central_documents_consent: false });
    const d = await document('/idProofUplode', 'use_id_upload', n.id, 55);
    await call('/admin/reviewDocument', { kind: 'idProof', docId: d.id, action: 'approve' });
    await flush();
    expect(await last(n.id)).toMatchObject({ event_type: 'ID_PROOF_APPROVED', status: 'sent' }); // the status only
    expect(await central.query('SELECT CAST(status AS UNSIGNED) AS s, ID_image FROM use_id_upload WHERE user_ID = ?', [(await there(n.id)).user_id])).toEqual([{ s: 1, ID_image: null }]);
  });

  test('by default neither files nor passwords leave this website: only the verification status', async () => {
    Object.assign(config.centralSync, { sendDocuments: false, sendPasswords: false });
    try {
      const m = await approved('Default');
      const c = await there(m.id);
      const states = async () => { const x = (await there(m.id)).map; return [x.id_proof_status, x.salary_slip_status, x.horoscope_status]; };
      expect(await states()).toEqual(['none', 'none', 'none']);
      expect((await row(central, 'SELECT auth_password AS p FROM auth_user WHERE auth_ID = ?', [c.user_id])).p).not.toBe(php.md5('secret-1'));
      const id = await document('/idProofUplode', 'use_id_upload', m.id, 61);
      const slip = await document('/paymentSlipUplode', 'use_payment_slip_upload', m.id, 62);
      const horo = await document('/horoscopeUplode', 'use_horoscope_upload', m.id, 63);
      expect(await call('/admin/reviewDocument', { kind: 'idProof', docId: id.id, action: 'approve' })).toMatchObject({ success: true });
      expect(await call('/admin/reviewDocument', { kind: 'horoscope', docId: horo.id, action: 'approve' })).toMatchObject({ success: true });
      await flush();
      expect(await states()).toEqual(['approved', 'pending', 'approved']);
      // rejecting a request that was still waiting is an event too
      expect(await call('/admin/approvals/reject', { kind: 'sal', id: slip.id, reason: 'not readable' })).toMatchObject({ success: true });
      await flush();
      expect((await states())[1]).toBe('rejected');
      expect(await last(m.id)).toMatchObject({ event_type: 'SALARY_SLIP_REJECTED', status: 'sent' });
      // the state is in the tables of the usual approval pages there, never a file
      const rows = {};
      for (const t of ['use_id_upload', 'use_payment_slip_upload', 'use_horoscope_upload']) rows[t] = await row(central, `SELECT CAST(status AS UNSIGNED) AS s, review_status, review_note, ID_image FROM ${t} WHERE user_ID = ?`, [c.user_id]);
      expect(rows).toEqual({
        use_id_upload: { s: 1, review_status: 'approved', review_note: null, ID_image: null },
        use_payment_slip_upload: { s: 0, review_status: 'rejected', review_note: 'not readable', ID_image: null },
        use_horoscope_upload: { s: 1, review_status: 'approved', review_note: null, ID_image: null },
      });
      const list = await centralCall('admin/approvals', { kind: 'sal', status: 'rejected', search: c.user_id });
      expect(list.rows).toEqual([expect.objectContaining({ user_id: c.user_id, status: 'rejected', review_note: 'not readable' })]);
      // a replaced file waits again
      await document('/paymentSlipUplode', 'use_payment_slip_upload', m.id, 64);
      await flush();
      expect((await states())[1]).toBe('pending');
      const n = (await events(m.id)).length;
      await call('/passwordresetbyadmin', { user_id: m.id, pass: 'secret-3' });
      expect(await events(m.id)).toHaveLength(n);
      expect(await call('/member/centralSharing', {}, memberToken(m.id))).toMatchObject({ documentsAvailable: false });
    } finally {
      Object.assign(config.centralSync, { sendDocuments: true, sendPasswords: true });
    }
  });

  test('account change requests: waiting and rejected ones change nothing there, approved ones do', async () => {
    const m = await approved('Requests');
    const me = memberToken(m.id);
    const c = await there(m.id);
    const T = { email: ['email_id_update', 'new_email_id', `wanted.${m.email}`, 'user_email'], mobile: ['mobile_no_update', 'new_mobile_no', phone(), 'user_phone_no'], whatsapp: ['whatsapp_no_update', 'new_whatsapp_no', phone(), 'user_whatsapp_no'], gender: ['gender_update', 'new_gender', 'Male', 'user_gender'] };
    for (const [kind, [table, column, value, target]] of Object.entries(T)) {
      const ask = async () => {
        expect(await call('/member/changeRequest', { kind, value, code: '91' }, me)).toMatchObject({ success: true });
        await flush();
        return (await row(db, `SELECT id FROM ${table} WHERE user_id = ? ORDER BY id DESC LIMIT 1`, [m.id])).id;
      };
      const state = () => central.query(`SELECT ${column} AS v, CAST(change_states AS UNSIGNED) AS s, review_status AS r, review_note AS n FROM ${table} WHERE user_id = ? ORDER BY id`, [c.user_id]);
      const before = c[target];
      const first = await ask();
      expect(await state()).toEqual([{ v: value, s: 0, r: null, n: null }]);
      expect(await call('/admin/approvals/reject', { kind, id: first, reason: 'Please call us' })).toMatchObject({ success: true });
      await flush();
      expect(await state()).toEqual([{ v: value, s: 1, r: 'rejected', n: 'Please call us' }]);
      expect((await there(m.id))[target]).toBe(before);
      const second = await ask();
      expect((await there(m.id))[target]).toBe(before);
      expect(await call('/admin/reviewChangeRequest', { kind, requestId: second })).toMatchObject({ success: true });
      await flush();
      expect((await state())[1]).toEqual({ v: value, s: 1, r: 'approved', n: null });
      expect((await there(m.id))[target]).toBe(value);
    }
    expect((await events(m.id)).filter((e) => e.status !== 'sent')).toEqual([]);
  });

  test('delete request: submitted, rejected with a reason, asked again and accepted; nothing comes back', async () => {
    const m = await approved('Leaving');
    const me = memberToken(m.id);
    const c = await there(m.id);
    const ask = async (why) => {
      expect(await call('/save', { table: 'user_delete_request', data: { user_id: m.id, user_cause: why } }, me)).toMatchObject({ success: true });
      await flush();
      return (await row(db, 'SELECT request_id AS id FROM user_delete_request WHERE user_id = ? ORDER BY request_id DESC LIMIT 1', [m.id])).id;
    };
    const state = () => central.query('SELECT user_cause AS w, CAST(states AS UNSIGNED) AS s, review_status AS r, review_note AS n FROM user_delete_request WHERE user_id = ? ORDER BY request_id', [c.user_id]);
    const first = await ask('I need a pause');
    expect(await state()).toEqual([{ w: 'I need a pause', s: 0, r: null, n: null }]);
    expect(await call('/admin/deleteRequests/reject', { requestId: first, reason: 'Hide the profile instead' })).toMatchObject({ success: true });
    await flush();
    expect(await state()).toEqual([{ w: 'I need a pause', s: 0, r: 'rejected', n: 'Hide the profile instead' }]);
    expect(await there(m.id)).toMatchObject({ user_status: 'Approved', st: 1 });
    const second = await ask('I am married');
    expect(await call('/admin/deleteRequests/approve', { requestId: second })).toMatchObject({ success: true });
    await flush();
    expect((await state())[1]).toMatchObject({ w: 'I am married', s: 1, r: 'approved' });
    expect(await there(m.id)).toMatchObject({ user_status: 'Deleted', st: 0 });
    // every older event again
    await db.query("UPDATE central_sync_outbox SET status = 'pending', next_attempt_at = CURRENT_TIMESTAMP WHERE user_id = ?", [m.id]);
    await flush();
    expect(await there(m.id)).toMatchObject({ user_status: 'Deleted', st: 0 });
  });

  test('success stories: submitted, rejected, approved, edited, hidden and deleted', async () => {
    const m = await approved('Story');
    const c = await there(m.id);
    const state = () => row(central, 'SELECT id, login_name, partner_name, how_we_met AS t, wedding_photo AS f, CAST(status AS UNSIGNED) AS s, review_status AS r, review_note AS n FROM success_story_by_user WHERE login_id = ?', [c.user_id]);
    const story = { login_id: m.id, login_name: 'Asha', partner_name: 'Ravi', marriage_date: '2026-11-20', how_we_met: 'We met here.' };
    const saved_ = await call('/admin/successStories/save', { ...story, wedding_photo: await dataUri(140) });
    expect(saved_).toMatchObject({ success: true });
    await flush();
    const id = (await row(db, 'SELECT id FROM success_story_by_user WHERE login_id = ?', [m.id])).id;
    expect(await state()).toMatchObject({ login_name: 'Asha', partner_name: 'Ravi', t: 'We met here.', s: 0, r: null });
    const review = async (action, extra = {}) => {
      expect(await call('/admin/successStories/review', { storyId: id, action, ...extra })).toMatchObject({ success: true });
      await flush();
      return state();
    };
    expect(await review('reject', { reason: 'The photo is missing' })).toMatchObject({ s: 0, r: 'rejected', n: 'The photo is missing' });
    expect(await review('approve')).toMatchObject({ s: 1, r: 'approved', n: null });
    expect(await review('unpublish')).toMatchObject({ s: 0 });
    expect(await review('publish')).toMatchObject({ s: 1 });
    expect(await call('/admin/successStories/save', { ...story, id, how_we_met: 'We met on this website.' })).toMatchObject({ success: true });
    await flush();
    expect(await state()).toMatchObject({ t: 'We met on this website.' });
    expect(await central.query('SELECT id FROM success_story_by_user WHERE login_id = ?', [c.user_id])).toHaveLength(1);
    expect(await call('/admin/successStories/delete', { storyId: id })).toMatchObject({ success: true });
    await flush();
    expect(await state()).toBeUndefined();
    expect((await events(m.id)).filter((e) => e.status !== 'sent')).toEqual([]);
  });

  test('the admin list also shows members who are not synchronized', async () => {
    const m = await register('Never', { central_consent: false });
    for (const state of ['', 'notsynced']) expect(await call('/admin/centralSync/members', { search: m.id, state })).toMatchObject({ total: 1, rows: [{ userId: m.id, state: 'notsynced', centralId: null, sharesProfile: false }] });
    for (const state of ['synced', 'pending', 'failed']) expect(await call('/admin/centralSync/members', { search: m.id, state })).toMatchObject({ total: 0 });
  });

  test('unpublish, publish, consent withdrawn and given again', async () => {
    const m = await approved('Status');
    const rowId = (await row(db, 'SELECT Id FROM user_info WHERE user_id = ?', [m.id])).Id;
    expect(await call('/makeActinForMultipulData', { table: 'user_info', whereConditions: [rowId], data: { status: 0 }, type: 'Unpublish' })).toMatchObject({ success: true });
    await flush();
    expect((await there(m.id)).st).toBe(0);
    await call('/makeActinForMultipulData', { table: 'user_info', whereConditions: [rowId], data: { status: 1 }, type: 'Publish' });
    await flush();
    expect((await there(m.id)).st).toBe(1);

    const me = memberToken(m.id);
    expect(await call('/member/centralSharing', {}, me)).toMatchObject({ available: true, profile: true, documents: true });
    expect(await call('/member/centralSharing', { profile: false }, me)).toMatchObject({ profile: false, documents: false });
    await flush();
    expect((await there(m.id)).st).toBe(0);
    await call('/update', { table: 'user_info', data: { user_lname: 'Hidden' }, whereConditions: { user_id: m.id } }, me);
    await flush();
    expect(await last(m.id)).toMatchObject({ status: 'skipped' });
    expect((await there(m.id)).user_lname).toBe('Status');
    expect(await call('/member/centralSharing', { profile: true }, me)).toMatchObject({ profile: true, documents: false });
    await flush();
    expect(await there(m.id)).toMatchObject({ st: 1, user_lname: 'Hidden' });
    expect(await call('/member/centralSharing', { profile: true }, null)).not.toHaveProperty('profile');
  });

  test('a member from before the integration agrees later and is sent completely', async () => {
    const m = await register('Late', { central_consent: false });
    await call('/userActivation', { id: m.id });
    const p = await photo(m.id, 77);
    await call('/admin/reviewPhoto', { photoId: p.id, action: 'approve' });
    expect(await events(m.id)).toEqual([]);
    await call('/member/centralSharing', { profile: true, documents: false }, memberToken(m.id));
    await flush();
    const c = await there(m.id);
    expect(c.user_status).toBe('Approved');
    expect(await central.query("SELECT id FROM user_profile_images WHERE user_ID = ? AND status = 'approved'", [c.user_id])).toHaveLength(1);
  });

  test('a password change sends the hash only', async () => {
    const m = await approved('Pass');
    expect(await call('/passwordresetbyadmin', { user_id: m.id, pass: 'secret-2' })).toMatchObject({ success: true });
    const hash = (await row(db, 'SELECT auth_password FROM auth_user WHERE auth_ID = ?', [m.id])).auth_password;
    await flush();
    const c = await there(m.id);
    expect((await row(central, 'SELECT auth_password FROM auth_user WHERE auth_ID = ?', [c.user_id])).auth_password).toBe(hash);
    const stored = JSON.stringify([await events(m.id), await db.query('SELECT * FROM central_sync_log WHERE user_id = ?', [m.id])]);
    expect(stored).not.toContain('secret-');
    expect(stored).not.toContain(hash);
  });

  test('ChoiceMarriage is down: registration and approval go on; everything arrives later, once', async () => {
    await stopCentral();
    const m = await register('Down');
    expect(await call('/userActivation', { id: m.id })).toMatchObject({ success: true });
    await flush();
    const e = await events(m.id);
    expect(e.map((x) => x.status)).toEqual(['pending', 'pending']);
    expect(e[0]).toMatchObject({ attempts: 1, last_code: 'OUTAGE' });
    expect(await call('/admin/centralSync/overview')).toMatchObject({ success: true, paused: expect.stringContaining('not reachable') });
    // longer than the retry limit: still not given up
    for (let i = 0; i < 4; i += 1) {
      await retryNow();
      await flush();
    }
    expect((await events(m.id))[0]).toMatchObject({ status: 'pending', attempts: 5 });
    await startCentral();
    await retryNow();
    await flush();
    expect((await events(m.id)).map((x) => x.status)).toEqual(['sent', 'sent']);
    expect(await central.query('SELECT 1 FROM sync_member_map WHERE source_member_id = ?', [m.id])).toHaveLength(1);
    expect((await there(m.id)).user_status).toBe('Approved');
  }, 60000);

  test('no duplicate: the local mapping is lost, or the same event is sent again', async () => {
    const m = await approved('Twice');
    const first = (await there(m.id)).user_id;
    await db.query('UPDATE central_sync_member SET central_member_id = NULL WHERE user_id = ?', [m.id]);
    await db.query("UPDATE central_sync_outbox SET status = 'pending', next_attempt_at = CURRENT_TIMESTAMP WHERE user_id = ?", [m.id]);
    await flush();
    expect((await events(m.id)).map((e) => e.status)).toEqual(['sent', 'sent']);
    expect(await mapping(m.id)).toMatchObject({ central_member_id: first });
    expect(await central.query('SELECT user_id FROM user_info WHERE user_email = ?', [m.email])).toHaveLength(1);
  });

  test('an e-mail that belongs to another website\'s member is a conflict, solved by a change and a retry', async () => {
    const m = await approved('Owner');
    await db.query('UPDATE user_info SET user_email = ? WHERE user_id = ?', ['moved@example.test', m.id]);
    await db.query('UPDATE auth_user SET auth_email = ?, auth_phone_no = ? WHERE auth_ID = ?', ['moved@example.test', phone(), m.id]);
    useSite('b');
    const other = await register('Clash', { email: m.email });
    await flush();
    const e = await last(other.id);
    expect(e).toMatchObject({ status: 'conflict', last_error: expect.any(String) });
    expect(await there(other.id)).toBeNull();
    expect(await call('/admin/centralSync/members', { search: other.id })).toMatchObject({ total: 1, rows: [{ state: 'failed', centralId: null }] });
    // another website's administrator sees and retries nothing of it
    useSite('a');
    expect(await call('/admin/centralSync/members', { search: other.id })).toMatchObject({ total: 0 });
    expect(await call('/admin/centralSync/history', { eventId: e.id })).toMatchObject({ rows: [] });
    await call('/admin/centralSync/retry', { ids: [Number(e.id)], id: Number(e.id) });
    expect((await last(other.id)).status).toBe('conflict');
    useSite('b');
    await db.query('UPDATE auth_user SET auth_email = ? WHERE auth_ID = ?', [`fixed.${m.email}`, other.id]);
    expect(await call('/admin/centralSync/retry', { ids: [Number(e.id)], id: Number(e.id) })).toMatchObject({ success: true });
    await flush();
    expect((await last(other.id)).status).toBe('sent');
    expect(await there(other.id)).toMatchObject({ map: { site_id: SITE.b } });
    const h = await call('/admin/centralSync/history', { eventId: e.id });
    expect(h.rows.map((r) => r.result)).toEqual(expect.arrayContaining(['conflict', 'applied']));
    useSite('a');
  });

  test('wrong key and another website\'s members', async () => {
    const m = await approved('Tenant');
    config.centralSync.apiKey = 'wrong-key';
    expect(await call('/admin/centralSync/test')).toMatchObject({ success: false });
    await call('/update', { table: 'user_info', data: { user_lname: 'Later' }, whereConditions: { user_id: m.id } });
    await flush();
    expect(await last(m.id)).toMatchObject({ status: 'pending', last_code: 'OUTAGE' });
    useSite('a');
    expect(await call('/admin/centralSync/test')).toMatchObject({ success: true });
    await retryNow();
    await flush();
    expect((await there(m.id)).user_lname).toBe('Later');
    // website B cannot read or change website A's member
    for (const [method, url, body] of [['GET', `users/${m.id}`], ['PATCH', `users/${m.id}/status`, { status: 'inactive' }], ['DELETE', `users/${m.id}`]]) {
      const r = await fetch(`${base}v1/integration/${url}`, {
        method, headers: { 'Content-Type': 'application/json', 'X-Sync-Site': SITE.b, Authorization: `Bearer ${keys.b}`, 'X-Event-Id': crypto.randomUUID(), 'X-Record-Version': '9' }, body: body && JSON.stringify(body),
      });
      expect([method, r.status]).toEqual([method, 404]);
    }
    expect((await there(m.id)).st).toBe(1);
  });

  test('deletion: the approved request removes the member from ChoiceMarriage too', async () => {
    const m = await approved('Gone');
    const c = await there(m.id);
    await db.query('INSERT INTO user_delete_request (user_id, user_cause, states) VALUES (?, ?, 0)', [m.id, 'test']);
    const r = await row(db, 'SELECT request_id FROM user_delete_request WHERE user_id = ?', [m.id]);
    expect(await call('/admin/deleteRequests/approve', { requestId: r.request_id })).toMatchObject({ success: true });
    await flush();
    expect(await last(m.id)).toMatchObject({ event_type: 'DELETE_REQUEST_ACCEPTED', status: 'sent' });
    expect(await mapping(m.id)).toBeUndefined();
    expect(await there(m.id)).toMatchObject({ map: { site_status: 'deleted' } });
    expect(await central.query("SELECT user_id FROM user_info WHERE user_id = ? AND user_status = 'Approved' AND status = 1 AND deleted = 1", [c.user_id])).toEqual([]);
  });

  test('admin: overview, list, complete synchronization and permissions', async () => {
    const o = await call('/admin/centralSync/overview');
    expect(o).toMatchObject({ installed: true, ready: true, problems: [], siteId: SITE.a, paused: null, canManage: true });
    expect(o.members.connected).toBeGreaterThan(3);
    expect(o.lastSuccessAt).toEqual(expect.any(String));
    expect(JSON.stringify(o)).not.toContain(keys.a);
    const list = await call('/admin/centralSync/members', { state: 'synced' });
    expect(list.rows.every((r) => r.state === 'synced' && r.centralId)).toBe(true);
    expect((await call('/admin/centralSync/bulk', {}, subAdmin)).http).toBe(403);
    expect((await call('/admin/centralSync/test', {}, subAdmin)).http).toBe(403);
    for (const url of ['overview', 'members', 'history', 'resync', 'bulk', 'test']) expect((await call(`/admin/centralSync/${url}`, {}, memberToken('X'))).success).not.toBe(true);
    const b = await call('/admin/centralSync/bulk', {});
    expect(b).toMatchObject({ success: true, nextCursor: null });
    expect(b.queued).toBeGreaterThan(3);
    await flush();
    expect(await db.query("SELECT id, user_id, status, last_error FROM central_sync_outbox WHERE event_type = 'MEMBER_SYNC' AND status <> 'sent' AND site_id = ?", [SITE.a])).toEqual([]);
    // the tables are closed to the generic endpoints
    expect((await call('/update', { table: 'central_sync_member', data: { consent_profile: 1 }, whereConditions: { site_id: SITE.a } })).success).not.toBe(true);
    expect((await call('/fetch', { table: 'central_sync_member', projection: ['*'] }, memberToken(members[0]))).success).not.toBe(true);
  }, 60000);

  test('the public settings tell the form to ask, without address or key', async () => {
    const res = await request(app).get('/api/public/branding');
    const text = JSON.stringify(res.body);
    expect(text).toContain('"centralSharing":true');
    expect(text).not.toContain(keys.a);
    expect(text).not.toContain(base);
  });

  test('not on ChoiceMarriage itself, and not together with the older copy', () => {
    config.centralSync.receiverEnabled = true;
    expect(worker.configProblems().join(' ')).toContain('one way only');
    config.centralSync.receiverEnabled = false;
    expect(worker.configProblems()).toEqual([]);
  });
});
