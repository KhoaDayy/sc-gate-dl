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

const page = (tag: string) =>
	`https://github.com/KhoaDayy/sc-gate-dl/releases/tag/${tag}`;
const release = (tag: string, extra: Record<string, unknown> = {}) => ({
	tag_name: tag,
	html_url: page(tag),
	body: `Notes for ${tag}\n`,
	published_at: '2026-12-12T16:00:00Z',
	...extra,
});

test('a newer release on GitHub makes the app outdated', async () => {
	const fetcher = github([release('v0.1.2'), release('v0.1.1')]);
	expect(await checkLatestRelease('v0.1.1', fetcher)).toEqual({
		version: 'v0.1.1',
		latest: 'v0.1.2',
		url: page('v0.1.2'),
		outdated: true,
		notes: [
			{
				tag: 'v0.1.2',
				date: '2026-12-12T16:00:00Z',
				body: 'Notes for v0.1.2',
				url: page('v0.1.2'),
			},
		],
	});
	expect((await checkLatestRelease('v0.1.2', fetcher)).outdated).toBe(false);
});

test('the notes list every newer release, newest first, without drafts', async () => {
	const fetcher = github([
		release('v0.2.0'),
		release('v0.3.0', { draft: true }),
		release('v0.2.1-beta', { prerelease: true }),
		release('v0.1.10'),
		release('v0.2.1'),
		release('v0.1.9'),
		{ name: 'no tag' },
	]);
	const result = await checkLatestRelease('v0.1.9', fetcher);
	expect(result.latest).toBe('v0.2.1');
	expect(result.notes.map((n) => n.tag)).toEqual([
		'v0.2.1',
		'v0.2.0',
		'v0.1.10',
	]);
});

test('an app on the newest release gets its own notes', async () => {
	const fetcher = github([release('v0.2.1'), release('v0.2.0')]);
	const result = await checkLatestRelease('v0.2.1', fetcher);
	expect(result.outdated).toBe(false);
	expect(result.notes.map((n) => n.tag)).toEqual(['v0.2.1']);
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
		notes: [],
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
		return Response.json([{ tag_name: 'v0.1.1' }]);
	}) as unknown as typeof fetch;
	const check = createReleaseChecker('v0.1.1', fetcher);
	await check();
	await check();
	expect(calls).toBe(1);
	await check(true);
	expect(calls).toBe(2);
});
