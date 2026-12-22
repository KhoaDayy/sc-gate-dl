import { describe, expect, test } from 'bun:test';
import { createLoginGate, loginRequiredMessage } from './loginGate';
import type { SoundcloudLoginState } from './soundcloud';

function setup(state: SoundcloudLoginState, hasLogin = true) {
	const world = { state, hasLogin, now: 0, checks: 0 };
	const gate = createLoginGate({
		hasLogin: () => world.hasLogin,
		checkLogin: async () => {
			world.checks++;
			return world.state;
		},
		now: () => world.now,
	});
	return { world, gate };
}

describe('createLoginGate', () => {
	test('blocks without a login and does not ask SoundCloud', async () => {
		const { world, gate } = setup('valid', false);
		expect(await gate.blocked()).toBe('missing');
		expect(world.checks).toBe(0);
	});

	test('blocks a refused login until it works again', async () => {
		const { world, gate } = setup('invalid');
		expect(await gate.blocked()).toBe('invalid');
		world.state = 'valid';
		expect(await gate.blocked()).toBeNull();
	});

	test('lets downloads run when SoundCloud cannot be asked', async () => {
		const { gate } = setup('unverifiable');
		expect(await gate.blocked()).toBeNull();
	});

	test('trusts a valid login for five minutes', async () => {
		const { world, gate } = setup('valid');
		await gate.blocked();
		world.state = 'invalid';
		world.now = 4 * 60_000;
		expect(await gate.blocked()).toBeNull();
		expect(world.checks).toBe(1);
		world.now = 6 * 60_000;
		expect(await gate.blocked()).toBe('invalid');
	});

	test('a check that finds the login refused ends that trust', async () => {
		const { world, gate } = setup('valid');
		await gate.blocked();
		world.state = 'invalid';
		await gate.check();
		expect(await gate.blocked()).toBe('invalid');
	});

	test('shares one request between tracks added together', async () => {
		const { world, gate } = setup('valid');
		await Promise.all([gate.blocked(), gate.blocked(), gate.blocked()]);
		expect(world.checks).toBe(1);
	});

	test('ignores an answer about the login from before a reset', async () => {
		const answers: ((state: SoundcloudLoginState) => void)[] = [];
		const gate = createLoginGate({
			hasLogin: () => true,
			checkLogin: () => new Promise((resolve) => answers.push(resolve)),
		});
		const old = gate.blocked();
		gate.reset();
		const fresh = gate.blocked();
		answers[0]?.('valid');
		expect(await old).toBeNull();
		answers[1]?.('invalid');
		expect(await fresh).toBe('invalid');
		const again = gate.blocked();
		answers[2]?.('invalid');
		expect(await again).toBe('invalid');
	});
});

test('loginRequiredMessage says where to sign in', () => {
	expect(loginRequiredMessage('missing', true)).toContain('Settings');
	expect(loginRequiredMessage('invalid', false)).toContain('--login');
});
