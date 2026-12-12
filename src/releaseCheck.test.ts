import { expect, test } from 'bun:test';
import {
	checkLatestRelease,
	createReleaseChecker,
	isNewerVersion,
	parseVersion,
} from './releaseCheck';

const github = (body: unknown, status = 200) =>
	(async () => Response.json(body, { status })) as unknown as typeof fetch;

test('release tags compare by number, not as text', () => {
	expect(parseVersion('v0.1.10')).toEqual([0, 1, 10]);
	expect(parseVersion('nightly')).toBe(null);
	expect(isNewerVersion('v0.1.10', 'v0.1.9')).toBe(true);
	expect(isNewerVersion('v0.2.0', 'v0.1.9')).toBe(true);
	expect(isNewerVersion('v0.1.1', 'v0.1.1')).toBe(false);
	expect(isNewerVersion('v0.1.0', 'v0.1.1')).toBe(false);
	expect(isNewerVersion('nightly', 'v0.1.1')).toBe(false);
});

test('a newer release on GitHub makes the app outdated', async () => {
	const fetcher = github({
		tag_name: 'v0.1.2',
		html_url: 'https://github.com/KhoaDayy/sc-gate-dl/releases/tag/v0.1.2',
	});
	expect(await checkLatestRelease('v0.1.1', fetcher)).toEqual({
		version: 'v0.1.1',
		latest: 'v0.1.2',
		url: 'https://github.com/KhoaDayy/sc-gate-dl/releases/tag/v0.1.2',
		outdated: true,
	});
	expect((await checkLatestRelease('v0.1.2', fetcher)).outdated).toBe(false);
});

test('no version, a GitHub error or no network is never outdated', async () => {
	let asked = false;
	const never = (async () => {
		asked = true;
		return Response.json({});
	}) as unknown as typeof fetch;
	expect((await checkLatestRelease(null, never)).outdated).toBe(false);
	expect(asked).toBe(false);
	const failing = (async () => {
		throw new Error('offline');
	}) as unknown as typeof fetch;
	expect(await checkLatestRelease('v0.1.1', failing)).toEqual({
		version: 'v0.1.1',
		latest: null,
		url: null,
		outdated: false,
	});
	expect(
		(await checkLatestRelease('v0.1.1', github({ message: 'rate' }, 403)))
			.latest,
	).toBe(null);
});

test('the checker asks GitHub again only when told to', async () => {
	let calls = 0;
	const fetcher = (async () => {
		calls++;
		return Response.json({ tag_name: 'v0.1.1' });
	}) as unknown as typeof fetch;
	const check = createReleaseChecker('v0.1.1', fetcher);
	await check();
	await check();
	expect(calls).toBe(1);
	await check(true);
	expect(calls).toBe(2);
});
