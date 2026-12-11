import {
	Download,
	FolderOpen,
	History,
	ListMusic,
	ListOrdered,
	RotateCcw,
	Settings,
	X,
} from 'lucide-react';
import {
	type FormEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import { toast } from 'sonner';
import App from './App';
import { resolveApiBase } from './apiBase';
import { ConfirmDialog } from './ConfirmDialog';
import {
	filterHistory,
	formatFinishedAt,
	formatTrackDuration,
	type HistoryEntry,
	isPlaylistLink,
	isQueueItemBusy,
	type Playlist,
	parseLinks,
	type QueueItem,
	queueGroup,
	responseError,
} from './desktopApi';
import './DesktopShell.css';

const API_BASE = resolveApiBase(
	typeof window === 'undefined' ? undefined : window.location,
	import.meta.env.PUBLIC_API_BASE_URL,
);

type Tab = 'download' | 'queue' | 'playlist' | 'history' | 'settings';

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
	{ id: 'download', label: 'Download', icon: <Download /> },
	{ id: 'queue', label: 'Queue', icon: <ListOrdered /> },
	{ id: 'playlist', label: 'Playlist', icon: <ListMusic /> },
	{ id: 'history', label: 'History', icon: <History /> },
	{ id: 'settings', label: 'Settings', icon: <Settings /> },
];

const QUEUE_FORMAT_KEY = 'sc-gate-dl-queue-format';
const QUEUE_BROWSER_MODE_KEY = 'sc-gate-dl-queue-browser-mode';

const FORMATS = [
	{ value: 'mp3-320', label: 'MP3' },
	{ value: 'm4a-aac', label: 'M4A (AAC)' },
	{ value: 'flac', label: 'FLAC' },
	{ value: 'original', label: 'Original' },
] as const;
type Format = (typeof FORMATS)[number]['value'];

const BROWSER_MODE_LABELS: Record<string, string> = {
	headless: 'Headless',
	xvfb: 'Hidden window (Xvfb)',
	headed: 'Visible window',
};

function readStorage(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function writeStorage(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Keep the in-memory choice.
	}
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		...init,
		headers: init?.body
			? { 'Content-Type': 'application/json', ...init.headers }
			: init?.headers,
	});
	if (!response.ok) throw new Error(await responseError(response));
	return (await response.json()) as T;
}

function postJson<T>(path: string, body: unknown): Promise<T> {
	return api<T>(path, { method: 'POST', body: JSON.stringify(body) });
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : 'Unknown error';
}

function artworkSrc(url: string | null): string | null {
	return url ? `${API_BASE}/api/artwork?url=${encodeURIComponent(url)}` : null;
}

function Artwork({ url }: { url: string | null }) {
	const src = artworkSrc(url);
	const [failed, setFailed] = useState(false);
	return src && !failed ? (
		<img
			className="desk-art"
			src={src}
			alt=""
			loading="lazy"
			onError={() => setFailed(true)}
		/>
	) : (
		<span className="desk-art" aria-hidden="true" />
	);
}

async function revealInFolder(
	filename: string | null,
	libraryDir?: string | null,
) {
	try {
		await postJson('/api/open', filename ? { filename, libraryDir } : {});
	} catch (error) {
		toast.error('Could not open the folder', { description: errorText(error) });
	}
}

/** The desktop app: the Web UI plus queue, playlist, history and settings. */
export default function DesktopShell() {
	const [desktop, setDesktop] = useState<boolean | null>(null);
	const [browserModes, setBrowserModes] = useState<string[]>([]);

	useEffect(() => {
		api<{ desktop?: boolean; browserModes?: string[] }>('/api/capabilities')
			.then((capabilities) => {
				setDesktop(capabilities.desktop === true);
				setBrowserModes(capabilities.browserModes ?? []);
			})
			.catch(() => setDesktop(false));
	}, []);

	// Wait for the answer, so the desktop app never mounts the Web UI twice.
	if (desktop === null) return null;
	if (!desktop) return <App />;
	return <DesktopLayout browserModes={browserModes} />;
}

function DesktopLayout({ browserModes }: { browserModes: string[] }) {
	const [tab, setTab] = useState<Tab>('download');
	const [format, setFormat] = useState<Format>(() => {
		const stored = readStorage(QUEUE_FORMAT_KEY);
		return FORMATS.some((f) => f.value === stored)
			? (stored as Format)
			: 'mp3-320';
	});
	const [browserMode, setBrowserMode] = useState(
		() => readStorage(QUEUE_BROWSER_MODE_KEY) ?? 'headless',
	);
	const queue = useQueue();

	const settings = {
		format,
		setFormat: (value: Format) => {
			setFormat(value);
			writeStorage(QUEUE_FORMAT_KEY, value);
		},
		browserMode: browserModes.includes(browserMode)
			? browserMode
			: (browserModes[0] ?? 'headless'),
		setBrowserMode: (value: string) => {
			setBrowserMode(value);
			writeStorage(QUEUE_BROWSER_MODE_KEY, value);
		},
	};

	const enqueue = useCallback(
		async (links: string[]) => {
			let added = 0;
			const toastId = toast.loading(
				links.length === 1 ? 'Adding 1 track' : `Adding ${links.length} tracks`,
			);
			for (const [index, link] of links.entries()) {
				toast.loading(`Adding ${index + 1} of ${links.length}`, {
					id: toastId,
				});
				try {
					await postJson('/api/job', {
						soundcloudUrl: link,
						destination: 'library',
						outputFormat: format,
						browserMode: settings.browserMode,
						reviewTags: false,
					});
					added++;
				} catch {
					// A track that fails to load still shows up in the queue as failed.
				}
				void queue.refresh();
			}
			toast.success(
				added === links.length
					? `Added ${added} to the queue`
					: `Added ${added} of ${links.length} to the queue`,
				{ id: toastId },
			);
		},
		[format, settings.browserMode, queue.refresh],
	);

	const activeCount = queue.items.filter(
		(item) => !queue.hidden.has(item.id) && isQueueItemBusy(item.stage),
	).length;
	const needsYouCount = queue.items.filter(
		(item) =>
			!queue.hidden.has(item.id) && queueGroup(item.stage) === 'needs-you',
	).length;

	return (
		<div className="desk">
			<nav className="desk-nav" aria-label="Sections">
				<p className="desk-brand">sc-gate-dl</p>
				<ul className="desk-tabs">
					{TABS.map((item) => (
						<li key={item.id}>
							<button
								type="button"
								className="desk-tab"
								aria-current={tab === item.id ? 'page' : undefined}
								title={item.label}
								onClick={() => setTab(item.id)}
							>
								{item.icon}
								<span className="desk-tab-label">{item.label}</span>
								{item.id === 'queue' && activeCount + needsYouCount > 0 && (
									<span
										className="desk-tab-count"
										title={`${activeCount} working, ${needsYouCount} need you`}
									>
										{activeCount + needsYouCount}
									</span>
								)}
							</button>
						</li>
					))}
				</ul>
				<button
					type="button"
					className="desk-tab desk-folder"
					onClick={() => void revealInFolder(null)}
				>
					<FolderOpen />
					<span className="desk-tab-label">Library folder</span>
				</button>
			</nav>

			{/* The Web UI stays mounted, so a download keeps going on other tabs. */}
			<div className="desk-download" hidden={tab !== 'download'}>
				<App />
			</div>

			{tab !== 'download' && (
				<main className="desk-main">
					{tab === 'queue' && (
						<QueuePanel
							queue={queue}
							browserMode={settings.browserMode}
							onAdd={enqueue}
						/>
					)}
					{tab === 'playlist' && (
						<PlaylistPanel
							onAdd={async (links) => {
								setTab('queue');
								await enqueue(links);
							}}
						/>
					)}
					{tab === 'history' && (
						<HistoryPanel
							onDownloadAgain={async (link) => {
								setTab('queue');
								await enqueue([link]);
							}}
						/>
					)}
					{tab === 'settings' && (
						<SettingsPanel browserModes={browserModes} {...settings} />
					)}
				</main>
			)}
		</div>
	);
}

function useQueue() {
	const [items, setItems] = useState<QueueItem[]>([]);
	const [hidden, setHidden] = useState<Set<string>>(() => new Set());

	const refresh = useCallback(async () => {
		try {
			setItems((await api<{ jobs: QueueItem[] }>('/api/jobs')).jobs);
		} catch {
			// The server may be restarting; the next poll tries again.
		}
	}, []);

	const busy = items.some((item) => isQueueItemBusy(item.stage));
	useEffect(() => {
		void refresh();
		const timer = setInterval(() => void refresh(), busy ? 1000 : 4000);
		return () => clearInterval(timer);
	}, [refresh, busy]);

	const hide = (ids: string[]) =>
		setHidden((current) => new Set([...current, ...ids]));

	return { items, hidden, hide, refresh };
}

type Queue = ReturnType<typeof useQueue>;

function PanelHeader({
	title,
	children,
}: {
	title: string;
	children?: ReactNode;
}) {
	return (
		<header className="desk-header">
			<h1 className="desk-title">{title}</h1>
			{children && <div className="desk-header-actions">{children}</div>}
		</header>
	);
}

function QueuePanel({
	queue,
	browserMode,
	onAdd,
}: {
	queue: Queue;
	browserMode: string;
	onAdd: (links: string[]) => Promise<void>;
}) {
	const [text, setText] = useState('');
	const [adding, setAdding] = useState(false);
	const links = useMemo(() => parseLinks(text), [text]);
	const playlists = links.filter(isPlaylistLink);
	const visible = queue.items
		.filter((item) => !queue.hidden.has(item.id))
		.reverse();
	const finished = visible.filter((item) => {
		const group = queueGroup(item.stage);
		return group === 'done' || group === 'failed';
	});

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (!links.length) return;
		setAdding(true);
		try {
			const tracks: string[] = [];
			for (const link of links) {
				if (!isPlaylistLink(link)) {
					tracks.push(link);
					continue;
				}
				try {
					const playlist = await api<Playlist>(
						`/api/playlist?url=${encodeURIComponent(link)}`,
					);
					tracks.push(...playlist.tracks.map((track) => track.url));
				} catch (error) {
					toast.error('Could not load a playlist', {
						description: errorText(error),
					});
				}
			}
			if (tracks.length) {
				setText('');
				await onAdd(tracks);
			}
		} finally {
			setAdding(false);
		}
	};

	return (
		<section className="desk-panel" aria-labelledby="queue-title">
			<PanelHeader title="Queue">
				{finished.length > 0 && (
					<button
						type="button"
						className="btn-secondary btn-small"
						onClick={() => queue.hide(finished.map((item) => item.id))}
					>
						Clear finished
					</button>
				)}
			</PanelHeader>

			<form className="desk-add" onSubmit={submit}>
				<label className="desk-label" htmlFor="queue-links">
					SoundCloud links
				</label>
				<textarea
					id="queue-links"
					className="desk-textarea"
					rows={4}
					placeholder={
						'https://soundcloud.com/artist/track\nhttps://soundcloud.com/artist/sets/playlist'
					}
					value={text}
					onChange={(event) => setText(event.target.value)}
				/>
				<div className="desk-add-row">
					<p className="desk-hint">
						One link per line. Playlist links add every track. Files go to the
						library folder.
					</p>
					<button
						type="submit"
						className="btn-primary btn-small"
						disabled={!links.length || adding}
					>
						{links.length === 0
							? 'Add to queue'
							: playlists.length
								? `Add ${links.length - playlists.length} tracks and ${playlists.length} playlist${playlists.length === 1 ? '' : 's'}`
								: `Add ${links.length} track${links.length === 1 ? '' : 's'}`}
					</button>
				</div>
			</form>

			{visible.length === 0 ? (
				<p className="desk-empty">
					Nothing in the queue. Paste links above, or pick tracks in Playlist.
				</p>
			) : (
				<ol className="desk-list">
					{visible.map((item) => (
						<QueueRow
							key={item.id}
							item={item}
							browserMode={browserMode}
							onChange={queue.refresh}
							onHide={() => queue.hide([item.id])}
						/>
					))}
				</ol>
			)}
		</section>
	);
}

const GROUP_LABEL: Record<ReturnType<typeof queueGroup>, string> = {
	active: 'Working',
	'needs-you': 'Needs a gate link',
	done: 'Saved',
	failed: 'Failed',
};

function QueueRow({
	item,
	browserMode,
	onChange,
	onHide,
}: {
	item: QueueItem;
	browserMode: string;
	onChange: () => Promise<void>;
	onHide: () => void;
}) {
	const group = queueGroup(item.stage);
	const [gateUrl, setGateUrl] = useState('');
	const [pending, setPending] = useState(false);

	const act = async (task: () => Promise<unknown>, failure: string) => {
		setPending(true);
		try {
			await task();
		} catch (error) {
			toast.error(failure, { description: errorText(error) });
		} finally {
			setPending(false);
			await onChange();
		}
	};

	const start = () =>
		act(
			() => postJson(`/api/job/${item.id}/start`, { browserMode }),
			'Could not start the download',
		);

	const submitGate = (event: FormEvent) => {
		event.preventDefault();
		void act(async () => {
			await postJson(`/api/job/${item.id}/gate`, { gateUrl: gateUrl.trim() });
			await postJson(`/api/job/${item.id}/start`, { browserMode });
		}, 'Could not use that gate link');
	};

	const needsGate =
		item.stage === 'waiting_gate' || (group === 'failed' && !item.gateUrl);
	const detail =
		group === 'failed' ? (item.error ?? item.message) : item.message;

	return (
		<li className="desk-row" data-group={group}>
			<Artwork url={item.artworkUrl} />
			<div className="desk-row-main">
				<p className="desk-row-title">
					<a href={item.soundcloudUrl} target="_blank" rel="noreferrer">
						{item.title ?? item.soundcloudUrl}
					</a>
				</p>
				<p className="desk-row-sub">
					{item.artist && <span>{item.artist}</span>}
					<span className="desk-status" data-group={group}>
						{GROUP_LABEL[group]}
					</span>
					{detail && group !== 'done' && (
						<span className="desk-row-detail">{detail}</span>
					)}
					{group === 'done' && item.filename && (
						<span className="desk-row-detail">{item.filename}</span>
					)}
				</p>
				{group === 'active' && (
					<div
						className="desk-meter"
						role="progressbar"
						aria-label="Progress"
						aria-valuenow={Math.round(item.percent)}
						aria-valuemin={0}
						aria-valuemax={100}
					>
						<div
							className="desk-meter-fill"
							style={{ transform: `scaleX(${item.percent / 100})` }}
						/>
					</div>
				)}
				{needsGate && (
					<form className="desk-gate" onSubmit={submitGate}>
						<label className="visually-hidden" htmlFor={`gate-${item.id}`}>
							Gate link for {item.title ?? 'this track'}
						</label>
						<input
							id={`gate-${item.id}`}
							type="url"
							className="desk-input"
							placeholder="Gate link (hypeddit, toneden, …)"
							value={gateUrl}
							onChange={(event) => setGateUrl(event.target.value)}
						/>
						<button
							type="submit"
							className="btn-secondary btn-small"
							disabled={!gateUrl.trim() || pending}
						>
							Start
						</button>
					</form>
				)}
			</div>
			<div className="desk-row-actions">
				{group === 'active' && (
					<button
						type="button"
						className="btn-text"
						disabled={pending}
						onClick={() =>
							void act(
								() => postJson(`/api/job/${item.id}/cancel`, {}),
								'Could not cancel',
							)
						}
					>
						Cancel
					</button>
				)}
				{group === 'failed' && item.gateUrl && (
					<button
						type="button"
						className="btn-text"
						disabled={pending}
						onClick={() => void start()}
					>
						<RotateCcw />
						Retry
					</button>
				)}
				{group === 'done' && item.filename && (
					<button
						type="button"
						className="btn-text"
						onClick={() => void revealInFolder(item.filename)}
					>
						Show in folder
					</button>
				)}
				{group !== 'active' && (
					<button
						type="button"
						className="btn-icon"
						aria-label="Remove from the list"
						title="Remove from the list"
						onClick={onHide}
					>
						<X />
					</button>
				)}
			</div>
		</li>
	);
}

function PlaylistPanel({
	onAdd,
}: {
	onAdd: (links: string[]) => Promise<void>;
}) {
	const [url, setUrl] = useState('');
	const [loading, setLoading] = useState(false);
	const [playlist, setPlaylist] = useState<Playlist | null>(null);
	const [selected, setSelected] = useState<Set<number>>(() => new Set());
	const [error, setError] = useState<string | null>(null);

	const load = async (event: FormEvent) => {
		event.preventDefault();
		setLoading(true);
		setError(null);
		try {
			const result = await api<Playlist>(
				`/api/playlist?url=${encodeURIComponent(url.trim())}`,
			);
			setPlaylist(result);
			setSelected(new Set(result.tracks.map((track) => track.id)));
		} catch (loadError) {
			setPlaylist(null);
			setError(errorText(loadError));
		} finally {
			setLoading(false);
		}
	};

	const toggle = (id: number) =>
		setSelected((current) => {
			const next = new Set(current);
			if (!next.delete(id)) next.add(id);
			return next;
		});

	const allSelected =
		playlist !== null && selected.size === playlist.tracks.length;

	return (
		<section className="desk-panel">
			<PanelHeader title="Playlist" />
			<form className="desk-inline-form" onSubmit={load}>
				<label className="visually-hidden" htmlFor="playlist-url">
					Playlist or album link
				</label>
				<input
					id="playlist-url"
					type="url"
					className="desk-input"
					placeholder="https://soundcloud.com/artist/sets/name"
					value={url}
					onChange={(event) => setUrl(event.target.value)}
					required
				/>
				<button
					type="submit"
					className="btn-secondary btn-small"
					disabled={loading || !url.trim()}
				>
					{loading ? 'Loading' : 'Load tracks'}
				</button>
			</form>
			{error && (
				<p className="desk-error" role="alert">
					{error}
				</p>
			)}

			{playlist && (
				<>
					<div className="desk-playlist-head">
						<Artwork url={playlist.artworkUrl} />
						<div>
							<h2 className="desk-subtitle">{playlist.title}</h2>
							<p className="desk-hint">
								{playlist.uploader} · {playlist.tracks.length} tracks
							</p>
						</div>
						<div className="desk-header-actions">
							<button
								type="button"
								className="btn-text"
								onClick={() =>
									setSelected(
										allSelected
											? new Set()
											: new Set(playlist.tracks.map((track) => track.id)),
									)
								}
							>
								{allSelected ? 'Select none' : 'Select all'}
							</button>
							<button
								type="button"
								className="btn-primary btn-small"
								disabled={selected.size === 0}
								onClick={() =>
									void onAdd(
										playlist.tracks
											.filter((track) => selected.has(track.id))
											.map((track) => track.url),
									)
								}
							>
								Add {selected.size} to queue
							</button>
						</div>
					</div>
					<ol className="desk-list">
						{playlist.tracks.map((track, index) => (
							<li key={track.id} className="desk-row desk-row-check">
								<input
									type="checkbox"
									id={`track-${track.id}`}
									checked={selected.has(track.id)}
									onChange={() => toggle(track.id)}
								/>
								<span className="desk-index">{index + 1}</span>
								<Artwork url={track.artworkUrl} />
								<label className="desk-row-main" htmlFor={`track-${track.id}`}>
									<span className="desk-row-title">{track.title}</span>
									<span className="desk-row-sub">
										<span>{track.artist}</span>
										{track.source === 'download' && (
											<span className="desk-status" data-group="done">
												Free download
											</span>
										)}
										{track.source === 'none' && (
											<span className="desk-status" data-group="needs-you">
												No gate found
											</span>
										)}
									</span>
								</label>
								<span className="desk-duration">
									{formatTrackDuration(track.durationMs)}
								</span>
							</li>
						))}
					</ol>
				</>
			)}
		</section>
	);
}

function HistoryPanel({
	onDownloadAgain,
}: {
	onDownloadAgain: (link: string) => Promise<void>;
}) {
	const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
	const [query, setQuery] = useState('');
	const [status, setStatus] = useState<'all' | HistoryEntry['status']>('all');
	const clearDialogRef = useRef<HTMLDialogElement>(null);

	const load = useCallback(async () => {
		try {
			setEntries(
				(await api<{ entries: HistoryEntry[] }>('/api/history')).entries,
			);
		} catch (error) {
			setEntries([]);
			toast.error('Could not load the history', {
				description: errorText(error),
			});
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	const remove = async (id?: string) => {
		try {
			await api(`/api/history${id ? `?id=${encodeURIComponent(id)}` : ''}`, {
				method: 'DELETE',
			});
		} catch (error) {
			toast.error('Could not update the history', {
				description: errorText(error),
			});
		}
		await load();
	};

	const shown = filterHistory(entries ?? [], query, status);

	return (
		<section className="desk-panel">
			<ConfirmDialog
				ref={clearDialogRef}
				title="Clear the history?"
				confirmLabel="Clear history"
				onConfirm={() => void remove()}
			>
				<p>This forgets every entry. Files in the library folder stay.</p>
			</ConfirmDialog>
			<PanelHeader title="History">
				{entries && entries.length > 0 && (
					<button
						type="button"
						className="btn-secondary btn-small"
						onClick={() => clearDialogRef.current?.showModal()}
					>
						Clear history
					</button>
				)}
			</PanelHeader>

			<div className="desk-filters">
				<label className="visually-hidden" htmlFor="history-search">
					Search history
				</label>
				<input
					id="history-search"
					type="search"
					className="desk-input"
					placeholder="Search title, artist or link"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
				/>
				<fieldset className="desk-segments">
					<legend className="visually-hidden">Status</legend>
					{(
						[
							['all', 'All'],
							['ready', 'Saved'],
							['error', 'Failed'],
							['cancelled', 'Cancelled'],
						] as const
					).map(([value, label]) => (
						<label key={value} className="desk-segment">
							<input
								type="radio"
								name="history-status"
								value={value}
								checked={status === value}
								onChange={() => setStatus(value)}
							/>
							{label}
						</label>
					))}
				</fieldset>
			</div>

			{entries === null ? (
				<p className="desk-empty">Loading</p>
			) : shown.length === 0 ? (
				<p className="desk-empty">
					{entries.length === 0
						? 'Finished downloads show up here.'
						: 'No entries match.'}
				</p>
			) : (
				<ol className="desk-list">
					{shown.map((entry) => {
						const group =
							entry.status === 'ready' ? 'done' : ('failed' as const);
						return (
							<li key={entry.id} className="desk-row" data-group={group}>
								<Artwork url={entry.artworkUrl} />
								<div className="desk-row-main">
									<p className="desk-row-title">
										<a
											href={entry.soundcloudUrl}
											target="_blank"
											rel="noreferrer"
										>
											{entry.title ?? entry.soundcloudUrl}
										</a>
									</p>
									<p className="desk-row-sub">
										{entry.artist && <span>{entry.artist}</span>}
										<span className="desk-status" data-group={group}>
											{entry.status === 'ready'
												? 'Saved'
												: entry.status === 'error'
													? 'Failed'
													: 'Cancelled'}
										</span>
										<span className="desk-row-detail">
											{entry.status === 'error' ? entry.error : entry.filename}
										</span>
									</p>
								</div>
								<span className="desk-duration">
									{formatFinishedAt(entry.finishedAt)}
								</span>
								<div className="desk-row-actions">
									{entry.status === 'ready' && entry.filename ? (
										<button
											type="button"
											className="btn-text"
											onClick={() =>
												void revealInFolder(entry.filename, entry.libraryDir)
											}
										>
											Show in folder
										</button>
									) : (
										<button
											type="button"
											className="btn-text"
											onClick={() => void onDownloadAgain(entry.soundcloudUrl)}
										>
											Try again
										</button>
									)}
									<button
										type="button"
										className="btn-icon"
										aria-label="Remove from history"
										title="Remove from history"
										onClick={() => void remove(entry.id)}
									>
										<X />
									</button>
								</div>
							</li>
						);
					})}
				</ol>
			)}
		</section>
	);
}

function SettingsPanel({
	browserModes,
	format,
	setFormat,
	browserMode,
	setBrowserMode,
}: {
	browserModes: string[];
	format: Format;
	setFormat: (value: Format) => void;
	browserMode: string;
	setBrowserMode: (value: string) => void;
}) {
	const [libraryDir, setLibraryDir] = useState('');
	const [savedDir, setSavedDir] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		api<{ libraryDir: string | null }>('/api/settings')
			.then((settings) => {
				setSavedDir(settings.libraryDir);
				setLibraryDir(settings.libraryDir ?? '');
			})
			.catch((error) =>
				toast.error('Could not load settings', {
					description: errorText(error),
				}),
			);
	}, []);

	const save = async (event: FormEvent) => {
		event.preventDefault();
		setSaving(true);
		try {
			const result = await api<{ libraryDir: string }>('/api/settings', {
				method: 'PUT',
				body: JSON.stringify({ libraryDir }),
			});
			setSavedDir(result.libraryDir);
			setLibraryDir(result.libraryDir);
			toast.success('Library folder saved');
		} catch (error) {
			toast.error('Could not save the folder', {
				description: errorText(error),
			});
		} finally {
			setSaving(false);
		}
	};

	return (
		<section className="desk-panel desk-settings">
			<PanelHeader title="Settings" />

			<form className="desk-setting" onSubmit={save}>
				<h2 className="desk-subtitle">Library folder</h2>
				<p className="desk-hint">
					Queue and playlist downloads are saved here. Saved in .env, so the CLI
					uses it too.
				</p>
				<div className="desk-inline-form">
					<label className="visually-hidden" htmlFor="library-dir">
						Library folder
					</label>
					<input
						id="library-dir"
						type="text"
						className="desk-input"
						spellCheck={false}
						value={libraryDir}
						onChange={(event) => setLibraryDir(event.target.value)}
					/>
					<button
						type="submit"
						className="btn-primary btn-small"
						disabled={saving || !libraryDir.trim() || libraryDir === savedDir}
					>
						Save
					</button>
					<button
						type="button"
						className="btn-secondary btn-small"
						onClick={() => void revealInFolder(null)}
					>
						Open
					</button>
				</div>
			</form>

			<fieldset className="desk-setting">
				<legend className="desk-subtitle">Queue format</legend>
				<p className="desk-hint">
					For queue and playlist downloads. The Download tab keeps its own
					choice.
				</p>
				<div className="desk-segments">
					{FORMATS.map((option) => (
						<label key={option.value} className="desk-segment">
							<input
								type="radio"
								name="queue-format"
								value={option.value}
								checked={format === option.value}
								onChange={() => setFormat(option.value)}
							/>
							{option.label}
						</label>
					))}
				</div>
			</fieldset>

			{browserModes.length > 1 && (
				<fieldset className="desk-setting">
					<legend className="desk-subtitle">Queue browser</legend>
					<p className="desk-hint">
						A visible window lets you watch a gate and step in when it needs
						you.
					</p>
					<div className="desk-segments">
						{browserModes.map((mode) => (
							<label key={mode} className="desk-segment">
								<input
									type="radio"
									name="queue-browser"
									value={mode}
									checked={browserMode === mode}
									onChange={() => setBrowserMode(mode)}
								/>
								{BROWSER_MODE_LABELS[mode] ?? mode}
							</label>
						))}
					</div>
				</fieldset>
			)}

			<section className="desk-setting">
				<h2 className="desk-subtitle">Accounts</h2>
				<p className="desk-hint">
					Sign-in and account cleanup are in the Download tab's menu (the button
					next to the name).
				</p>
			</section>
		</section>
	);
}
