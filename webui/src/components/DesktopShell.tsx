import {
	Download,
	FolderOpen,
	History,
	Layers,
	LayoutList,
	ListMusic,
	ListOrdered,
	ListPlus,
	RotateCcw,
	Settings,
	Trash2,
	X,
} from 'lucide-react';
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from 'react';
import { toast } from 'sonner';
import App, { EXTERNAL_SEARCH_EVENT } from './App';
import { resolveApiBase } from './apiBase';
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
import { CommandButton } from './motion/CommandButton';
import { CopyButton } from './motion/CopyButton';
import { GooMenu } from './motion/GooMenu';
import { JellySlider } from './motion/JellySlider';
import { RubberDock } from './motion/RubberDock';
import { SidebarNav } from './motion/SidebarNav';
import { SpringyInput } from './motion/SpringyInput';
import { SubmitButton } from './motion/SubmitButton';
import { SwipeDeck } from './motion/SwipeDeck';
import { WeightWave } from './motion/WeightWave';
import './DesktopShell.css';
import { HoldButton } from './motion/HoldButton';
import { Odometer } from './motion/Odometer';
import { SegmentedControl } from './motion/SegmentedControl';
import { SpringCheckbox } from './motion/SpringCheckbox';
import { TabPill } from './motion/TabPill';
import { ToggleSwitch } from './motion/ToggleSwitch';
import './motion/motion.css';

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
const NAV_COLLAPSED_KEY = 'sc-gate-dl-nav-collapsed';
const QUEUE_BROWSER_MODE_KEY = 'sc-gate-dl-queue-browser-mode';

const FORMATS = [
	{ value: 'mp3-320', label: 'MP3' },
	{ value: 'm4a-aac', label: 'M4A' },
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

function isWebLink(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === 'https:' || url.protocol === 'http:';
	} catch {
		return false;
	}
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
	const [collapsed, setCollapsed] = useState(() => {
		const stored = readStorage(NAV_COLLAPSED_KEY);
		return stored === null ? window.innerWidth < 880 : stored === 'true';
	});

	const focusSoon = (selector: string) =>
		setTimeout(
			() => document.querySelector<HTMLElement>(selector)?.focus(),
			60,
		);
	const gooActions = [
		{
			label: 'Add links',
			icon: <ListPlus />,
			toast: 'Paste links',
			run: () => {
				setTab('queue');
				focusSoon('#queue-links');
			},
		},
		{
			label: 'Load a playlist',
			icon: <ListMusic />,
			toast: 'Paste a playlist',
			run: () => {
				setTab('playlist');
				focusSoon('.desk-panel .sin-input');
			},
		},
		{
			label: 'History',
			icon: <History />,
			toast: 'History',
			run: () => setTab('history'),
		},
		{
			label: 'Library folder',
			icon: <FolderOpen />,
			toast: 'Folder opened',
			run: () => void revealInFolder(null),
		},
	];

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
			<SidebarNav
				items={TABS.map((item) => ({
					...item,
					badge:
						item.id === 'queue' && activeCount + needsYouCount > 0 ? (
							<span
								className="nav-count"
								title={`${activeCount} working, ${needsYouCount} need you`}
							>
								<Odometer value={activeCount + needsYouCount} />
							</span>
						) : undefined,
				}))}
				current={tab}
				onPick={setTab}
				collapsed={collapsed}
				onToggle={() => {
					writeStorage(NAV_COLLAPSED_KEY, collapsed ? 'false' : 'true');
					setCollapsed(!collapsed);
				}}
				brand={<WeightWave text="sc-gate-dl" />}
				top={
					<CommandButton
						label="Search"
						placeholder="Search SoundCloud or paste a link"
						compact={collapsed}
						onSearch={(query) => {
							setTab('download');
							// The Download view is mounted; let it render visible first.
							requestAnimationFrame(() =>
								window.dispatchEvent(
									new CustomEvent(EXTERNAL_SEARCH_EVENT, { detail: query }),
								),
							);
						}}
					/>
				}
				footer={
					<button
						type="button"
						className="nav-it"
						title={collapsed ? 'Library folder' : undefined}
						onClick={() => void revealInFolder(null)}
					>
						<FolderOpen />
						<span className="nav-lb">Library folder</span>
					</button>
				}
			/>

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
			{tab !== 'download' && <GooMenu actions={gooActions} />}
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

	const addLinks = async () => {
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
			if (!tracks.length) throw new Error('Nothing to add');
			setText('');
			await onAdd(tracks);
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

			<form className="desk-add" onSubmit={(event) => event.preventDefault()}>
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
					<SubmitButton
						doneLabel="Added"
						disabled={!links.length || adding}
						onRun={addLinks}
					>
						{links.length === 0
							? 'Add to queue'
							: playlists.length
								? `Add ${links.length - playlists.length} tracks and ${playlists.length} playlist${playlists.length === 1 ? '' : 's'}`
								: `Add ${links.length} track${links.length === 1 ? '' : 's'}`}
					</SubmitButton>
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

	const submitGate = async (gateUrl: string) => {
		try {
			await postJson(`/api/job/${item.id}/gate`, { gateUrl });
			await postJson(`/api/job/${item.id}/start`, { browserMode });
		} finally {
			await onChange();
		}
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
					<div className="desk-gate">
						<SpringyInput
							size="sm"
							label="Gate link"
							submitLabel={`Start ${item.title ?? 'this track'} with this gate link`}
							busyText="Starting"
							validate={(value) =>
								isWebLink(value)
									? null
									: 'Paste the whole link, starting with https://'
							}
							onSubmit={submitGate}
						/>
					</div>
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
	const [playlist, setPlaylist] = useState<Playlist | null>(null);
	const [selected, setSelected] = useState<Set<number>>(() => new Set());
	const [view, setView] = useState<'list' | 'cards'>('list');

	const load = async (url: string) => {
		const result = await api<Playlist>(
			`/api/playlist?url=${encodeURIComponent(url)}`,
		);
		setPlaylist(result);
		setSelected(
			new Set(view === 'cards' ? [] : result.tracks.map((track) => track.id)),
		);
	};

	const pickView = (next: 'list' | 'cards') => {
		setView(next);
		// Cards start from nothing picked: each right swipe adds one.
		if (playlist) {
			setSelected(
				new Set(next === 'cards' ? [] : playlist.tracks.map((t) => t.id)),
			);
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
			<SpringyInput
				label="Playlist or album link"
				submitLabel="Load tracks"
				busyText="Loading tracks"
				validate={(value) => {
					const [link] = parseLinks(value);
					return link && isPlaylistLink(link)
						? null
						: 'Use a playlist or album link: soundcloud.com/artist/sets/name';
				}}
				onSubmit={(value) => load(parseLinks(value)[0] ?? value)}
			/>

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
							<TabPill
								label="View"
								value={view}
								onChange={pickView}
								options={[
									{
										value: 'list',
										label: 'List',
										icon: <LayoutList aria-hidden="true" />,
									},
									{
										value: 'cards',
										label: 'Cards',
										icon: <Layers aria-hidden="true" />,
									},
								]}
							/>
							{view === 'list' && (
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
							)}
							<button
								type="button"
								className="btn-primary btn-small"
								disabled={selected.size === 0}
								aria-label={`Add ${selected.size} to queue`}
								onClick={() =>
									void onAdd(
										playlist.tracks
											.filter((track) => selected.has(track.id))
											.map((track) => track.url),
									)
								}
							>
								Add <Odometer value={selected.size} /> to queue
							</button>
						</div>
					</div>
					{view === 'cards' ? (
						<SwipeDeck
							key={playlist.url}
							keepLabel="Add"
							skipLabel="Skip"
							cards={playlist.tracks.map((track) => ({
								id: String(track.id),
								title: track.title,
								subtitle: track.artist,
								meta: formatTrackDuration(track.durationMs),
								tags:
									track.source === 'download'
										? ['Free download']
										: track.source === 'none'
											? ['No gate found']
											: ['Gate'],
								imageUrl: artworkSrc(track.artworkUrl),
							}))}
							onDecide={(card, keep) =>
								setSelected((current) => {
									const next = new Set(current);
									if (keep) next.add(Number(card.id));
									else next.delete(Number(card.id));
									return next;
								})
							}
						/>
					) : (
						<ol className="desk-list">
							{playlist.tracks.map((track, index) => (
								<li key={track.id} className="desk-row desk-row-check">
									<SpringCheckbox
										id={`track-${track.id}`}
										checked={selected.has(track.id)}
										onChange={() => toggle(track.id)}
									/>
									<span className="desk-index">{index + 1}</span>
									<Artwork url={track.artworkUrl} />
									<label
										className="desk-row-main"
										htmlFor={`track-${track.id}`}
									>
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
					)}
				</>
			)}
		</section>
	);
}

const HISTORY_STATUSES: {
	value: 'all' | HistoryEntry['status'];
	label: string;
}[] = [
	{ value: 'all', label: 'All' },
	{ value: 'ready', label: 'Saved' },
	{ value: 'error', label: 'Failed' },
	{ value: 'cancelled', label: 'Cancelled' },
];

function HistoryPanel({
	onDownloadAgain,
}: {
	onDownloadAgain: (link: string) => Promise<void>;
}) {
	const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
	const [query, setQuery] = useState('');
	const [status, setStatus] = useState<'all' | HistoryEntry['status']>('all');
	const [cleared, setCleared] = useState(false);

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
			<PanelHeader title="History">
				{((entries && entries.length > 0) || cleared) && (
					<HoldButton
						icon={<Trash2 className="hold-ic" aria-hidden="true" />}
						doneLabel="History cleared"
						onConfirm={() => {
							setCleared(true);
							window.setTimeout(() => setCleared(false), 1800);
							void remove();
						}}
					>
						Hold to clear
					</HoldButton>
				)}
			</PanelHeader>
			<p className="visually-hidden">
				Clearing forgets every entry. Files in the library folder stay.
			</p>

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
				<SegmentedControl
					label="Status"
					value={status}
					onChange={setStatus}
					options={HISTORY_STATUSES}
					caption={(value) => {
						const n = filterHistory(entries ?? [], query, value).length;
						const noun =
							value === 'all'
								? n === 1
									? 'download'
									: 'downloads'
								: (
										HISTORY_STATUSES.find((o) => o.value === value)?.label ?? ''
									).toLowerCase();
						return (
							<>
								<b>{n}</b> {noun}
							</>
						);
					}}
				/>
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
									<CopyButton
										text={entry.soundcloudUrl}
										label="Copy link"
										copiedLabel="Copied"
										ariaLabel={`Copy the SoundCloud link of ${entry.title ?? 'this track'}`}
									/>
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
	const [bitrate, setBitrate] = useState<number | null>(null);
	const [keepHistory, setKeepHistory] = useState<boolean | null>(null);
	const hiddenMode = browserModes.includes('headless')
		? 'headless'
		: (browserModes.find((mode) => mode !== 'headed') ?? 'headless');
	const showSwitch =
		browserModes.includes('headed') &&
		browserModes.some((mode) => mode !== 'headed');

	useEffect(() => {
		api<{ libraryDir: string | null; bitrate: number; keepHistory: boolean }>(
			'/api/settings',
		)
			.then((settings) => {
				setKeepHistory(settings.keepHistory);
				setSavedDir(settings.libraryDir);
				setLibraryDir(settings.libraryDir ?? '');
				setBitrate(settings.bitrate);
			})
			.catch((error) =>
				toast.error('Could not load settings', {
					description: errorText(error),
				}),
			);
	}, []);

	const save = async () => {
		try {
			const result = await api<{ libraryDir: string }>('/api/settings', {
				method: 'PUT',
				body: JSON.stringify({ libraryDir }),
			});
			setSavedDir(result.libraryDir);
			setLibraryDir(result.libraryDir);
		} catch (error) {
			toast.error('Could not save the folder', {
				description: errorText(error),
			});
			throw error;
		}
	};

	const saveKeepHistory = async (on: boolean) => {
		setKeepHistory(on);
		try {
			await api('/api/settings', {
				method: 'PUT',
				body: JSON.stringify({ keepHistory: on }),
			});
		} catch (error) {
			setKeepHistory(!on);
			toast.error('Could not save the history setting', {
				description: errorText(error),
			});
		}
	};

	const saveBitrate = async (kbps: number) => {
		const before = bitrate;
		setBitrate(kbps);
		try {
			await api('/api/settings', {
				method: 'PUT',
				body: JSON.stringify({ bitrate: kbps }),
			});
		} catch (error) {
			setBitrate(before);
			toast.error('Could not save the bitrate', {
				description: errorText(error),
			});
		}
	};

	return (
		<section className="desk-panel desk-settings">
			<PanelHeader title="Settings" />

			<form
				className="desk-setting"
				onSubmit={(event) => event.preventDefault()}
			>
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
					<SubmitButton
						doneLabel="Saved"
						disabled={!libraryDir.trim() || libraryDir === savedDir}
						onRun={save}
					>
						Save
					</SubmitButton>
					<button
						type="button"
						className="btn-secondary btn-small"
						onClick={() => void revealInFolder(null)}
					>
						Open
					</button>
				</div>
			</form>

			<section className="desk-setting">
				<h2 className="desk-subtitle" id="queue-format-title">
					Queue format
				</h2>
				<p className="desk-hint">
					For queue and playlist downloads. The Download tab keeps its own
					choice. Drag the pill or use the arrow keys.
				</p>
				<RubberDock
					label="Queue format"
					options={FORMATS.map((f) => ({ value: f.value, label: f.label }))}
					value={format}
					onChange={setFormat}
					itemWidth={92}
				/>
			</section>

			<section className="desk-setting">
				<h2 className="desk-subtitle">MP3 and AAC bitrate</h2>
				<p className="desk-hint">
					For lossless sources converted to MP3 or M4A. Lossy sources keep their
					own bitrate, up to this one. Saved in .env as SC_GATE_DL_BITRATE.
				</p>
				{bitrate !== null && (
					<JellySlider
						label="MP3 and AAC bitrate"
						value={bitrate}
						min={64}
						max={320}
						step={32}
						majors={[64, 128, 192, 256, 320]}
						onChange={(kbps) => void saveBitrate(kbps)}
					/>
				)}
			</section>

			{showSwitch ? (
				<section className="desk-setting desk-switch-row">
					<div className="desk-switch-text">
						<label className="desk-subtitle" htmlFor="show-browser">
							Show the browser window
						</label>
						<p className="desk-hint">
							Watch a gate unlock and step in when it needs you. Off runs the
							queue in the background.
						</p>
					</div>
					<ToggleSwitch
						id="show-browser"
						checked={browserMode === 'headed'}
						onChange={(on) => setBrowserMode(on ? 'headed' : hiddenMode)}
					/>
				</section>
			) : (
				browserModes.length > 1 && (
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
				)
			)}

			{keepHistory !== null && (
				<section className="desk-setting desk-switch-row">
					<div className="desk-switch-text">
						<label className="desk-subtitle" htmlFor="keep-history">
							Keep download history
						</label>
						<p className="desk-hint">
							Lists every finished download in the History tab. Off stops adding
							new ones and keeps what is there.
						</p>
					</div>
					<ToggleSwitch
						id="keep-history"
						checked={keepHistory}
						onChange={(on) => void saveKeepHistory(on)}
					/>
				</section>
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
