/** Types and pure helpers for the desktop app's extra panels. */

export type QueueStage =
	| 'pending'
	| 'fetching_track'
	| 'waiting_gate'
	| 'downloading'
	| 'processing_audio'
	| 'waiting_metadata'
	| 'ready'
	| 'error'
	| 'cancelled'
	| (string & {});

export interface QueueItem {
	id: string;
	soundcloudUrl: string;
	title: string | null;
	artist: string | null;
	artworkUrl: string | null;
	gateUrl: string | null;
	stage: QueueStage;
	/** headless, xvfb or headed: how this download's browser runs. */
	browserMode: string | null;
	message: string;
	percent: number;
	error: string | null;
	filename: string | null;
	libraryDir: string | null;
	createdAt: string;
}

export interface HistoryEntry {
	id: string;
	soundcloudUrl: string;
	title: string | null;
	artist: string | null;
	artworkUrl: string | null;
	status: 'ready' | 'error' | 'cancelled';
	filename: string | null;
	libraryDir: string | null;
	error: string | null;
	finishedAt: string;
}

export interface PlaylistTrack {
	id: number;
	url: string;
	title: string;
	artist: string;
	artworkUrl: string | null;
	durationMs: number;
	source: 'download' | 'gate' | 'none';
}

export interface Playlist {
	title: string;
	url: string;
	uploader: string;
	artworkUrl: string | null;
	tracks: PlaylistTrack[];
}

export type QueueGroup = 'active' | 'needs-you' | 'done' | 'failed';

/** Where a queue item belongs in the list. */
export function queueGroup(stage: QueueStage): QueueGroup {
	if (stage === 'ready') return 'done';
	if (stage === 'error' || stage === 'cancelled') return 'failed';
	if (stage === 'waiting_gate' || stage === 'waiting_metadata') {
		return 'needs-you';
	}
	return 'active';
}

/** True while the server is still working on the item. */
export function isQueueItemBusy(stage: QueueStage): boolean {
	return queueGroup(stage) === 'active';
}

/** SoundCloud links from pasted text, one per line or separated by spaces; duplicates dropped. */
export function parseLinks(text: string): string[] {
	const seen = new Set<string>();
	const links: string[] = [];
	for (const token of text.split(/[\s,]+/)) {
		const value = token.trim();
		if (!value) continue;
		const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
		let url: URL;
		try {
			url = new URL(withScheme);
		} catch {
			continue;
		}
		const host = url.hostname.replace(/^(www|m)\./, '');
		if (host !== 'soundcloud.com' && host !== 'on.soundcloud.com') continue;
		url.hash = '';
		const normalized = url.toString();
		if (seen.has(normalized)) continue;
		seen.add(normalized);
		links.push(normalized);
	}
	return links;
}

/** True for `soundcloud.com/artist/sets/name` links. */
export function isPlaylistLink(link: string): boolean {
	try {
		const url = new URL(link);
		const [, sets, name] = url.pathname.split('/').filter(Boolean);
		return sets === 'sets' && Boolean(name);
	} catch {
		return false;
	}
}

export function formatTrackDuration(ms: number): string {
	const total = Math.max(0, Math.round(ms / 1000));
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = String(total % 60).padStart(2, '0');
	return hours
		? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
		: `${minutes}:${seconds}`;
}

/** "Today 14:05", "Yesterday 09:12" or "3 Dec 2026". */
export function formatFinishedAt(iso: string, now = new Date()): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	const time = date.toLocaleTimeString(undefined, {
		hour: '2-digit',
		minute: '2-digit',
	});
	const startOfToday = new Date(now);
	startOfToday.setHours(0, 0, 0, 0);
	const dayMs = 24 * 60 * 60 * 1000;
	if (date >= startOfToday) return `Today ${time}`;
	if (date.getTime() >= startOfToday.getTime() - dayMs) {
		return `Yesterday ${time}`;
	}
	return date.toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
	});
}

/** Text search over history titles, artists and links. */
export function filterHistory(
	entries: HistoryEntry[],
	query: string,
	status: 'all' | HistoryEntry['status'] = 'all',
): HistoryEntry[] {
	const needle = query.trim().toLowerCase();
	return entries.filter(
		(entry) =>
			(status === 'all' || entry.status === status) &&
			(!needle ||
				[entry.title, entry.artist, entry.soundcloudUrl, entry.filename].some(
					(field) => field?.toLowerCase().includes(needle),
				)),
	);
}

/** Error text from an API response body. */
export async function responseError(response: Response): Promise<string> {
	try {
		const body = (await response.json()) as { error?: unknown };
		if (typeof body.error === 'string' && body.error) return body.error;
	} catch {
		// Not JSON.
	}
	return `HTTP ${response.status}`;
}

export type SoundcloudLogin = 'valid' | 'missing' | 'invalid' | 'unverifiable';
export type SpotifyLogin = 'present' | 'missing' | 'invalid' | 'expired';
export type LoginProvider = 'soundcloud' | 'spotify';

export interface Logins {
	soundcloud: SoundcloudLogin;
	spotify: SpotifyLogin;
	signingIn: LoginProvider | null;
	last: { provider: LoginProvider; ok: boolean; message: string } | null;
	warning: string | null;
}

/** How a login reads in Settings: chip text, chip colour, button label. */
export function loginView(state: SoundcloudLogin | SpotifyLogin): {
	label: string;
	group: QueueGroup;
	action: string;
} {
	if (state === 'valid' || state === 'present')
		return { label: 'Signed in', group: 'done', action: 'Sign in again' };
	if (state === 'unverifiable')
		return {
			label: 'Could not check',
			group: 'active',
			action: 'Sign in again',
		};
	if (state === 'missing')
		return { label: 'Not signed in', group: 'needs-you', action: 'Sign in' };
	return { label: 'Signed out', group: 'failed', action: 'Sign in again' };
}

/** What `/api/soundcloud/cleanup` and a track's cleanup answer. */
export interface CleanupResult {
	unfollowed: number;
	unliked: number;
	deletedComments: number;
	deletedReposts: number;
	failed?: number;
	firstError?: string | null;
}

function plural(n: number, word: string): string {
	return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** "2 unfollows, 1 unlike" — or null when nothing was there. */
export function cleanupSummary(result: CleanupResult): string | null {
	const parts: string[] = [];
	if (result.unfollowed > 0) parts.push(plural(result.unfollowed, 'unfollow'));
	if (result.unliked > 0) parts.push(plural(result.unliked, 'unlike'));
	if (result.deletedComments > 0)
		parts.push(`${plural(result.deletedComments, 'comment')} deleted`);
	if (result.deletedReposts > 0)
		parts.push(`${plural(result.deletedReposts, 'repost')} deleted`);
	return parts.length ? parts.join(', ') : null;
}

/**
 * Downloads that finished since the last look: seen before in another stage,
 * now done. Ones already done when first seen (an earlier session) are not.
 */
export function newlyFinished(
	before: ReadonlyMap<string, QueueItem['stage']>,
	items: readonly QueueItem[],
): string[] {
	return items
		.filter((item) => {
			const was = before.get(item.id);
			return (
				was !== undefined &&
				queueGroup(was) !== 'done' &&
				queueGroup(item.stage) === 'done'
			);
		})
		.map((item) => item.id);
}

const RUNNING_LABELS: Record<string, string> = {
	pending: 'Waiting to start',
	queued: 'Waiting to start',
	fetching_track: 'Reading the track',
	waiting_bandcamp_track: 'Finding it on Bandcamp',
	initializing_browser: 'Opening the browser',
	preparing_logins: 'Signing in',
	handling_gates: 'Getting the link',
	downloading: 'Downloading',
	processing_audio: 'Converting',
	cancelling: 'Cancelling',
};

/** What a running download is doing, for the island. */
export function runningLabel(stage: QueueStage): string {
	return RUNNING_LABELS[stage] ?? 'Working';
}

/** A `.env` setting the app edits (see src/appConfig.ts). */
export interface ConfigField {
	key: string;
	group: 'gate' | 'handles' | 'network';
	label: string;
	kind: 'text' | 'email' | 'secret' | 'switch';
	hint?: string;
	placeholder?: string;
	required?: boolean;
}

export interface ConfigValue {
	key: string;
	value: string | boolean | null;
	set: boolean;
}

export interface AppConfig {
	fields: ConfigField[];
	values: ConfigValue[];
	missing: string[];
}

/**
 * What a Save sends: only fields that changed. A secret goes only when typed
 * or cleared, since the app never has its value.
 */
export function configChanges(
	fields: ConfigField[],
	saved: ConfigValue[],
	draft: Record<string, string | boolean>,
	cleared: ReadonlySet<string>,
): Record<string, string | boolean> {
	const changes: Record<string, string | boolean> = {};
	for (const field of fields) {
		const before = saved.find((v) => v.key === field.key);
		const now = draft[field.key];
		if (field.kind === 'secret') {
			if (typeof now === 'string' && now.trim()) changes[field.key] = now;
			else if (cleared.has(field.key) && before?.set) changes[field.key] = '';
			continue;
		}
		if (now === undefined) continue;
		const was = before?.value ?? (field.kind === 'switch' ? false : '');
		if (typeof now === 'string' ? now.trim() !== was : now !== was) {
			changes[field.key] = typeof now === 'string' ? now.trim() : now;
		}
	}
	return changes;
}

/** `GET /api/app-release`: the packaged app's release and GitHub's newest. */
export type AppRelease = {
	version: string | null;
	latest: string | null;
	url: string | null;
	outdated: boolean;
};

/** What Settings says about updates. */
export function releaseStatus(release: AppRelease | null): {
	label: string;
	hint: string;
} {
	if (!release)
		return { label: 'Checking', hint: 'Looking for a newer release.' };
	if (!release.version) {
		return {
			label: 'From source',
			hint: 'This copy runs from a Git checkout. Update it with git pull, then start it again.',
		};
	}
	if (release.outdated && release.latest) {
		return {
			label: `${release.latest} is out`,
			hint: `You have ${release.version}. Download the new zip and unzip it over this folder: your settings and logins stay.`,
		};
	}
	if (!release.latest) {
		return {
			label: release.version,
			hint: 'Could not reach GitHub to look for a newer release.',
		};
	}
	return { label: release.version, hint: 'This is the newest release.' };
}
