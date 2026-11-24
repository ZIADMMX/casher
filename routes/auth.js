const express = require('express');
const router = express.Router();
const authService = require('../electron/services/auth.service');
const { generateCsrfToken } = require('../electron/security/csrfProtection');

router.get('/auth/csrf-token', (req, res) => {
  const token = typeof req.csrfToken === 'function' ? req.csrfToken() : generateCsrfToken();
  res.setHeader('X-CSRF-Token', token);
  res.json({ csrfToken: token });
});

router.get('/auth/profile', (req, res, next) => {
  try {
    authService.requireAuth();
    res.json({ profile: authService.getMyProfile() });
  } catch (err) {
    next(err);
  }
});

router.put('/auth/profile', (req, res, next) => {
  try {
    authService.requireAuth();
    res.json({ profile: authService.saveMyProfile(req.body) });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/login', (req, res, next) => {
  try {
    const { username, password } = req.body;
    // لا نستخدم المستدعي الافتراضي حتى لا يُحفظ توكن الـ API كجلسة افتراضية مشتركة
    const session = authService.login(username, password, 'rest-api');
    const csrfToken = typeof req.csrfToken === 'function' ? req.csrfToken(session?.id) : generateCsrfToken(session?.id);
    res.setHeader('X-CSRF-Token', csrfToken);
    res.json({ success: true, session, csrfToken });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/logout', (req, res, next) => {
  try {
    authService.logout(req.token);
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

router.get('/auth/session', (req, res, next) => {
  try {
    res.json({ session: authService.getCurrentSession() });
  } catch (err) {
    next(err);
  }
});

router.get('/users', (req, res, next) => {
  try {
    authService.requireAdmin(req.token);
    res.json(authService.getAllUsers());
  } catch (err) {
    next(err);
  }
});

module.exports = router;
