import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { AuthApiError } from '@supabase/supabase-js';
import { calls, reset, state, stores, user } from './fake-session-deps.ts';

const { continueWith, finishEmail, startSession } = await import('../src/lib/session.ts');

const login = () => finishEmail({ email: 'a@test.dev', mode: 'login' }, '123456');
const pending = () => stores.get('session')?.get('pending_merge');
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const failed = (code: string) => ({ error: { code, message: code } });
const merges = () => calls.filter((call) => call.startsWith('merge_guest'));

beforeEach(reset);

describe('logging in as a guest', () => {
  beforeEach(() => {
    state.session = user('guest', true);
  });

  it('mints a token before signing in, then merges and forgets it', async () => {
    await login();
    assert.deepStrictEqual(calls, ['create_merge_token', 'verifyOtp', 'merge_guest token-1']);
    assert.strictEqual(pending(), undefined);
  });

  it('does not sign in when the token cannot be minted', async () => {
    state.rpc.create_merge_token = [failed('500')];
    await assert.rejects(login());
    assert.ok(!calls.includes('verifyOtp'));
  });

  it('drops the token when sign-in fails', async () => {
    state.signInError = new AuthApiError('expired', 403, 'otp_expired');
    await assert.rejects(login());
    assert.deepStrictEqual(merges(), []);
    assert.strictEqual(pending(), undefined);
  });

  it('retries a failed merge once', async () => {
    state.rpc.merge_guest = [failed('500')];
    await login();
    assert.strictEqual(merges().length, 2);
    assert.strictEqual(pending(), undefined);
  });

  it('keeps the token for the next launch when the merge fails twice', async () => {
    state.rpc.merge_guest = [failed('500'), failed('500')];
    await assert.rejects(login());
    assert.match(pending() ?? '', /token-1/);
  });

  it('merges when Google already belongs to an account', async () => {
    state.linkError = new AuthApiError('taken', 422, 'identity_already_exists');
    await continueWith('google');
    assert.deepStrictEqual(calls, ['create_merge_token', 'signInWithIdToken', 'merge_guest token-1']);
  });

  it('does not merge when the identity links to the guest', async () => {
    await continueWith('google');
    assert.deepStrictEqual(merges(), []);
  });
});

describe('logging in without a guest session', () => {
  it('mints no token and merges nothing', async () => {
    await login();
    assert.deepStrictEqual(calls, ['verifyOtp']);
  });
});

describe('a merge left over from last launch', () => {
  const leftover = (ageMs: number) =>
    stores.get('session')?.set('pending_merge', JSON.stringify({ token: 'old', at: Date.now() - ageMs }));
  const launch = async () => {
    startSession()();
    await settle();
  };

  beforeEach(() => {
    state.session = user('account', false);
  });

  it('is finished', async () => {
    leftover(60_000);
    await launch();
    assert.deepStrictEqual(merges(), ['merge_guest old']);
    assert.strictEqual(pending(), undefined);
  });

  it('is dropped after fifteen minutes', async () => {
    leftover(16 * 60_000);
    await launch();
    assert.deepStrictEqual(merges(), []);
    assert.strictEqual(pending(), undefined);
  });

  it('waits while the user is still a guest', async () => {
    state.session = user('guest', true);
    leftover(60_000);
    await launch();
    assert.deepStrictEqual(merges(), []);
    assert.match(pending() ?? '', /old/);
  });

  it('is kept after a temporary error', async () => {
    state.rpc.merge_guest = [failed('500')];
    leftover(60_000);
    await launch();
    assert.match(pending() ?? '', /old/);
  });

  it('is dropped when the server rejects the token', async () => {
    state.rpc.merge_guest = [failed('22023')];
    leftover(60_000);
    await launch();
    assert.strictEqual(pending(), undefined);
  });
});

describe('session changes', () => {
  it('starts a guest when there is no session', async () => {
    startSession()();
    await settle();
    assert.deepStrictEqual(calls, ['signInAnonymously']);
  });

  it('does not start a guest when the session cannot be read', async () => {
    state.sessionError = new AuthApiError('offline', 500, 'unexpected_failure');
    startSession()();
    await settle();
    assert.deepStrictEqual(calls, []);
  });

  it('wipes the last user’s cached and offline data on sign-out', async () => {
    state.session = user('account', false);
    const stop = startSession();
    state.listener?.('SIGNED_OUT', null);
    await settle();
    stop();
    for (const call of ['queryClient.clear', 'clearOffline', 'resetPlayer', 'resetAnalytics', 'signInAnonymously'])
      assert.ok(calls.includes(call), call);
  });

  it('resets the player before clearing the caches, so nothing it queues survives', async () => {
    state.session = user('account', false);
    const stop = startSession();
    state.listener?.('SIGNED_OUT', null);
    await settle();
    stop();
    assert.ok(calls.indexOf('resetPlayer') < calls.indexOf('queryClient.clear'));
  });

  it('reloads queries only when the user changes', async () => {
    state.session = user('account', false);
    const stop = startSession();
    state.listener?.('SIGNED_IN', state.session);
    state.listener?.('TOKEN_REFRESHED', state.session);
    await settle();
    stop();
    assert.strictEqual(calls.filter((call) => call === 'queryClient.resetQueries').length, 1);
  });

  it('keeps the episode playing when a guest signs in', async () => {
    state.session = user('guest', true);
    const stop = startSession();
    state.listener?.('SIGNED_IN', state.session);
    state.session = user('account', false);
    state.listener?.('SIGNED_IN', state.session);
    await settle();
    stop();
    assert.ok(!calls.includes('resetPlayer'));
  });
});
