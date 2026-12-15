'use strict';

const { rateLimit } = require('express-rate-limit');
const config = require('../config/environment');

const skipInTests = () => config.isTest && process.env.RATE_LIMIT_IN_TESTS !== 'true';

/** Brute-force protection for /auth, /adminLogin, /generate_reset_password, /checkpass. */
const loginLimiter = rateLimit({
  windowMs: config.rateLimit.loginWindowMs,
  limit: config.rateLimit.loginMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTests,
  message: { status: false, success: false, message: 'Too many attempts. Please try again later.' },
});

/** Generous global limit to blunt scraping / abuse of the public endpoints. */
const apiLimiter = rateLimit({
  windowMs: config.rateLimit.apiWindowMs,
  limit: config.rateLimit.apiMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTests,
  message: { status: false, success: false, message: 'Too many requests. Please slow down.' },
});

module.exports = { loginLimiter, apiLimiter };
