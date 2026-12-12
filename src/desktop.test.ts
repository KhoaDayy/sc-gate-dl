import { afterEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	appBrowserCandidates,
	appWindowArgs,
	defaultLibraryDir,
	isOlderInstance,
	openUrlCommand,
	shouldRestart,
	waitForWindowsClosed,
	webuiBuildIsStale,
	windowProfileDir,
} from './desktop';
import { psQuote, shortcutScript } from './desktopShortcut';

describe('desktop launcher helpers', () => {
	test('defaultLibraryDir is Music/sc-gate-dl', () => {
		expect(defaultLibraryDir('/home/me')).toBe(
			join('/home/me', 'Music', 'sc-gate-dl'),
		);
	});

	test('prefers Edge on Windows', () => {
		const candidates = appBrowserCandidates('win32', {
			PROGRAMFILES: 'C:\\PF',
			'PROGRAMFILES(X86)': 'C:\\PF86',
			LOCALAPPDATA: 'C:\\LAD',
		});
		expect(candidates[0]).toBe(
			'C:\\PF86\\Microsoft\\Edge\\Application\\msedge.exe',
		);
		expect(candidates).toContain(
			'C:\\LAD\\Google\\Chrome\\Application\\chrome.exe',
		);
	});

	test('window profile stays apart from the user browser', () => {
		expect(windowProfileDir('win32', { LOCALAPPDATA: 'C:\\LAD' })).toBe(
			join('C:\\LAD', 'sc-gate-dl', 'window'),
		);
		expect(windowProfileDir('linux', {}, '/home/me')).toBe(
			join('/home/me', '.local', 'share', 'sc-gate-dl', 'window'),
		);
	});

	test('app window arguments', () => {
		expect(appWindowArgs('http://127.0.0.1:4321/', '/p')).toEqual([
			'--app=http://127.0.0.1:4321/',
			'--user-data-dir=/p',
			'--no-first-run',
			'--no-default-browser-check',
			'--window-size=1280,900',
		]);
	});

	test('openUrlCommand', () => {
		expect(openUrlCommand('http://x/', 'win32')).toEqual([
			'cmd',
			'/c',
			'start',
			'""',
			'http://x/',
		]);
		expect(openUrlCommand('http://x/', 'darwin')).toEqual([
			'open',
			'http://x/',
		]);
	});
});

describe('webuiBuildIsStale', () => {
	const dirs: string[] = [];
	afterEach(async () => {
		for (const dir of dirs.splice(0)) await rm(dir, { recursive: true });
	});

	async function webui(): Promise<string> {
		const dir = await mkdtemp(join(tmpdir(), 'webui-'));
		dirs.push(dir);
		await mkdir(join(dir, 'src', 'components'), { recursive: true });
		await mkdir(join(dir, 'public'));
		await writeFile(join(dir, 'src', 'components', 'App.tsx'), 'x');
		return dir;
	}

	test('missing build is stale', async () => {
		expect(await webuiBuildIsStale(await webui())).toBe(true);
	});

	test('compares the build with the newest source', async () => {
		const dir = await webui();
		await mkdir(join(dir, 'dist'));
		const index = join(dir, 'dist', 'index.html');
		await writeFile(index, '<html>');
		const source = join(dir, 'src', 'components', 'App.tsx');
		await utimes(source, new Date(1000), new Date(1000));
		await utimes(index, new Date(2000), new Date(2000));
		expect(await webuiBuildIsStale(dir)).toBe(false);
		await utimes(source, new Date(3000), new Date(3000));
		expect(await webuiBuildIsStale(dir)).toBe(true);
	});
});

describe('desktop shortcut', () => {
	test('psQuote doubles single quotes', () => {
		expect(psQuote("C:\\Users\\O'Neil")).toBe("'C:\\Users\\O''Neil'");
	});

	test('shortcut script runs bun run app in the project folder', () => {
		const script = shortcutScript({
			shortcutPath: 'C:\\D\\sc-gate-dl.lnk',
			bunPath: 'C:\\bun.exe',
			workingDir: 'C:\\sc',
			iconPath: null,
		});
		expect(script).toContain("$link.TargetPath = 'C:\\bun.exe'");
		expect(script).toContain("$link.Arguments = 'run app'");
		expect(script).toContain("$link.WorkingDirectory = 'C:\\sc'");
		expect(script).not.toContain('IconLocation');
	});
});

describe('isOlderInstance', () => {
	test('another commit is older', () => {
		expect(isOlderInstance('aaa', 'bbb')).toBe(true);
	});
	test('the same commit, or an unknown one, is not', () => {
		expect(isOlderInstance('aaa', 'aaa')).toBe(false);
		expect(isOlderInstance(null, 'aaa')).toBe(false);
		expect(isOlderInstance('aaa', null)).toBe(false);
	});
});

describe('waitForWindowsClosed', () => {
	test('waits while windows keep asking, then returns', async () => {
		const ages = [2, null, 40, 151];
		let reads = 0;
		await waitForWindowsClosed(
			'http://x',
			150,
			async () => ages[reads++] ?? 0,
			async () => {},
		);
		expect(reads).toBe(4);
	});
});

describe('shouldRestart', () => {
	test('not when the server never started and stopped at once (setup)', () => {
		expect(shouldRestart({ everReady: false, ranMs: 2000, restarts: [] })).toBe(
			false,
		);
	});

	test('after a crash, even one soon after the last restart', () => {
		expect(
			shouldRestart({ everReady: true, ranMs: 3000, restarts: [], now: 1e6 }),
		).toBe(true);
	});

	test('gives up after 5 crashes in 2 minutes', () => {
		const now = 1e6;
		const recent = [now - 1000, now - 2000, now - 3000, now - 4000, now - 5000];
		expect(
			shouldRestart({ everReady: true, ranMs: 9e5, restarts: recent, now }),
		).toBe(false);
		expect(
			shouldRestart({
				everReady: true,
				ranMs: 9e5,
				restarts: recent.map((at) => at - 200_000),
				now,
			}),
		).toBe(true);
	});
});
