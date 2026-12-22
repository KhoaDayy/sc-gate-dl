import { describe, expect, test } from 'bun:test';
import {
	apiError,
	appUpdates,
	type ConfigField,
	cleanupSummary,
	configChanges,
	filterHistory,
	formatTime,
	formatTrackDuration,
	groupByDay,
	type HistoryEntry,
	isLoginRequired,
	isPlaylistLink,
	isSignedOut,
	loginView,
	newlyFinished,
	parseInline,
	parseLinks,
	parseNotes,
	type QueueItem,
	queueGroup,
	releaseStatus,
	runningLabel,
	showWelcome,
	sortQueue,
	type UpdateState,
} from './desktopApi';

describe('parseLinks', () => {
	test('keeps SoundCloud links, adds https and drops duplicates', () => {
		expect(
			parseLinks(`soundcloud.com/a/one
https://soundcloud.com/a/one#t=1, https://m.soundcloud.com/a/two
https://example.com/x   not-a-link https://on.soundcloud.com/abc`),
		).toEqual([
			'https://soundcloud.com/a/one',
			'https://m.soundcloud.com/a/two',
			'https://on.soundcloud.com/abc',
		]);
	});
});

test('isPlaylistLink', () => {
	expect(isPlaylistLink('https://soundcloud.com/a/sets/mix')).toBe(true);
	expect(isPlaylistLink('https://soundcloud.com/a/track')).toBe(false);
	expect(isPlaylistLink('nope')).toBe(false);
});

test('queueGroup', () => {
	expect(queueGroup('downloading')).toBe('active');
	expect(queueGroup('waiting_gate')).toBe('needs-you');
	expect(queueGroup('ready')).toBe('done');
	expect(queueGroup('cancelled')).toBe('failed');
});

test('formatTrackDuration', () => {
	expect(formatTrackDuration(245_000)).toBe('4:05');
	expect(formatTrackDuration(3_725_000)).toBe('1:02:05');
});

const entryAt = (id: string, finishedAt: string): HistoryEntry => ({
	id,
	soundcloudUrl: `https://soundcloud.com/a/${id}`,
	title: id,
	artist: null,
	artworkUrl: null,
	status: 'ready',
	filename: null,
	libraryDir: null,
	error: null,
	finishedAt,
});

test('groupByDay splits history at midnight and keeps its order', () => {
	const now = new Date(2026, 11, 11, 15, 0);
	const at = (day: number, hour: number) =>
		new Date(2026, 11, day, hour, 5).toISOString();
	const days = groupByDay(
		[
			entryAt('a', at(11, 9)),
			entryAt('b', at(11, 0)),
			entryAt('c', at(10, 23)),
			entryAt('d', at(3, 9)),
			entryAt('e', 'bad'),
		],
		now,
	);
	expect(days.map(({ entries }) => entries.map((e) => e.id))).toEqual([
		['a', 'b'],
		['c'],
		['d'],
		['e'],
	]);
	expect(days[0]?.day).toBe('Today');
	expect(days[1]?.day).toBe('Yesterday');
	expect(days[2]?.day).toContain('2026');
	expect(days[3]?.day).toBe('Earlier');
	expect(formatTime('bad')).toBe('');
});

test('sortQueue: what needs you, running, next in line, then done', () => {
	const items = (
		[
			['done-old', 'ready'],
			['failed', 'error'],
			['next', 'queued'],
			['later', 'queued'],
			['running', 'downloading'],
			['tags', 'waiting_metadata'],
			['done-new', 'ready'],
		] as const
	).map(([id, stage]) => ({ id, stage }) as QueueItem);
	expect(sortQueue(items).map((item) => item.id)).toEqual([
		'tags',
		'failed',
		'running',
		'next',
		'later',
		'done-new',
		'done-old',
	]);
});

test('filterHistory', () => {
	const base: HistoryEntry = {
		id: '1',
		soundcloudUrl: 'https://soundcloud.com/a/b',
		title: 'Tay Trai',
		artist: 'Hung Bea',
		artworkUrl: null,
		status: 'ready',
		filename: null,
		libraryDir: null,
		error: null,
		finishedAt: '',
	};
	const entries = [
		base,
		{ ...base, id: '2', title: 'Other', status: 'error' as const },
	];
	expect(filterHistory(entries, 'tay').map((e) => e.id)).toEqual(['1']);
	expect(filterHistory(entries, '', 'error').map((e) => e.id)).toEqual(['2']);
	expect(filterHistory(entries, '  ').length).toBe(2);
});

describe('loginView', () => {
	test('a working login offers to sign in again', () => {
		expect(loginView('valid')).toEqual({
			label: 'Signed in',
			group: 'done',
			action: 'Sign in again',
		});
		expect(loginView('present').label).toBe('Signed in');
	});

	test('a missing login asks to sign in', () => {
		expect(loginView('missing')).toEqual({
			label: 'Not signed in',
			group: 'needs-you',
			action: 'Sign in',
		});
	});

	test('a dead login reads as signed out', () => {
		for (const state of ['invalid', 'expired'] as const) {
			expect(loginView(state).group).toBe('failed');
		}
		expect(loginView('unverifiable').label).toBe('Could not check');
	});
});

describe('newlyFinished', () => {
	const item = (id: string, stage: QueueItem['stage']) =>
		({ id, stage }) as QueueItem;

	test('offers only downloads seen finishing, not ones already done', () => {
		const before = new Map<string, QueueItem['stage']>([
			['a', 'downloading'],
			['b', 'ready'],
			['c', 'waiting_metadata'],
		]);
		expect(
			newlyFinished(before, [
				item('a', 'ready'),
				item('b', 'ready'),
				item('c', 'waiting_metadata'),
				item('d', 'ready'),
			]),
		).toEqual(['a']);
	});

	test('a failed download is not offered', () => {
		const before = new Map<string, QueueItem['stage']>([['a', 'downloading']]);
		expect(newlyFinished(before, [item('a', 'error')])).toEqual([]);
	});
});

describe('cleanupSummary', () => {
	test('names what was undone', () => {
		expect(
			cleanupSummary({
				unfollowed: 2,
				unliked: 1,
				deletedComments: 1,
				deletedReposts: 0,
			}),
		).toBe('2 unfollows, 1 unlike, 1 comment deleted');
	});

	test('is empty when nothing was there', () => {
		expect(
			cleanupSummary({
				unfollowed: 0,
				unliked: 0,
				deletedComments: 0,
				deletedReposts: 0,
			}),
		).toBeNull();
	});
});

describe('runningLabel', () => {
	test('names the step, not just downloading', () => {
		expect(runningLabel('handling_gates')).toBe('Getting the link');
		expect(runningLabel('fetching_track')).toBe('Reading the track');
		expect(runningLabel('downloading')).toBe('Downloading');
		expect(runningLabel('processing_audio')).toBe('Converting');
		expect(runningLabel('something_new')).toBe('Working');
	});
});

describe('configChanges', () => {
	const fields: ConfigField[] = [
		{ key: 'GATE_NAME', group: 'gate', label: 'Name', kind: 'text' },
		{ key: 'SC_API_PROXY', group: 'network', label: 'Proxy', kind: 'secret' },
		{ key: 'GPU', group: 'network', label: 'GPU', kind: 'switch' },
	];
	const saved = [
		{ key: 'GATE_NAME', value: 'Alex', set: true },
		{ key: 'SC_API_PROXY', value: null, set: true },
		{ key: 'GPU', value: false, set: false },
	];

	test('sends only what changed', () => {
		expect(
			configChanges(
				fields,
				saved,
				{ GATE_NAME: ' Alex ', GPU: true },
				new Set(),
			),
		).toEqual({ GPU: true });
	});

	test('a saved secret is left alone unless typed or cleared', () => {
		expect(
			configChanges(fields, saved, { SC_API_PROXY: '' }, new Set()),
		).toEqual({});
		expect(
			configChanges(
				fields,
				saved,
				{ SC_API_PROXY: '' },
				new Set(['SC_API_PROXY']),
			),
		).toEqual({ SC_API_PROXY: '' });
		expect(
			configChanges(fields, saved, { SC_API_PROXY: 'http://h:1' }, new Set()),
		).toEqual({ SC_API_PROXY: 'http://h:1' });
	});
});

describe('releaseStatus', () => {
	test('names the newer release and how to update', () => {
		const status = releaseStatus({
			version: 'v0.1.1',
			latest: 'v0.1.2',
			url: 'https://github.com/x/releases/tag/v0.1.2',
			outdated: true,
		});
		expect(status.label).toBe('v0.1.2 is out');
		expect(status.hint).toContain('You have v0.1.1');
		expect(status.action).toBe('download');
	});

	test('up to date, offline and from source read apart', () => {
		const base = { url: null, outdated: false };
		expect(
			releaseStatus({ ...base, version: 'v0.1.1', latest: 'v0.1.1' }).hint,
		).toBe('This is the newest release.');
		expect(
			releaseStatus({ ...base, version: 'v0.1.1', latest: null }).hint,
		).toContain('Could not reach GitHub');
		expect(releaseStatus({ ...base, version: null, latest: null }).label).toBe(
			'From source',
		);
		expect(releaseStatus(null).label).toBe('Checking');
	});

	const update = (patch: Partial<UpdateState>): UpdateState => ({
		status: 'idle',
		version: null,
		percent: 0,
		error: null,
		...patch,
	});
	const outdated = {
		version: 'v0.2.0',
		latest: 'v0.2.1',
		url: 'https://github.com/x/releases/tag/v0.2.1',
		outdated: true,
	};

	test('the installed app downloads, then offers a restart', () => {
		const downloading = releaseStatus(
			outdated,
			update({ status: 'downloading', version: 'v0.2.1', percent: 42 }),
		);
		expect(downloading.label).toBe('Downloading v0.2.1');
		expect(downloading.hint).toStartWith('42%');
		expect(downloading.action).toBe('none');
		const ready = releaseStatus(
			outdated,
			update({ status: 'ready', version: 'v0.2.1', percent: 100 }),
		);
		expect(ready.label).toBe('v0.2.1 is ready');
		expect(ready.action).toBe('restart');
	});

	test('a failed download falls back to the installer page', () => {
		const status = releaseStatus(
			outdated,
			update({ status: 'error', error: 'HttpError: 404' }),
		);
		expect(status.action).toBe('download');
		expect(status.hint).toContain('could not download here');
		const current = releaseStatus(
			{ ...outdated, latest: 'v0.2.0', outdated: false },
			update({ status: 'error', error: 'offline' }),
		);
		expect(current.hint).toBe('Could not look for updates: offline');
		expect(current.action).toBe('check');
	});
});

test('appUpdates is the bridge the installed app gives the page', () => {
	expect(appUpdates({})).toBe(null);
	const updates = { state: async () => null };
	expect(appUpdates({ scGateDlApp: { updates } })).toBe(updates as never);
});

describe('release notes', () => {
	test('GitHub generated notes read as headings and items with short links', () => {
		const blocks =
			parseNotes(`<!-- Release notes generated using configuration in .github/release.yml -->

## What's Changed
### Fixed
* Line up History by @KhoaDayy in https://github.com/KhoaDayy/sc-gate-dl/pull/15


**Full Changelog**: https://github.com/KhoaDayy/sc-gate-dl/compare/v0.2.0...v0.2.1`);
		// "What's Changed" is left out: Settings says "What's new" above it.
		expect(blocks.map((b) => b.kind)).toEqual(['heading', 'item', 'para']);
		expect(blocks[0]?.inline).toEqual([{ kind: 'text', text: 'Fixed' }]);
		expect(blocks[1]?.inline).toEqual([
			{ kind: 'text', text: 'Line up History by @KhoaDayy in ' },
			{
				kind: 'link',
				text: '#15',
				href: 'https://github.com/KhoaDayy/sc-gate-dl/pull/15',
			},
		]);
		expect(blocks[2]?.inline).toEqual([
			{ kind: 'bold', text: 'Full Changelog' },
			{ kind: 'text', text: ': ' },
			{
				kind: 'link',
				text: 'v0.2.0...v0.2.1',
				href: 'https://github.com/KhoaDayy/sc-gate-dl/compare/v0.2.0...v0.2.1',
			},
		]);
	});

	test('hand-written notes: code, links, and no HTML or script links', () => {
		expect(
			parseInline(
				'Run `sc-gate-dl-Setup.exe`, see [docs](https://example.com/d). <b>x</b> [bad](javascript:alert(1))',
			),
		).toEqual([
			{ kind: 'text', text: 'Run ' },
			{ kind: 'code', text: 'sc-gate-dl-Setup.exe' },
			{ kind: 'text', text: ', see ' },
			{ kind: 'link', text: 'docs', href: 'https://example.com/d' },
			{ kind: 'text', text: '. <b>x</b> [bad](javascript:alert(1))' },
		]);
		expect(parseNotes('one\ntwo\n\nthree')).toEqual([
			{ kind: 'para', inline: [{ kind: 'text', text: 'one two' }] },
			{ kind: 'para', inline: [{ kind: 'text', text: 'three' }] },
		]);
	});
});

describe('sign-in needed', () => {
	test('is told apart from other refused calls, and keeps the message', async () => {
		const refused = await apiError(
			Response.json(
				{ error: 'Sign in first', code: 'SOUNDCLOUD_LOGIN_REQUIRED' },
				{ status: 401 },
			),
		);
		expect(refused.message).toBe('Sign in first');
		expect(isLoginRequired(refused)).toBe(true);
		expect(
			isLoginRequired(await apiError(new Response('no', { status: 401 }))),
		).toBe(false);
	});

	test('only a missing or refused login counts as signed out', () => {
		expect(isSignedOut('missing')).toBe(true);
		expect(isSignedOut('invalid')).toBe(true);
		expect(isSignedOut('unverifiable')).toBe(false);
		expect(isSignedOut('valid')).toBe(false);
		expect(isSignedOut(undefined)).toBe(false);
	});
});

test('showWelcome: only a fresh install, until finished or skipped', () => {
	expect(showWelcome(null, undefined)).toBe(false);
	expect(showWelcome(null, 'missing')).toBe(true);
	expect(showWelcome(null, 'invalid')).toBe(false);
	expect(showWelcome(null, 'valid')).toBe(false);
	// Signing in does not end it halfway.
	expect(showWelcome('open', 'valid')).toBe(true);
	expect(showWelcome('done', 'missing')).toBe(false);
});
