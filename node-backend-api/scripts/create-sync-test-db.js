#!/usr/bin/env node
'use strict';

/**
 * Creates the empty database of the ChoiceMarriage sync tests: the table structure and the lookup rows of a
 * local database, no members, plus the two sync migrations. The source is only read.
 *
 *   node scripts/create-sync-test-db.js <source database> [target, default choicemarriage_child_sync_test]
 *
 * The target must have "test" in its name and must not exist yet. Uses DB_HOST / DB_USERNAME / DB_PASSWORD.
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const LOOKUPS = ['annual_income', 'designation', 'employer_in', 'membership_plan', 'nakshatra', 'occupation', 'zodiacs'];
const MIGRATIONS = ['20261223_central_sync_outbox.sql', '20261227_central_sync_members.sql'];

(async () => {
  const [source, target = 'choicemarriage_child_sync_test'] = process.argv.slice(2);
  if (!source || !/test/i.test(target) || source === target) throw new Error('Usage: create-sync-test-db.js <source database> [target with "test" in its name]');
  const db = await mysql.createConnection({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USERNAME || 'root', password: process.env.DB_PASSWORD || '', multipleStatements: true });
  const id = (v) => db.escapeId(v);
  await db.query(`CREATE DATABASE ${id(target)} CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci`); // fails when it exists
  const [tables] = await db.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'", [source]);
  for (const { t } of tables.filter((r) => !/^(central_)?sync_/.test(r.t))) {
    await db.query(`CREATE TABLE ${id(target)}.${id(t)} LIKE ${id(source)}.${id(t)}`);
    if (LOOKUPS.includes(t)) await db.query(`INSERT INTO ${id(target)}.${id(t)} SELECT * FROM ${id(source)}.${id(t)}`);
  }
  await db.query(`USE ${id(target)}`);
  for (const f of MIGRATIONS) await db.query(fs.readFileSync(path.join(__dirname, '..', 'database', 'migrations', f), 'utf8'));
  console.log(`${target} created from the structure of ${source}`);
  await db.end();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
