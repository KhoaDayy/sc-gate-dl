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
