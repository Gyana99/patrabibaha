'use strict';

/**
 * Route table — a 1:1 copy of backed-api/routes/web.php.
 *
 * Lumen quirk preserved: when a path is registered twice, the LAST registration wins. That made
 * /addUserDataFirstApi, /addUserDataSecondApi and /getAllData public even though they also
 * appear inside the JWT group. Those are therefore registered as public here.
 *
 * A path that exists with another HTTP method answers 405, like Lumen.
 */
const express = require('express');
const { jwtAuth, optionalAuth, requireAdmin } = require('../middleware/jwtAuth');
const { loginLimiter } = require('../middleware/rateLimiters');
const { singleFile } = require('../middleware/upload');
const { send } = require('../utils/response');

const auth = require('../controllers/authController');
const crud = require('../controllers/crudController');
const user = require('../controllers/userController');
const lookup = require('../controllers/lookupController');
const member = require('../controllers/memberController');
const plan = require('../controllers/planController');
const upload = require('../controllers/uploadController');
const app = require('../controllers/appController');
const account = require('../controllers/accountController');
const mail = require('../controllers/mailController');
const story = require('../controllers/successStoryController');
const pdf = require('../controllers/pdfController');
const matchCtl = require('../controllers/matchController');

/** [method, path, ...handlers]; `protect` = inside the Lumen JWT group. */
const PROTECTED = [
  ['post', '/fetch', crud.fetch],
  ['post', '/save', crud.save],
  ['delete', '/delete', crud.remove],
  ['post', '/update', crud.update],
  ['post', '/getDataFormQuery', crud.dynaQuay],
  ['post', '/socialMediaLink', lookup.socialMediaLink],
  ['post', '/getsocialMediaLink', lookup.getsocialMediaLink],
  ['post', '/country', lookup.country],
  ['post', '/state', lookup.state],
  ['post', '/makeActinForMultipulData', crud.makeActinForMultipulData],
  ['post', '/makeActinForMultipuldeleteData', crud.makeActinForMultipuldeleteData],
  ['post', '/insertData', crud.insertData],
  ['post', '/getprofile', user.fatchAllaDataByUserId],
  ['post', '/zodiacs', lookup.zodiacs],
  ['post', '/nakshatra', lookup.nakshatra],
  ['post', '/upload', singleFile('file'), user.uploadImage],
  ['post', '/uplodeimageadmin', user.uplodeimageadmin],
  ['post', '/annual_income', lookup.annualIncome],
  ['post', '/city', lookup.city],
  ['post', '/privacypolicy', lookup.privacypolicy],
  ['post', '/contactus', lookup.contactus],
  ['post', '/termandcondition', lookup.termandcondition],
  ['post', '/userActivation', user.userActivation],
  ['post', '/profileValidation', user.profileValidation],
  ['post', '/matches', matchCtl.matches],
  ['post', '/matchPersent', matchCtl.matchPersent],
  ['post', '/getplandata', matchCtl.getplandata],
  ['post', '/getUserPlan', member.getMembersheepPlan],
  ['get', '/getUserPlan', member.getMembersheepPlan],
  ['post', '/callCalculation', plan.callCalculation],
  ['post', '/sendMessageCalculation', plan.sendMessageCalculation],
  ['post', '/horscopeCalculation', plan.horscopeCalculation],
  ['post', '/contactViewOtherCalculation', plan.contactViewOtherCalculation],
  ['post', '/contactViewCalculation', plan.contactViewCalculation],
  ['post', '/logoUplode', upload.logoUplode],
  ['post', '/homeLogoUplode', upload.homeLogoUplode],
  ['post', '/bannerAdv', upload.bannerAdv],
  ['post', '/bannerUplode', upload.bannerUplode],
  ['post', '/cast_matches', matchCtl.matchByCast],
  ['post', '/coloumUpdated', account.coloumUpdated],
  ['post', '/premium_matches', matchCtl.premimusMatches],
  ['post', '/getLoginCount', app.getLoginCount],
  ['post', '/getLikeCount', app.getLikeCount],
  ['post', '/secondPass', account.secondPass],
  ['post', '/firstPass', account.firstPass],
  ['post', '/passwordresetbyadmin', account.passwordresetbyadmin],
  ['post', '/updateEditedPlanDetails', member.updateEditedPlanDetails],
  ['post', '/getUserBlockList', app.getUserBlockList],
  ['post', '/waterMark', upload.waterMark],
  ['post', '/barCode', upload.barCode],
  ['post', '/profileView', plan.profileView],
  ['post', '/sendEmail', mail.sendEmail],
  ['post', '/getAllDataById', user.getAllDataById],
  ['post', '/filterData', matchCtl.filterData],
  ['post', '/sendData', mail.sendData],
  ['post', '/getAllCount', app.getAllCount],
  ['post', '/checkpass', loginLimiter, account.checkpass],
  ['post', '/reset_password', auth.resetPassword],
  ['post', '/idProofUplode', upload.idProofUplode],
  ['post', '/horoscopeUplode', upload.horoscopeUplode],
  ['post', '/paymentSlipUplode', upload.paymentSlipUplode],
  ['post', '/recommend_matches', matchCtl.matchesforindivisual],
  ['post', '/RecentlyJoinedMatches', matchCtl.RecentlyJoinedMatches],
  ['post', '/getOnlinedata', matchCtl.getOnlinedata],
  ['post', '/Perfect_Match', matchCtl.perfactMatch],
  ['post', '/spotlight', matchCtl.getSpotlightdata],
  ['post', '/byCastpremimusMatches', matchCtl.byCastpremimusMatches],
  ['post', '/byCastgetOnlinedata', matchCtl.byCastgetOnlinedata],
  ['post', '/byCastgetSpotlightdata', matchCtl.byCastgetSpotlightdata],
  ['post', '/byCastRecentlyJoinedMatches', matchCtl.byCastRecentlyJoinedMatches],
  ['post', '/byCastFreeMatches', matchCtl.byCastFreeMatches],
  ['post', '/byOtherCastFreeMatches', matchCtl.byOtherCastFreeMatches],
  ['post', '/byOtherCastpremimusMatches', matchCtl.byOtherCastpremimusMatches],
  ['post', '/byOtherCastgetOnlinedata', matchCtl.byOtherCastgetOnlinedata],
  ['post', '/byOtherCastgetSpotlightdata', matchCtl.byOtherCastgetSpotlightdata],
  ['post', '/byOtherCastRecentlyJoinedMatches', matchCtl.byOtherCastRecentlyJoinedMatches],
  ['post', '/byOtherCastmatchesforindivisual', matchCtl.byOtherCastmatchesforindivisual],
  ['post', '/deleteRequest', account.deleteRequest],
];

/** Public routes. optionalAuth lets a few legacy-public endpoints recognise admin tokens. */
const PUBLIC = [
  ['post', '/getsetdata', user.getsetdata],
  ['post', '/save10', jwtAuth, crud.save], // see docs/API_MAPPING.md: unauthenticated generic write closed
  ['post', '/update10', jwtAuth, crud.update],
  ['get', '/setting', app.settings],
  ['post', '/adminLogin', loginLimiter, auth.adminLogin],
  ['post', '/auth', loginLimiter, auth.userLogin],
  ['post', '/generate_reset_password', loginLimiter, auth.generateResetLink],
  ['get', '/reset_password_token_validator', auth.validateToken],
  ['post', '/addUserDataFirstApi', user.addUserDataFirstApi],
  ['post', '/addUserDataFirstApi10', user.addUserDataFirstApi10],
  ['post', '/addUserDataSecondApi', user.addUserDataSecondApi],
  ['post', '/getAllData', member.getAllData],
  ['post', '/aboutus', optionalAuth, lookup.aboutus],
  ['post', '/unsecuredFatchquary', crud.unsecuredFatchquary],
  ['post', '/feedback', app.feedback],
  ['post', '/byCastmatchesforindivisual', optionalAuth, matchCtl.byCastmatchesforindivisual],
  ['post', '/memberpaln', optionalAuth, member.memberpaln],
  ['post', '/successStory', optionalAuth, story.successStory],
  ['post', '/dataBaseBackup', optionalAuth, app.dataBaseBackup],
  ['post', '/sendMailForChange', optionalAuth, mail.sendMailForChange],
  ['post', '/sendCustmMail', optionalAuth, mail.sendCustmMail],
  ['post', '/generate-pdf', pdf.generatePDF],
  ['post', '/generatemergepdf', pdf.generateMergePDF],
  ['post', '/expiredMail', optionalAuth, mail.expiredMail],
  ['post', '/freeMail', optionalAuth, mail.freeMail],
  ['post', '/eventImageUplode', optionalAuth, upload.eventImageUplode],
  ['post', '/feedbackAdminEntry', optionalAuth, app.feedbackAdminEntry],
  ['get', '/sendExpireMesagewhenpakageexpire', plan.sendExpireMesagewhenpakageexpire],
  ['get', '/SendMatchaes', plan.SendMatchaes],
  ['post', '/suspended', auth.suspended],
  ['post', '/getcitynamefromlogitudeandlatitude', upload.getCityNameFromLongitudeAndLatitude],
  ['post', '/dynaquayunsequary', crud.dynaQuayUnsequary],
  ['post', '/contactViewOveralCalculation', plan.contactViewOveralCalculation],
  ['post', '/countryState', app.countryState],
];

const PUBLIC_OVERRIDES = new Set(['/addUserDataFirstApi', '/addUserDataSecondApi', '/getAllData']);

/**
 * Called by the admin panel only (checked against both Angular apps). Lumen accepted any member
 * token here, so a member could activate or upgrade a membership or change the site logo.
 */
const ADMIN_ONLY = new Set([
  '/userActivation', '/profileValidation', '/updateEditedPlanDetails', '/logoUplode', '/homeLogoUplode', '/bannerUplode', '/bannerAdv',
  '/waterMark', '/barCode', '/uplodeimageadmin', '/sendData', '/socialMediaLink', '/getLoginCount', '/getLikeCount',
  '/makeActinForMultipulData', '/makeActinForMultipuldeleteData',
]);

function buildRouter() {
  const router = express.Router({ caseSensitive: true });
  const methodsByPath = new Map();
  const register = (method, path, handlers) => {
    router[method](path, ...handlers);
    if (!methodsByPath.has(path)) methodsByPath.set(path, new Set());
    methodsByPath.get(path).add(method.toUpperCase());
  };

  router.get('/', (req, res) => res.type('text/plain').send('Lumen (10.0.4) (Laravel Components ^10.0)'));

  for (const [method, path, ...handlers] of PUBLIC) register(method, path, handlers);
  for (const [method, path, ...handlers] of PROTECTED) {
    if (!PUBLIC_OVERRIDES.has(path)) register(method, path, ADMIN_ONLY.has(path) ? [jwtAuth, requireAdmin, ...handlers] : [jwtAuth, ...handlers]);
  }

  // 405 for known paths with an unsupported method (Lumen MethodNotAllowedHttpException)
  for (const [path, methods] of methodsByPath) {
    router.all(path, (req, res) => {
      res.set('Allow', [...methods].join(', '));
      return send(res, { message: 'Method Not Allowed' }, 405);
    });
  }
  return router;
}

module.exports = { buildRouter, PUBLIC, PROTECTED, PUBLIC_OVERRIDES, ADMIN_ONLY };
