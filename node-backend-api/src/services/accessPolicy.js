'use strict';

/**
 * Data-access hardening for the generic endpoints the Angular apps rely on
 * (/fetch, /save, /update, /delete, /getDataFormQuery, /dynaquayunsequary, ...).
 *
 * The Lumen versions let any caller (any valid token, or no token at all for some routes)
 * read or write any table. To stay compatible with both frontends the endpoints still accept
 * arbitrary tables, but:
 *   - tables in ADMIN_ONLY_TABLES (admin, password_resets, apierror) require an admin token;
 *   - password / OTP columns are removed from results unless the token is an admin token;
 *   - raw SQL must be a single read-only SELECT without file / sleep / schema access;
 *   - the unauthenticated raw SQL route may only read public lookup tables.
 */
const config = require('../config/environment');
const { isAdmin } = require('../middleware/jwtAuth');

/** Tables readable without a token (unsecuredFatchquary allow-list + advertisement queries). */
const PUBLIC_READ_TABLES = new Set([
  'mother_tongue', 'city', 'about_us', 'social_media_links', 'success_story_by_user', 'religion', 'cast_table',
  'sub_cast', 'contactus', 'termand_condition', 'privacy_policy', 'advertisement', 'country', 'state',
]);

/** Lumen dynaController keyword blacklist (kept verbatim). */
const LEGACY_WRITE_KEYWORDS = /\b(CREATE|DROP|UPDATE|DELETE|INSERT|TRUNCATE|ALTER)\b/i;

/** Additional constructs refused in raw SQL. */
const DANGEROUS_SQL = [
  /\binto\s+(out|dump)file\b/i,
  /\bload_file\s*\(/i,
  /\bsleep\s*\(/i,
  /\bbenchmark\s*\(/i,
  /\bget_lock\s*\(/i,
  /\b(information_schema|performance_schema|mysql|sys)\s*\./i,
  /\b(grant|revoke|replace|call|handler|lock|unlock|set|rename|load|prepare|execute|deallocate|kill|shutdown|flush|install|uninstall)\b\s/i,
  /;\s*\S/, // a second statement
];

function adminOnly(table) {
  return config.security.adminOnlyTables.map((t) => t.toLowerCase()).includes(String(table).toLowerCase());
}

function canAccessTable(req, table) {
  return !adminOnly(table) || isAdmin(req);
}

/** Remove password-like columns from row objects for non-admin callers. */
function stripSensitive(req, rows) {
  if (isAdmin(req) || !Array.isArray(rows)) return rows;
  const cols = config.security.sensitiveColumns;
  return rows.map((row) => {
    if (!row || typeof row !== 'object') return row;
    let copy = null;
    for (const c of cols) {
      if (Object.prototype.hasOwnProperty.call(row, c)) {
        copy = copy || { ...row };
        delete copy[c];
      }
    }
    return copy || row;
  });
}

const ADMIN_SCHEMA_VIEWS = /`?information_schema`?\s*\.\s*`?(tables|columns)`?(?![A-Za-z0-9_])/gi;

/** Table names referenced after FROM / JOIN (handles `quoted`, db.table and comma lists). */
function referencedTables(sql) {
  const tables = new Set();
  const re = /\b(from|join)\s+((?:`?[A-Za-z0-9_]+`?(?:\.`?[A-Za-z0-9_]+`?)?(?:\s+(?:as\s+)?[A-Za-z0-9_]+)?\s*,\s*)*`?[A-Za-z0-9_]+`?(?:\.`?[A-Za-z0-9_]+`?)?)/gi;
  let m;
  while ((m = re.exec(sql)) !== null) {
    for (const part of m[2].split(',')) {
      const name = part.trim().split(/\s+/)[0].replace(/`/g, '');
      if (name && name !== '(') tables.add(name.toLowerCase());
    }
  }
  return tables;
}

/**
 * Validate raw SQL for the query endpoints.
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
function checkRawSelect(sql, { publicOnly = false, admin = false } = {}) {
  if (typeof sql !== 'string' || sql.trim() === '') return { ok: false, reason: 'empty' };
  if (LEGACY_WRITE_KEYWORDS.test(sql)) return { ok: false, reason: 'legacy-blacklist' };
  const stripped = sql.trim().replace(/^\(+\s*/, '');
  if (!/^(select|with)\b/i.test(stripped)) return { ok: false, reason: 'not-select' };
  // The admin panel's "Database backup" page lists table names from information_schema.tables.
  // Admins may read exactly information_schema.tables / .columns; every other schema stays blocked.
  const checked = admin ? sql.replace(ADMIN_SCHEMA_VIEWS, ' __schema_view ') : sql;
  if (DANGEROUS_SQL.some((re) => re.test(checked))) return { ok: false, reason: 'dangerous' };
  const tables = referencedTables(checked);
  for (const t of tables) {
    if (t === '__schema_view') continue;
    if (t.includes('.')) return { ok: false, reason: 'cross-database' };
    if (publicOnly && !PUBLIC_READ_TABLES.has(t)) return { ok: false, reason: `table ${t} not public` };
    if (!admin && adminOnly(t)) return { ok: false, reason: `table ${t} is admin only` };
  }
  return { ok: true };
}

module.exports = { PUBLIC_READ_TABLES, canAccessTable, stripSensitive, checkRawSelect, referencedTables, adminOnly };
