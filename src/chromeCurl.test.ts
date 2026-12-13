import { describe, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { findNewestChromeCurl } from './chromeCurl';

async function withDirs(
	count: number,
	run: (...dirs: string[]) => Promise<void>,
): Promise<void> {
	const dirs = await Promise.all(
		Array.from({ length: count }, () =>
			mkdtemp(join(tmpdir(), 'chrome-curl-')),
		),
	);
	try {
		await run(...dirs);
	} finally {
		await Promise.all(dirs.map((dir) => rm(dir, { recursive: true })));
	}
}

async function files(dir: string, names: string[]): Promise<void> {
	for (const name of names) await writeFile(join(dir, name), '');
}

describe('findNewestChromeCurl', () => {
	test('picks the highest plain Chrome version across PATH', () =>
		withDirs(2, async (a, b) => {
			await files(a, [
				'curl_chrome99',
				'curl_chrome131',
				'curl_chrome200_android',
				'curl_chrome300a',
				'curl_firefox400',
			]);
			await files(b, ['curl_chrome150']);
			const path = [join(a, 'missing'), a, b].join(delimiter);
			expect(await findNewestChromeCurl(path, '')).toEqual([
				join(b, 'curl_chrome150'),
			]);
		}));

	test('runs the program a Windows .bat wrapper names, not the wrapper', () =>
		withDirs(1, async (dir) => {
			await files(dir, [
				'curl-impersonate.exe',
				'curl_chrome131.exe',
				'curl_chrome150.bat',
				'curl_chrome154_macos.bat',
			]);
			expect(await findNewestChromeCurl(dir, '')).toEqual([
				join(dir, 'curl-impersonate.exe'),
				'--compressed',
				'--impersonate',
				'chrome150',
				'--ca-native',
			]);
		}));

	test('skips a .bat wrapper without its program beside it', () =>
		withDirs(1, async (dir) => {
			await files(dir, ['curl_chrome131.exe', 'curl_chrome150.bat']);
			expect(await findNewestChromeCurl(dir, '')).toEqual([
				join(dir, 'curl_chrome131.exe'),
			]);
		}));

	test("the app's own copy counts, and wins a tie with PATH", () =>
		withDirs(2, async (bundled, onPath) => {
			await files(bundled, ['curl-impersonate.exe', 'curl_chrome150.bat']);
			await files(onPath, ['curl_chrome150']);
			const command = await findNewestChromeCurl(onPath, bundled);
			expect(command?.[0]).toBe(join(bundled, 'curl-impersonate.exe'));
			await files(onPath, ['curl_chrome160']);
			expect(await findNewestChromeCurl(onPath, bundled)).toEqual([
				join(onPath, 'curl_chrome160'),
			]);
		}));

	test('returns undefined without a Chrome wrapper', async () => {
		expect(await findNewestChromeCurl('', '')).toBeUndefined();
	});
});
