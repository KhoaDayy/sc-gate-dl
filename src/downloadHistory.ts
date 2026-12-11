import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export type HistoryStatus = 'ready' | 'error' | 'cancelled';

export interface HistoryEntry {
	id: string;
	soundcloudUrl: string;
	title: string | null;
	artist: string | null;
	artworkUrl: string | null;
	status: HistoryStatus;
	/** File name inside [libraryDir] for a saved track. */
	filename: string | null;
	libraryDir: string | null;
	error: string | null;
	/** ISO time the job finished. */
	finishedAt: string;
}

/** Newest entries kept; older ones are dropped. */
export const HISTORY_LIMIT = 500;

/** `SC_GATE_DL_KEEP_HISTORY`: on unless set to 0, false, no or off. */
export function historyEnabledFromEnv(
	value = process.env.SC_GATE_DL_KEEP_HISTORY,
): boolean {
	return !['0', 'false', 'no', 'off'].includes(
		(value ?? '').trim().toLowerCase(),
	);
}

export function historyPathFromEnv(
	value = process.env.SC_GATE_DL_HISTORY_FILE,
): string {
	const trimmed = value?.trim();
	return trimmed || join('data', 'download-history.json');
}

function isHistoryEntry(value: unknown): value is HistoryEntry {
	if (!value || typeof value !== 'object') return false;
	const entry = value as Record<string, unknown>;
	return (
		typeof entry.id === 'string' &&
		typeof entry.soundcloudUrl === 'string' &&
		typeof entry.finishedAt === 'string' &&
		(entry.status === 'ready' ||
			entry.status === 'error' ||
			entry.status === 'cancelled')
	);
}

/**
 * Finished downloads, newest first, kept in a JSON file. Writes go through
 * one promise chain, so concurrent jobs never interleave a save.
 */
export class DownloadHistory {
	private entries: HistoryEntry[] | null = null;
	private chain: Promise<unknown> = Promise.resolve();

	constructor(
		private readonly path = historyPathFromEnv(),
		private readonly limit = HISTORY_LIMIT,
	) {}

	private async load(): Promise<HistoryEntry[]> {
		if (this.entries) return this.entries;
		try {
			const parsed: unknown = JSON.parse(await readFile(this.path, 'utf8'));
			this.entries = Array.isArray(parsed) ? parsed.filter(isHistoryEntry) : [];
		} catch {
			// Missing or unreadable: start empty and overwrite on the next save.
			this.entries = [];
		}
		return this.entries;
	}

	private async save(entries: HistoryEntry[]): Promise<void> {
		await mkdir(dirname(this.path), { recursive: true });
		const temp = `${this.path}.${crypto.randomUUID()}.tmp`;
		await writeFile(temp, `${JSON.stringify(entries, null, '\t')}\n`);
		await rename(temp, this.path);
	}

	private run<T>(task: () => Promise<T>): Promise<T> {
		const next = this.chain.then(task, task);
		this.chain = next.catch(() => undefined);
		return next;
	}

	list(): Promise<HistoryEntry[]> {
		return this.run(async () => [...(await this.load())]);
	}

	/** Adds [entry]; a later entry for the same job id replaces the earlier one. */
	add(entry: HistoryEntry): Promise<void> {
		return this.run(async () => {
			const entries = await this.load();
			const next = [entry, ...entries.filter((e) => e.id !== entry.id)].slice(
				0,
				this.limit,
			);
			this.entries = next;
			await this.save(next);
		});
	}

	/** Removes one entry, or all of them without [id]. */
	remove(id?: string): Promise<void> {
		return this.run(async () => {
			const entries = await this.load();
			const next = id ? entries.filter((e) => e.id !== id) : [];
			this.entries = next;
			await this.save(next);
		});
	}
}
