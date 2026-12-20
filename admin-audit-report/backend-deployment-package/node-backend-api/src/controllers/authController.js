'use strict';

/** Port of App\Http\Controllers\AuthController. */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const config = require('../config/environment');
const db = require('../config/database');
const mail = require('../services/mailService');
const cryptoJsAes = require('../utils/cryptoJsAes');
const php = require('../utils/php');
const { send } = require('../utils/response');
const { need, opt, rawObj } = require('../helpers/input');
const { bearerToken, verify, describeError } = require('../middleware/jwtAuth');

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function sign(payload) {
  return jwt.sign(payload, config.jwt.secret, { algorithm: 'HS256', noTimestamp: true });
}

function setAuthCookie(res, token, exp) {
  res.cookie('authToken', token, {
    expires: new Date(exp * 1000),
    path: '/',
    secure: config.jwt.cookieSecure,
    httpOnly: true,
    sameSite: config.jwt.cookieSecure ? 'none' : 'lax',
  });
}

function loginPayload(userId, password, role, exp, loginFrom) {
  const payload = { user_id: userId };
  if (config.jwt.includePasswordClaim) payload.password = password;
  return { ...payload, role, exp, loginFrom };
}

/** Passwords are MD5 in the legacy DB; bcrypt hashes are accepted too (future migration path). */
async function passwordMatches(plain, stored) {
  if (typeof stored !== 'string' || stored === '') return false;
  if (/^\$2[aby]\$/.test(stored)) return bcrypt.compare(String(plain), stored);
  const a = Buffer.from(php.md5(plain));
  const b = Buffer.from(stored);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Str::random(60) */
function strRandom(len) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < len; i += 1) out += chars[crypto.randomInt(0, chars.length)];
  return out;
}

/** Carbon::now() as stored by Lumen (APP_TIMEZONE wall clock). */
function carbonNow() {
  return php.phpDate('Y-m-d H:i:s');
}

/**
 * Admin passwords are stored as typed in the legacy table; bcrypt hashes are accepted too.
 * The PHP code used `==`, where `true == "any text"` holds, so {"password": true} logged in as anyone.
 */
async function adminPasswordMatches(plain, stored) {
  if (typeof plain !== 'string' || plain === '' || typeof stored !== 'string' || stored === '') return false;
  if (/^\$2[aby]\$/.test(stored)) return bcrypt.compare(plain, stored);
  const digest = (v) => crypto.createHash('sha256').update(v).digest();
  return crypto.timingSafeEqual(digest(plain), digest(stored));
}

async function adminLogin(req, res) {
  let userArr;
  try {
    const data = rawObj(req);
    const user = need(data, 'userId');
    const password = need(data, 'password');
    // a numeric 0 would match every non-numeric UserId in MySQL
    if (typeof user !== 'string' || typeof password !== 'string') throw new Error('Credentials must be text');
    const rows = await db.query('SELECT * FROM admin WHERE UserId = ?', [user]);
    if (!rows.length) throw new Error('Undefined array key 0');
    const admin = rows[0];
    if (php.looseEquals(admin.published, 1)) {
      if (await adminPasswordMatches(password, admin.Password)) {
        const exp = nowSeconds() + config.jwt.expiresInHours * 3600;
        const token = sign(loginPayload(user, password, admin.role, exp, 'ADMIN'));
        userArr = {
          status: true, success: true, role: admin.role, id: admin.UserId, name: admin.name, exp, token, message: 'Login Successfully !',
        };
        setAuthCookie(res, token, exp);
      } else {
        userArr = { status: false, success: false, id: '', name: '', message: 'Password not match !' };
      }
    } else {
      userArr = { status: false, success: false, id: '', name: '', message: 'Contact to Super Admin' };
    }
  } catch (e) {
    return send(res, { error: 'Token not provided', error1: {} }, 401);
  }
  return send(res, userArr);
}

async function userLogin(req, res) {
  const input = req.input;
  const user = need(input, 'userID');
  const password = need(input, 'password');
  need(input, 'login_date_time');
  if (php.looseEquals(user, '') || php.looseEquals(user, null) || php.looseEquals(password, '') || php.looseEquals(password, null)) {
    return send(res, { status: false, success: false, id: '', name: '', message: 'Please Enter Your Credentials' }, 401);
  }
  const rows = await db.query('SELECT * FROM auth_user WHERE auth_ID = ? OR auth_email = ? OR auth_phone_no = ?', [user, user, user]);
  if (!rows.length) {
    return send(res, { status: false, success: false, id: '', name: '', message: 'User Id not match !' });
  }
  const login = rows[0];
  if (!(await passwordMatches(password, login.auth_password))) {
    return send(res, { status: false, success: false, message: 'Password not match !' });
  }
  const publish = await db.query('SELECT status FROM user_info WHERE user_id = ?', [login.auth_ID]);
  if (!publish.length) throw new Error('Undefined array key 0');
  if (!php.looseEquals(publish[0].status, 1)) {
    return send(res, {
      status: false,
      success: false,
      message: 'For some unavoidable circumstances your account is not accessible. On clicking WhatUp Icon you can contact Admin',
    });
  }
  await db.query('UPDATE user_info SET online_status = 1 WHERE user_id = ? AND user_email = ?', [login.auth_ID, user]);
  const exp = nowSeconds() + config.jwt.expiresInHours * 3600;
  const token = sign(loginPayload(user, password, 'user', exp, 'FontendApplication'));
  setAuthCookie(res, token, exp);
  return send(res, {
    profile_id: login.auth_ID,
    profile_name: login.auth_name,
    profile_email: login.auth_email,
    profile_phone: login.auth_phone_no,
    status: true,
    success: true,
    id: login.auth_ID,
    name: login.auth_name,
    exp,
    token,
    message: 'Login Successfully !',
  });
}

async function generateResetLink(req, res) {
  const input = req.input;
  const userID = need(input, 'userID');
  const applicationUrl = need(input, 'application_url');
  if (php.phpEmpty(userID) && php.phpEmpty(applicationUrl)) {
    return send(res, { status: false, success: false, message: 'Please Enter Your Credentials' }, 401);
  }
  try {
    const rows = await db.query('SELECT * FROM auth_user WHERE auth_ID = ? OR auth_email = ? LIMIT 1', [userID, userID]);
    if (!rows.length) {
      return send(res, { status: false, success: false, message: 'Email not found. Please enter a valid email.' });
    }
    const u = rows[0];
    const exp = nowSeconds() + config.jwt.resetExpiresInHours * 3600;
    const jwtToken = sign({ email: u.auth_email, name: u.auth_name, profile_id: u.auth_ID, token: strRandom(60), exp });
    const resetLink = `${php.looseEquals(applicationUrl, null) ? '' : applicationUrl}auth/reset_link/${jwtToken}`;
    await db.query('UPDATE password_resets SET isTokenActive = 0 WHERE email = ?', [u.auth_email]);
    await db.query('INSERT INTO password_resets (email, profile_id, token, created_at, isTokenActive) VALUES (?, ?, ?, ?, 1)', [
      u.auth_email, u.auth_ID, jwtToken, carbonNow(),
    ]);
    mail.queue({
      view: 'mail.resetLink',
      data: { user_email: u.auth_email, name: u.auth_name, resetLink, profile_id: u.auth_ID },
      subject: 'Password Reset Link',
      to: u.auth_email,
      toName: u.auth_name,
    });
    return send(res, { status: true, success: true, message: 'Please Check You Mail - Reset link generated successfully' });
  } catch (e) {
    return send(res, { status: false, success: false, error: {}, message: 'Unauthorized Access!' }, 401);
  }
}

async function validateToken(req, res) {
  if (!req.headers.authorization) return send(res, { error: 'Token not provided' }, 401);
  const token = bearerToken(req);
  if (!token) return send(res, { error: 'Token not provided' }, 401);
  let decoded;
  try {
    decoded = verify(token);
  } catch (err) {
    return send(res, describeError(err), 401);
  }
  if (nowSeconds() > decoded.exp) return send(res, { error: 'The JWT token has expired.' }, 401);
  try {
    const rows = await db.query(
      'SELECT 1 FROM password_resets WHERE profile_id = ? AND email = ? AND token = ? AND isTokenActive = 1 LIMIT 1',
      [decoded.profile_id ?? null, decoded.email ?? null, token]
    );
    if (!rows.length) return send(res, { error: 'Unauthorized access' }, 401);
  } catch (e) {
    return send(res, { error: 'Invalid token', msg: {} }, 401);
  }
  // cryptoJsAesEncrypt() returned a JSON *string*; Angular parses it.
  return send(res, { success: true, message: 'Token Validated Successfully!', encryptedAccessData: JSON.stringify(cryptoJsAes.encrypt(decoded)) });
}

async function resetPassword(req, res) {
  try {
    const decoded = req.auth || {};
    if (decoded.profile_id === undefined || decoded.email === undefined) throw new Error('Undefined property');
    const token = bearerToken(req) || req.authToken;
    const resets = await db.query(
      'SELECT 1 FROM password_resets WHERE profile_id = ? AND email = ? AND token = ? AND isTokenActive = 1 LIMIT 1',
      [decoded.profile_id, decoded.email, token]
    );
    if (!resets.length) return send(res, { success: false, message: 'Unautorize Access' }, 404);
    const users = await db.query('SELECT * FROM auth_user WHERE auth_ID = ? OR auth_email = ? LIMIT 1', [decoded.profile_id, decoded.email]);
    if (!users.length) return send(res, { success: false, message: 'User not found' }, 404);
    const password = opt(req.input, 'password');
    if (!php.looseEquals(password, opt(req.input, 'confrim_password'))) {
      return send(res, { success: false, message: 'Enter Password Mismatch' }, 404);
    }
    await db.query('UPDATE auth_user SET auth_password = ? WHERE auth_ID = ? AND auth_email = ?', [
      php.md5(password ?? ''), users[0].auth_ID, users[0].auth_email,
    ]);
    await db.query('UPDATE password_resets SET isTokenActive = 0 WHERE email = ?', [decoded.email]);
    return send(res, { success: true, message: 'Password updated successfully' });
  } catch (e) {
    return send(res, { status: false, success: false, error: {}, message: 'Unauthorize Access!' }, 401);
  }
}

async function suspended(req, res) {
  const id = opt(req.input, 'id', '');
  const missing = { status: false, success: false, data: [], message: 'Please enter required parametes' };
  if (php.looseEquals(id, '')) return send(res, missing);
  const rows = await db.query(
    'SELECT deleted, status, user_id FROM user_info WHERE user_id = ? OR user_email = ? OR user_phone_no = ? LIMIT 1',
    [id, id, id]
  );
  if (!rows.length) return send(res, missing);
  return send(res, { status: true, success: true, data: rows[0], message: 'Please enter required parametes' });
}

module.exports = { adminPasswordMatches, adminLogin, userLogin, generateResetLink, validateToken, resetPassword, suspended, passwordMatches, strRandom, carbonNow };
