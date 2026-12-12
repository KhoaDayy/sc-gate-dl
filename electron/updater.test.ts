import { expect, test } from 'bun:test';
import { EventEmitter } from 'node:events';

const { createUpdates, CHECK_EVERY_MS } = require('./updater.cjs');

class FakeUpdater extends EventEmitter {
	autoDownload = false;
	autoInstallOnAppQuit = false;
	checks = 0;
	installed: unknown[] = [];
	fail: Error | null = null;
	async checkForUpdates() {
		this.checks++;
		this.emit('checking-for-update');
		if (this.fail) {
			this.emit('error', this.fail);
			throw this.fail;
		}
	}
	quitAndInstall(...args: unknown[]) {
		this.installed.push(args);
	}
}

function setup() {
	const updater = new FakeUpdater();
	const sent: { status: string }[] = [];
	const order: string[] = [];
	const updates = createUpdates({
		updater,
		send: (state: { status: string }) => sent.push(state),
		beforeInstall: async () => {
			order.push('server stopped');
		},
		log: () => {},
	});
	return { updater, sent, order, updates };
}

test('a source checkout has no updates', async () => {
	const updates = createUpdates({
		updater: null,
		send: () => {},
		beforeInstall: async () => {},
		log: () => {},
	});
	expect(updates.state().status).toBe('unsupported');
	expect((await updates.check()).status).toBe('unsupported');
	expect(await updates.install()).toBe(false);
});

test('a newer release downloads in the background and waits for a restart', async () => {
	const { updater, sent, order, updates } = setup();
	expect(updater.autoDownload).toBe(true);
	expect(updater.autoInstallOnAppQuit).toBe(true);
	expect(await updates.install()).toBe(false);

	await updates.check();
	expect(updates.state().status).toBe('checking');
	updater.emit('update-available', { version: '0.2.1' });
	expect(updates.state()).toMatchObject({
		status: 'downloading',
		version: 'v0.2.1',
		percent: 0,
	});
	updater.emit('download-progress', { percent: 41.6 });
	expect(updates.state().percent).toBe(42);
	// No second check while it downloads.
	await updates.check();
	expect(updater.checks).toBe(1);

	updater.emit('update-downloaded', { version: '0.2.1' });
	expect(updates.state()).toMatchObject({ status: 'ready', percent: 100 });
	// A later error does not undo the download.
	updater.emit('error', new Error('offline'));
	expect(updates.state().status).toBe('ready');

	updater.quitAndInstall = (...args: unknown[]) => {
		order.push('install');
		updater.installed.push(args);
	};
	expect(await updates.install()).toBe(true);
	expect(order).toEqual(['server stopped', 'install']);
	expect(updater.installed).toEqual([[true, true]]);
	expect(sent.map((s) => s.status)).toContain('downloading');
});

test('no update, or a failed check, says so and can check again', async () => {
	const { updater, updates } = setup();
	await updates.check();
	updater.emit('update-not-available', { version: '0.2.0' });
	expect(updates.state().status).toBe('current');

	updater.fail = new Error('HttpError: 404\nlatest.yml not found');
	await updates.check();
	expect(updates.state()).toMatchObject({
		status: 'error',
		error: 'HttpError: 404',
	});
	updater.fail = null;
	await updates.check();
	expect(updater.checks).toBe(3);
});

test('checks soon after the start, then every few hours', () => {
	const { updates } = setup();
	const timers: number[] = [];
	updates.schedule(
		(_fn: () => void, ms: number) => timers.push(ms),
		(_fn: () => void, ms: number) => timers.push(ms),
	);
	expect(timers).toEqual([10_000, CHECK_EVERY_MS]);
});
