'use strict';

/**
 * Mail delivery (Lumen Mail::send + SendEmailJob / sentevent queue jobs).
 *
 * - Templates: src/views/mail/*.ejs (converted 1:1 from the Blade views).
 * - MAIL_MAILER=log (default outside production) renders and logs the message but never sends,
 *   so local runs and tests cannot e-mail real users.
 * - Lumen used QUEUE_CONNECTION=sync, so a mail failure turned the whole request into a 500.
 *   Here failures are logged and the API response is unaffected (the DB work already happened).
 */
const path = require('path');
const ejs = require('ejs');
const nodemailer = require('nodemailer');
const config = require('../config/environment');
const logger = require('../utils/logger');
const { zonedParts, parseDateTime } = require('../utils/php');

const VIEWS_DIR = path.resolve(__dirname, '..', 'views', 'mail');

/** Every variable any template references; missing ones render as ''. */
const TEMPLATE_DEFAULTS = {
  Subject: '', subject: '', name: '', messagedata: '', imagepath: '', imageurl: '', fb: '', in: '', x: '', yt: '', ld: '',
  foter: '', baner: '', date: '', membershipimg: '', profile_id: '', feedback: '', url: '', resetLink: '', user_email: '',
  type: '', olddata: '', newdata: '', userid: '', mailid: '', image: '', logo: '', Alluser: [],
};

let transporter = null;
const sentLog = []; // last messages in "log" mode (used by tests)

function getTransporter() {
  if (transporter) return transporter;
  if (config.mail.mailer !== 'smtp') return null;
  transporter = nodemailer.createTransport({
    host: config.mail.host,
    port: config.mail.port,
    secure: config.mail.encryption === 'ssl' || config.mail.port === 465,
    requireTLS: config.mail.encryption === 'tls',
    auth: config.mail.username ? { user: config.mail.username, pass: config.mail.password } : undefined,
  });
  return transporter;
}

function yearDiff(dob) {
  const d = parseDateTime(dob, 'UTC');
  const year = d ? d.getUTCFullYear() : 1970; // PHP: date('Y', strtotime(invalid)) === 1970
  return zonedParts().Y - year;
}

async function render(view, data) {
  const file = path.join(VIEWS_DIR, `${view.replace(/^mail\./, '')}.ejs`);
  const locals = {
    ...TEMPLATE_DEFAULTS,
    ...data,
    teamName: config.mail.teamName,
    publicSiteUrl: config.mail.publicSiteUrl,
    yearDiff,
  };
  return ejs.renderFile(file, locals, { async: false, rmWhitespace: false });
}

/**
 * @param {{view:string, data:object, to:string, toName?:string, subject:string}} msg
 * @returns {Promise<boolean>} true when handed to the transport (or logged in log mode)
 */
async function send(msg) {
  try {
    const html = await render(msg.view, msg.data || {});
    const mail = {
      from: { name: config.mail.fromName, address: config.mail.fromAddress },
      to: msg.toName ? { name: String(msg.toName), address: String(msg.to) } : String(msg.to),
      subject: String(msg.subject ?? ''),
      html,
    };
    const t = getTransporter();
    if (!t) {
      sentLog.push({ ...mail, view: msg.view });
      if (sentLog.length > 50) sentLog.shift();
      logger.info(`[mail:log] "${mail.subject}" (${msg.view}) not sent (MAIL_MAILER=${config.mail.mailer})`);
      return true;
    }
    await t.sendMail(mail);
    return true;
  } catch (err) {
    logger.error(`Mail "${msg.subject}" (${msg.view}) failed: ${err.message}`);
    return false;
  }
}

/** Fire-and-forget like Queue::push (response does not wait for SMTP). */
function queue(msg) {
  send(msg).catch(() => {});
}

module.exports = { send, queue, render, sentLog, yearDiff };
