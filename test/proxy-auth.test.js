import {assert} from 'chai';
import {resolveProxyUser, createProxyAuth} from '../libs/proxy-auth.js';

const fakeUser = (fields = {}) => ({
  id: 1,
  name: 'alice',
  deauthorizedAt: null,
  accounting: false,
  ...fields,
  toJSON() {
    const {toJSON, ...values} = this;
    return {...values};
  },
});

const fakeModel = ({existing = null, count = 0} = {}) => {
  const created = [];
  return {
    created,
    findOne: async ({where}) => (existing && existing.name === where.name ? existing : null),
    count: async () => count,
    create: async (values) => {
      const user = fakeUser({...values, id: 100 + created.length});
      created.push(user);
      return user;
    },
  };
};

const runMiddleware = (mw, req) => new Promise((resolve, reject) => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  let nextCalled = false;
  mw(req, res, (err) => {
    if (err) return reject(err);
    nextCalled = true;
    resolve({req, res, nextCalled});
  });
  setTimeout(() => {
    if (!nextCalled) resolve({req, res, nextCalled});
  }, 100);
});

describe('proxy-auth (CassetteOS SSO)', () => {
  it('returns an existing user without creating another', async () => {
    const existing = fakeUser({name: 'ogochan'});
    const User = fakeModel({existing, count: 3});
    const user = await resolveProxyUser('ogochan', {User});
    assert.equal(user, existing);
    assert.equal(User.created.length, 0);
  });

  it('auto-creates the first user with admin-like flags and a random password hash', async () => {
    const User = fakeModel({count: 0});
    const user = await resolveProxyUser('ogochan', {User});
    assert.equal(User.created.length, 1);
    assert.equal(user.name, 'ogochan');
    assert.isTrue(user.administrable);
    assert.isTrue(user.accounting);
    assert.isTrue(user.approvable);
    assert.match(user.hashPassword, /^\$2[aby]\$/);
    assert.notEqual(user.hashPassword, 'ogochan');
  });

  it('auto-creates later users without elevated flags', async () => {
    const User = fakeModel({count: 2});
    const user = await resolveProxyUser('member', {User});
    assert.equal(user.name, 'member');
    assert.isFalse(user.administrable);
    assert.isFalse(user.accounting);
  });

  it('rejects invalid/reserved names and respects autoCreate=false', async () => {
    const User = fakeModel({count: 0});
    assert.isNull(await resolveProxyUser('bad name', {User}));
    assert.isNull(await resolveProxyUser('../root', {User}));
    assert.isNull(await resolveProxyUser('root', {User}));
    assert.isNull(await resolveProxyUser('alice', {User, autoCreate: false}));
    assert.equal(User.created.length, 0);
  });

  it('logs in a user from a trusted header and saves session.user', async () => {
    const User = fakeModel({existing: fakeUser({name: 'ogochan', accounting: true})});
    const mw = createProxyAuth({User, headerName: 'X-Remote-User'});
    const req = {
      headers: {'x-remote-user': 'ogochan'},
      session: {},
      isAuthenticated: () => false,
      login(user, cb) {
        this.loggedIn = user;
        this.session.user = user.user;
        cb(null);
      },
    };
    req.session.save = (cb) => cb(null);
    const {nextCalled} = await runMiddleware(mw, req);
    assert.isTrue(nextCalled);
    assert.equal(req.loggedIn.user_name, 'ogochan');
    assert.equal(req.session.user.name, 'ogochan');
    assert.isTrue(req.session.user.accounting);
    assert.isUndefined(req.session.user.hashPassword);
  });

  it('does not re-login when the already-authenticated user matches', async () => {
    const User = fakeModel({existing: fakeUser({name: 'ogochan'})});
    const mw = createProxyAuth({User, headerName: 'X-Remote-User'});
    let loginCalls = 0;
    const req = {
      headers: {'x-remote-user': 'ogochan'},
      session: {user: {name: 'ogochan'}},
      isAuthenticated: () => true,
      login() { loginCalls += 1; },
    };
    const {nextCalled} = await runMiddleware(mw, req);
    assert.isTrue(nextCalled);
    assert.equal(loginCalls, 0);
  });

  it('falls through when disabled or header is missing, and blocks deactivated users', async () => {
    const User = fakeModel({count: 0});
    const disabled = createProxyAuth({User, headerName: null});
    const req1 = {headers: {'x-remote-user': 'ogochan'}, session: {}};
    let r = await runMiddleware(disabled, req1);
    assert.isTrue(r.nextCalled);
    assert.isUndefined(req1.session.user);

    const enabled = createProxyAuth({User, headerName: 'X-Remote-User'});
    const req2 = {headers: {}, session: {}};
    r = await runMiddleware(enabled, req2);
    assert.isTrue(r.nextCalled);

    User.findOne = async () => fakeUser({
      name: 'gone', deauthorizedAt: new Date(Date.now() - 1000),
    });
    const req3 = {headers: {'x-remote-user': 'gone'}, session: {}, isAuthenticated: () => false};
    r = await runMiddleware(enabled, req3);
    assert.equal(r.res.statusCode, 403);
    assert.equal(r.nextCalled, false);
  });
});
