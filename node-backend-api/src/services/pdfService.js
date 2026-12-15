'use strict';

/**
 * Profile "bio-data" PDF (Lumen: Dompdf rendering resources/views/pdf/demo|mergePdf.blade.php).
 *
 * Same fields, labels, masking and formatting rules, one profile per A4 page.
 * Images are read from the local upload directory only (images.jpg, logo.jpg,
 * no_profile_picture_found.jpg, <profile image>) — the PHP fetched them from a URL supplied by
 * the caller ("filepath"), which allowed server-side request forgery. Missing images are skipped.
 */
const fs = require('fs');
const PDFDocument = require('pdfkit');
const storage = require('./fileStorageService');

function readImage(name) {
  if (!name || typeof name !== 'string') return null;
  try {
    const p = storage.safePath(name);
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) return null;
    const buf = fs.readFileSync(p);
    const jpg = buf[0] === 0xff && buf[1] === 0xd8;
    const png = buf[0] === 0x89 && buf[1] === 0x50;
    return jpg || png ? buf : null;
  } catch (e) {
    return null;
  }
}

function drawImage(doc, buf, x, y, opts) {
  if (!buf) return;
  try {
    doc.image(buf, x, y, opts);
  } catch (e) {
    /* unsupported / corrupt image: leave the space empty */
  }
}

const GREEN = '#008000';
const RED = '#ff0000';

function drawProfilePage(doc, d, images) {
  const left = 60;
  const width = doc.page.width - 120;
  doc.save();
  doc.dash(6, { space: 4 }).lineWidth(2).strokeColor(GREEN).rect(40, 40, doc.page.width - 80, doc.page.height - 80).stroke();
  doc.undash().restore();

  drawImage(doc, images.logo, left, 60, { fit: [180, 108] });
  drawImage(doc, images.profile, doc.page.width - 60 - 140, 60, { fit: [140, 140] });

  doc.roundedRect(doc.page.width - 260, 210, 200, 26, 6).fill(GREEN);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(12).text(`USER ID:${d.id}`, doc.page.width - 255, 217, { width: 190, align: 'center' });

  drawImage(doc, images.ganesh, doc.page.width - 60 - 130, 300, { fit: [130, 130] });

  const rows = [
    ['DOB:-', d.dob], ['Height:-', d.hieght], ['Colour:-', d.color], ['Rashi:-', d.rasi], ['Cast:-', d.religiondata],
    ['Qualification:-', d.userhighesteducation], ['Occupation:-', d.occupation], ['Designation:-', d.deg], ['Annual Income:-', d.income],
    ['Job Location:-', d.joblocation], ['Hometown:-', d.hometown], ['Contact:-', d.phone],
  ];
  let y = 250;
  doc.font('Helvetica').fontSize(16);
  for (const [label, value] of rows) {
    doc.fillColor(GREEN).text(label, left, y, { continued: true, underline: true }).fillColor(RED).text(` ${value ?? ''}`, { underline: true });
    y += 34;
  }

  const boxY = Math.min(y + 10, doc.page.height - 120);
  doc.roundedRect(left + 60, boxY, width - 120, 54, 8).fill('#ffff00');
  doc.fontSize(13).fillColor(GREEN).text('Website:- ', left + 70, boxY + 8, { continued: true, width: width - 140, align: 'center' })
    .fillColor('#0000ee').text('www.choicemarriage.com', { link: 'https://choicemarriage.com' });
  doc.fillColor(GREEN).text('Contact:- ', left + 70, boxY + 30, { continued: true, width: width - 140, align: 'center' })
    .fillColor(RED).text(String(d.phoneadmin ?? ''));
}

/** @param {Array<object>} pages dynamicData items (one per profile) @returns {Promise<Buffer>} */
function render(pages) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, autoFirstPage: false, info: { Title: pages.length === 1 ? String(pages[0].id) : 'User report' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const logo = readImage('logo.jpg');
    const ganesh = readImage('images.jpg');
    const fallback = readImage('no_profile_picture_found.jpg');
    if (pages.length === 0) doc.addPage();
    for (const d of pages) {
      doc.addPage();
      drawProfilePage(doc, d, { logo, ganesh, profile: readImage(d.profileImage) || fallback });
    }
    doc.end();
  });
}

module.exports = { render, readImage };
