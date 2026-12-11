import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	DownloadHistory,
	type HistoryEntry,
	historyEnabledFromEnv,
	historyPathFromEnv,
} from './downloadHistory';

const dirs: string[] = [];
async function tempFile(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'history-'));
	dirs.push(dir);
	return join(dir, 'nested', 'history.json');
}
afterEach(async () => {
	for (const dir of dirs.splice(0)) await rm(dir, { recursive: true });
});

function entry(id: string, extra: Partial<HistoryEntry> = {}): HistoryEntry {
	return {
		id,
		soundcloudUrl: `https://soundcloud.com/a/${id}`,
		title: id,
		artist: 'a',
		artworkUrl: null,
		status: 'ready',
		filename: `${id}.mp3`,
		libraryDir: '/music',
		error: null,
		finishedAt: '2026-01-01T00:00:00.000Z',
		...extra,
	};
}

describe('DownloadHistory', () => {
	test('starts empty when the file is missing', async () => {
		expect(await new DownloadHistory(await tempFile()).list()).toEqual([]);
	});

	test('keeps newest first, replaces the same id and persists', async () => {
		const path = await tempFile();
		const history = new DownloadHistory(path);
		await history.add(entry('one'));
		await history.add(entry('two'));
		await history.add(entry('one', { status: 'error', error: 'boom' }));
		const reloaded = await new DownloadHistory(path).list();
		expect(reloaded.map((e) => [e.id, e.status])).toEqual([
			['one', 'error'],
			['two', 'ready'],
		]);
	});

	test('caps the number of entries', async () => {
		const history = new DownloadHistory(await tempFile(), 2);
		await Promise.all(['a', 'b', 'c'].map((id) => history.add(entry(id))));
		expect((await history.list()).length).toBe(2);
	});

	test('removes one entry or all', async () => {
		const path = await tempFile();
		const history = new DownloadHistory(path);
		await history.add(entry('a'));
		await history.add(entry('b'));
		await history.remove('a');
		expect((await history.list()).map((e) => e.id)).toEqual(['b']);
		await history.remove();
		expect(JSON.parse(await readFile(path, 'utf8'))).toEqual([]);
	});

	test('drops invalid entries from a hand-edited file', async () => {
		const path = await tempFile();
		const history = new DownloadHistory(path);
		await history.add(entry('ok'));
		await writeFile(
			path,
			JSON.stringify([
				entry('ok'),
				{ id: 1 },
				'x',
				entry('bad', { status: 'nope' as 'ready' }),
			]),
		);
		expect((await new DownloadHistory(path).list()).map((e) => e.id)).toEqual([
			'ok',
		]);
	});
});

test('historyPathFromEnv', () => {
	expect(historyPathFromEnv(undefined)).toBe(
		join('data', 'download-history.json'),
	);
	expect(historyPathFromEnv('  /x/h.json ')).toBe('/x/h.json');
});

test('historyEnabledFromEnv', () => {
	expect(historyEnabledFromEnv(undefined)).toBe(true);
	expect(historyEnabledFromEnv('')).toBe(true);
	expect(historyEnabledFromEnv('1')).toBe(true);
	expect(historyEnabledFromEnv('0')).toBe(false);
	expect(historyEnabledFromEnv(' Off ')).toBe(false);
	expect(historyEnabledFromEnv('false')).toBe(false);
});
