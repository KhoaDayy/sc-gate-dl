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

/** True while an item only waits for its turn. */
export function isWaitingToStart(stage: QueueStage): boolean {
	return stage === 'queued' || stage === 'pending';
}

/**
 * The list as Downloads shows it: what needs you, what is running, what waits
 * (next in line first), then what is done. The newest leads within the rest.
 */
export function sortQueue(items: readonly QueueItem[]): QueueItem[] {
	const rank = ({ stage }: QueueItem) => {
		if (isWaitingToStart(stage)) return 2;
		const group = queueGroup(stage);
		return group === 'active' ? 1 : group === 'done' ? 3 : 0;
	};
	return items
		.map((item, index) => ({ item, index, rank: rank(item) }))
		.sort(
			(a, b) =>
				a.rank - b.rank ||
				(a.rank === 2 ? a.index - b.index : b.index - a.index),
		)
		.map(({ item }) => item);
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

/** "Today", "Yesterday" or "3 Dec 2026", as a heading over a day's downloads. */
export function formatDay(date: Date, now = new Date()): string {
	const midnight = (daysAgo: number) =>
		new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
	if (date >= midnight(0)) return 'Today';
	if (date >= midnight(1)) return 'Yesterday';
	return date.toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
	});
}

/** The time of day a download finished, or nothing for a broken date. */
export function formatTime(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	return date.toLocaleTimeString(undefined, {
		hour: '2-digit',
		minute: '2-digit',
	});
}

/** History split into days, in the order the entries come. */
export function groupByDay(
	entries: readonly HistoryEntry[],
	now = new Date(),
): { day: string; entries: HistoryEntry[] }[] {
	const days: { day: string; entries: HistoryEntry[] }[] = [];
	for (const entry of entries) {
		const date = new Date(entry.finishedAt);
		const day = Number.isNaN(date.getTime()) ? 'Earlier' : formatDay(date, now);
		const last = days.at(-1);
		if (last?.day === day) last.entries.push(entry);
		else days.push({ day, entries: [entry] });
	}
	return days;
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

/** The code the server sends when a download needs a SoundCloud sign-in. */
const LOGIN_REQUIRED_CODE = 'SOUNDCLOUD_LOGIN_REQUIRED';

/** A refused API call, with the server's error code when it sent one. */
export class ApiError extends Error {
	readonly code: string | null;
	constructor(message: string, code: string | null) {
		super(message);
		this.name = 'ApiError';
		this.code = code;
	}
}

export async function apiError(response: Response): Promise<ApiError> {
	const body = (await response
		.clone()
		.json()
		.catch(() => null)) as { code?: unknown } | null;
	return new ApiError(
		await responseError(response),
		typeof body?.code === 'string' ? body.code : null,
	);
}

/** True when a call was refused because nobody is signed in to SoundCloud. */
export function isLoginRequired(error: unknown): boolean {
	return error instanceof ApiError && error.code === LOGIN_REQUIRED_CODE;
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

/** True when the server refuses downloads until someone signs in. */
export function isSignedOut(state: SoundcloudLogin | undefined): boolean {
	return state === 'missing' || state === 'invalid';
}

/** The first-run setup: never shown, showing, or finished or skipped. */
export type WelcomeState = 'open' | 'done' | null;

/**
 * The setup opens by itself on a fresh install: nobody has signed in yet. A
 * login that stopped working is not a first run.
 */
export function showWelcome(
	state: WelcomeState,
	login: SoundcloudLogin | undefined,
): boolean {
	return state === 'open' || (state === null && login === 'missing');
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

/** What a running download is doing, for the island and its row. */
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

/** A release's notes, as written on GitHub (Markdown). */
export type ReleaseNote = {
	tag: string;
	date: string | null;
	body: string;
	url: string | null;
};

/** `GET /api/app-release`: the packaged app's release and GitHub's newest. */
export type AppRelease = {
	version: string | null;
	latest: string | null;
	url: string | null;
	outdated: boolean;
	/** Newer releases' notes, or this release's own; older servers send none. */
	notes?: ReleaseNote[];
};

/** The installed app's own updater (electron/updater.cjs). */
export type UpdateState = {
	status:
		| 'unsupported'
		| 'idle'
		| 'checking'
		| 'current'
		| 'downloading'
		| 'ready'
		| 'error';
	version: string | null;
	percent: number;
	error: string | null;
};

export type AppUpdates = {
	state(): Promise<UpdateState | null>;
	check(): Promise<UpdateState | null>;
	install(): Promise<boolean>;
	onChange(listener: (state: UpdateState) => void): () => void;
};

/** The updater the installed app hands the page; null in a browser. */
export function appUpdates(host: unknown = globalThis): AppUpdates | null {
	const bridge = (host as { scGateDlApp?: { updates?: AppUpdates } })
		.scGateDlApp;
	return bridge?.updates ?? null;
}

export type UpdateAction = 'restart' | 'download' | 'check' | 'none';

/** What Settings says about updates, and the one thing it offers to do. */
export function releaseStatus(
	release: AppRelease | null,
	update: UpdateState | null = null,
): {
	label: string;
	hint: string;
	action: UpdateAction;
} {
	const own = update && update.status !== 'unsupported' ? update : null;
	if (own?.status === 'ready') {
		return {
			label: `${own.version ?? 'Update'} is ready`,
			hint: 'Restart to install it. Your settings and logins stay. It also installs the next time you close the app.',
			action: 'restart',
		};
	}
	if (own?.status === 'downloading') {
		return {
			label: `Downloading ${own.version ?? 'update'}`,
			hint: `${own.percent}% downloaded. You can keep using the app.`,
			action: 'none',
		};
	}
	if (!release || own?.status === 'checking') {
		return {
			label: 'Checking',
			hint: 'Looking for a newer release.',
			action: 'none',
		};
	}
	if (!release.version) {
		return {
			label: 'From source',
			hint: 'This copy runs from a Git checkout. Update it with git pull, then start it again.',
			action: 'none',
		};
	}
	if (release.outdated && release.latest) {
		return {
			label: `${release.latest} is out`,
			hint: own
				? `You have ${release.version}. It could not download here: get the installer and run it. Your settings and logins stay.`
				: `You have ${release.version}. Download the new installer and run it: your settings and logins stay.`,
			action: 'download',
		};
	}
	if (own?.status === 'error') {
		return {
			label: release.version,
			hint: `Could not look for updates: ${own.error ?? 'unknown error'}`,
			action: 'check',
		};
	}
	if (!release.latest) {
		return {
			label: release.version,
			hint: 'Could not reach GitHub to look for a newer release.',
			action: 'check',
		};
	}
	return {
		label: release.version,
		hint: 'This is the newest release.',
		action: 'check',
	};
}

export type NoteInline =
	| { kind: 'text'; text: string }
	| { kind: 'bold'; text: string }
	| { kind: 'code'; text: string }
	| { kind: 'link'; text: string; href: string };

export type NoteBlock =
	| { kind: 'heading'; inline: NoteInline[] }
	| { kind: 'item'; inline: NoteInline[] }
	| { kind: 'para'; inline: NoteInline[] };

/** A GitHub link's short name: #15 for a pull request, v0.2.0...v0.2.1 for a compare. */
function shortLink(href: string): string {
	const pull = /github\.com\/[^/]+\/[^/]+\/(?:pull|issues)\/(\d+)/.exec(href);
	if (pull) return `#${pull[1]}`;
	const compare = /github\.com\/[^/]+\/[^/]+\/compare\/([^?#\s]+)/.exec(href);
	if (compare?.[1]) return compare[1];
	return href.replace(/^https?:\/\//, '');
}

const INLINE =
	/\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s)<>]+)/g;

/** Bold, code, links and bare URLs; everything else stays text. */
export function parseInline(text: string): NoteInline[] {
	const out: NoteInline[] = [];
	let last = 0;
	for (const match of text.matchAll(INLINE)) {
		const at = match.index ?? 0;
		if (at > last) out.push({ kind: 'text', text: text.slice(last, at) });
		if (match[1] !== undefined) out.push({ kind: 'bold', text: match[1] });
		else if (match[2] !== undefined) out.push({ kind: 'code', text: match[2] });
		else if (match[3] !== undefined && match[4] !== undefined) {
			out.push({ kind: 'link', text: match[3], href: match[4] });
		} else if (match[5] !== undefined) {
			const href = match[5].replace(/[.,;:]+$/, '');
			out.push({ kind: 'link', text: shortLink(href), href });
			last = at + href.length;
			continue;
		}
		last = at + match[0].length;
	}
	if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
	return out;
}

/** Release notes as headings, list items and paragraphs, never as HTML. */
export function parseNotes(body: string): NoteBlock[] {
	const blocks: NoteBlock[] = [];
	let para: string[] = [];
	const flush = () => {
		if (para.length) {
			blocks.push({ kind: 'para', inline: parseInline(para.join(' ')) });
		}
		para = [];
	};
	for (const raw of body.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
		const line = raw.trim();
		const heading = /^#{1,6}\s+(.*)$/.exec(line);
		const item = /^[-*+]\s+(.*)$/.exec(line);
		if (!line) flush();
		else if (heading?.[1] !== undefined) {
			flush();
			// GitHub's own heading says what the section around it already does.
			if (/^what['’]s changed$/i.test(heading[1].trim())) continue;
			blocks.push({ kind: 'heading', inline: parseInline(heading[1]) });
		} else if (item?.[1] !== undefined) {
			flush();
			blocks.push({ kind: 'item', inline: parseInline(item[1]) });
		} else para.push(line);
	}
	flush();
	return blocks;
}
