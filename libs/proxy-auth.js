// Proxy-header single sign-on (for CassetteOS / reverse-proxy deployments).
//
// Disabled unless PROXY_AUTH_HEADER names the trusted header (for example
// X-Remote-User). When enabled, a missing/unknown header falls through to the
// normal login flow; a trusted header logs the matching Hieronymus user in
// automatically. New OS users are provisioned with a random password hash so
// local password login cannot be used for them.

import crypto from 'node:crypto';
import bcrypt from 'bcrypt';

import models from '../models/index.js';

const SALT_ROUNDS = 10;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const RESERVED_NAMES = new Set(['admin', 'manage', 'manager', 'root', 'api', 'user']);
const FLAG_FIELDS = [
  'accounting',
  'fiscalBrowsing',
  'approvable',
  'administrable',
  'companyManagement',
  'inventoryManagement',
  'personnelManagement',
  'personnelBrowsing',
  'aiManage',
];

export const proxyAuthHeader = () => {
  const v = process.env.PROXY_AUTH_HEADER;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
};

const autoCreateEnabled = () => process.env.PROXY_AUTH_AUTO_CREATE !== '0';

const flagsForNewUser = (firstUser) => {
  const out = {};
  for (const key of FLAG_FIELDS) out[key] = firstUser ? true : false;
  return out;
};

// Resolve (or optionally provision) the Hieronymus user for a proxy username.
// `UserModel` can be injected for tests.
export const resolveProxyUser = async (name, {
  User = models.User,
  autoCreate = autoCreateEnabled(),
} = {}) => {
  if (typeof name !== 'string') return null;
  const username = name.trim();
  if (!NAME_RE.test(username)) return null;

  let user = await User.findOne({where: {name: username}});
  if (user) return user;
  if (!autoCreate) return null;
  if (RESERVED_NAMES.has(username.toLowerCase())) return null;

  const count = await User.count();
  const password = crypto.randomBytes(32).toString('hex');
  user = await User.create({
    name: username,
    hashPassword: bcrypt.hashSync(password, SALT_ROUNDS),
    ...flagsForNewUser(count === 0),
  });
  return user;
};

const userValues = (user) => {
  const values = typeof user?.toJSON === 'function'
    ? user.toJSON()
    : {...(user?.dataValues ?? user)};
  delete values.hashPassword;
  return values;
};

export const createProxyAuth = ({
  User = models.User,
  headerName = proxyAuthHeader,
  autoCreate = autoCreateEnabled,
} = {}) => (req, res, next) => {
  const configuredHeader = typeof headerName === 'function' ? headerName() : headerName;
  if (!configuredHeader) return next();

  const raw = req.headers?.[configuredHeader.toLowerCase()];
  if (typeof raw !== 'string' || !raw.trim()) return next();
  const username = raw.trim();

  if (req.isAuthenticated?.() && req.session?.user?.name === username) {
    return next();
  }

  const allowCreate = typeof autoCreate === 'function' ? autoCreate() : autoCreate;
  resolveProxyUser(username, {User, autoCreate: allowCreate}).then((user) => {
    if (!user) return next(); // fall back to normal login flow
    const now = new Date();
    if (user.deauthorizedAt && user.deauthorizedAt < now) {
      return res.status(403).json({result: 'NG', message: 'user is deactivated'});
    }
    const values = userValues(user);
    req.login({user_name: username, user: values}, (err) => {
      if (err) return next(err);
      req.session.user = values;
      req.session.save((saveErr) => (saveErr ? next(saveErr) : next()));
    });
  }).catch(next);
};

export const proxyAuth = createProxyAuth();

export default proxyAuth;
