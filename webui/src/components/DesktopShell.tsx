import {
	ArrowLeft,
	Download,
	FolderOpen,
	History,
	Layers,
	LayoutList,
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

/** Search is the Web UI: reached from the sidebar's search, not a tab. */
type View = 'downloads' | 'search' | 'history' | 'settings';

const TABS: { id: View; label: string; icon: ReactNode }[] = [
	{ id: 'downloads', label: 'Downloads', icon: <Download /> },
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
	const [view, setView] = useState<View>('downloads');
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
					// A track that fails to load still shows up in the list as failed.
				}
				void queue.refresh();
			}
			toast.success(
				added === links.length
					? `Added ${added} to downloads`
					: `Added ${added} of ${links.length} to downloads`,
				{ id: toastId },
			);
		},
		[format, settings.browserMode, queue.refresh],
	);

	const visible = queue.items.filter((item) => !queue.hidden.has(item.id));
	const activeCount = visible.filter((item) =>
		isQueueItemBusy(item.stage),
	).length;
	const needsYouCount = visible.filter(
		(item) => queueGroup(item.stage) === 'needs-you',
	).length;

	return (
		<div className="desk">
			<SidebarNav
				items={TABS.map((item) => ({
					...item,
					badge:
						item.id === 'downloads' && activeCount + needsYouCount > 0 ? (
							<span
								className="nav-count"
								title={`${activeCount} running, ${needsYouCount} need you`}
							>
								<Odometer value={activeCount + needsYouCount} />
							</span>
						) : undefined,
				}))}
				current={view}
				onPick={setView}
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
							setView('search');
							// The search view is mounted; let it render visible first.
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

			{/* The Web UI stays mounted, so a download keeps going on other views. */}
			<div className="desk-search" hidden={view !== 'search'}>
				<div className="desk-back">
					<button
						type="button"
						className="btn-text"
						onClick={() => setView('downloads')}
					>
						<ArrowLeft />
						Downloads
					</button>
				</div>
				<App />
			</div>

			{view !== 'search' && (
				<main className="desk-main">
					{view === 'downloads' && (
						<DownloadsPanel
							queue={queue}
							browserMode={settings.browserMode}
							onAdd={enqueue}
						/>
					)}
					{view === 'history' && (
						<HistoryPanel
							onDownloadAgain={async (link) => {
								setView('downloads');
								await enqueue([link]);
							}}
						/>
					)}
					{view === 'settings' && (
						<SettingsPanel
							browserModes={browserModes}
							onOpenSearch={() => setView('search')}
							{...settings}
						/>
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
	id,
	children,
}: {
	title: string;
	id?: string;
	children?: ReactNode;
}) {
	return (
		<header className="desk-header">
			<h1 className="desk-title" id={id}>
				{title}
			</h1>
			{children && <div className="desk-header-actions">{children}</div>}
		</header>
	);
}

function DownloadsPanel({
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
	const [playlist, setPlaylist] = useState<Playlist | null>(null);
	const links = useMemo(() => parseLinks(text), [text]);
	const playlists = links.filter(isPlaylistLink);
	// One playlist on its own opens the track picker instead of adding all.
	const picksTracks = links.length === 1 && playlists.length === 1;
	const visible = queue.items
		.filter((item) => !queue.hidden.has(item.id))
		.reverse();
	const needsYou = visible.filter((item) => {
		const group = queueGroup(item.stage);
		return group === 'needs-you' || group === 'failed';
	});
	const running = visible.filter((item) => isQueueItemBusy(item.stage));
	const done = visible.filter((item) => queueGroup(item.stage) === 'done');
	const finished = visible.filter((item) => {
		const group = queueGroup(item.stage);
		return group === 'done' || group === 'failed';
	});

	const loadPlaylist = (link: string) =>
		api<Playlist>(`/api/playlist?url=${encodeURIComponent(link)}`);

	const addLinks = async () => {
		if (!links.length) return;
		setAdding(true);
		try {
			if (picksTracks && playlists[0]) {
				try {
					setPlaylist(await loadPlaylist(playlists[0]));
					setText('');
				} catch (error) {
					toast.error('Could not load the playlist', {
						description: errorText(error),
					});
					throw error;
				}
				return;
			}
			const tracks: string[] = [];
			for (const link of links) {
				if (!isPlaylistLink(link)) {
					tracks.push(link);
					continue;
				}
				try {
					tracks.push(...(await loadPlaylist(link)).tracks.map((t) => t.url));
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

	const rows = (items: QueueItem[]) => (
		<ol className="desk-list">
			{items.map((item) => (
				<QueueRow
					key={item.id}
					item={item}
					browserMode={browserMode}
					onChange={queue.refresh}
					onHide={() => queue.hide([item.id])}
				/>
			))}
		</ol>
	);

	return (
		<section className="desk-panel" aria-labelledby="downloads-title">
			<PanelHeader title="Downloads" id="downloads-title">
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

			<form
				className="desk-card desk-add"
				onSubmit={(event) => event.preventDefault()}
			>
				<label className="visually-hidden" htmlFor="queue-links">
					SoundCloud links
				</label>
				<textarea
					id="queue-links"
					className="desk-textarea"
					rows={2}
					placeholder="Paste SoundCloud track or playlist links, one per line"
					value={text}
					onChange={(event) => setText(event.target.value)}
				/>
				<div className="desk-add-row">
					<p className="desk-hint">
						A playlist link on its own lets you pick its tracks. Files go to the
						library folder.
					</p>
					<SubmitButton
						doneLabel={picksTracks ? 'Loaded' : 'Added'}
						disabled={!links.length || adding}
						onRun={addLinks}
					>
						{links.length === 0
							? 'Add'
							: picksTracks
								? 'Pick tracks'
								: playlists.length
									? `Add ${links.length - playlists.length} tracks and ${playlists.length} playlist${playlists.length === 1 ? '' : 's'}`
									: `Add ${links.length} track${links.length === 1 ? '' : 's'}`}
					</SubmitButton>
				</div>
			</form>

			{playlist && (
				<PlaylistPicker
					key={playlist.url}
					playlist={playlist}
					onClose={() => setPlaylist(null)}
					onAdd={async (tracks) => {
						setPlaylist(null);
						await onAdd(tracks);
					}}
				/>
			)}

			{visible.length > 0 && (
				<p className="desk-summary">
					{needsYou.length > 0 && (
						<span className="desk-summary-attn">
							{needsYou.length} need{needsYou.length === 1 ? 's' : ''} you
						</span>
					)}
					<span>{running.length} running</span>
					<span>{done.length} done</span>
				</p>
			)}

			{visible.length === 0 && !playlist ? (
				<p className="desk-card desk-empty">
					Nothing here yet. Paste a track or playlist link above, or search
					SoundCloud from the sidebar.
				</p>
			) : (
				<>
					{needsYou.length > 0 && (
						<section
							className="desk-card desk-group"
							data-group="needs-you"
							aria-labelledby="group-needs"
						>
							<h2 className="desk-group-title" id="group-needs">
								Needs you
							</h2>
							{rows(needsYou)}
						</section>
					)}
					{running.length > 0 && (
						<section
							className="desk-card desk-group"
							aria-labelledby="group-running"
						>
							<h2 className="desk-group-title" id="group-running">
								Running
							</h2>
							{rows(running)}
						</section>
					)}
					{done.length > 0 && (
						<section
							className="desk-card desk-group"
							aria-labelledby="group-done"
						>
							<h2 className="desk-group-title" id="group-done">
								Done
							</h2>
							{rows(done)}
						</section>
					)}
				</>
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

/** A loaded playlist: pick its tracks as a list, or one card at a time. */
function PlaylistPicker({
	playlist,
	onAdd,
	onClose,
}: {
	playlist: Playlist;
	onAdd: (links: string[]) => Promise<void>;
	onClose: () => void;
}) {
	const [selected, setSelected] = useState<Set<number>>(
		() => new Set(playlist.tracks.map((track) => track.id)),
	);
	const [view, setView] = useState<'list' | 'cards'>('list');

	const pickView = (next: 'list' | 'cards') => {
		setView(next);
		// Cards start from nothing picked: each right swipe adds one.
		setSelected(
			new Set(next === 'cards' ? [] : playlist.tracks.map((t) => t.id)),
		);
	};

	const toggle = (id: number) =>
		setSelected((current) => {
			const next = new Set(current);
			if (!next.delete(id)) next.add(id);
			return next;
		});

	const allSelected = selected.size === playlist.tracks.length;

	return (
		<section className="desk-card desk-picker" aria-label={playlist.title}>
			{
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
								aria-label={`Add ${selected.size} to downloads`}
								onClick={() =>
									void onAdd(
										playlist.tracks
											.filter((track) => selected.has(track.id))
											.map((track) => track.url),
									)
								}
							>
								Add <Odometer value={selected.size} />
							</button>
							<button
								type="button"
								className="btn-icon"
								aria-label="Close the playlist"
								title="Close the playlist"
								onClick={onClose}
							>
								<X />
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
			}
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
				<p className="desk-card desk-empty">Loading</p>
			) : shown.length === 0 ? (
				<p className="desk-card desk-empty">
					{entries.length === 0
						? 'Finished downloads show up here.'
						: 'No entries match.'}
				</p>
			) : (
				<ol className="desk-card desk-list">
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
	onOpenSearch,
}: {
	browserModes: string[];
	format: Format;
	setFormat: (value: Format) => void;
	browserMode: string;
	setBrowserMode: (value: string) => void;
	onOpenSearch: () => void;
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

			<div className="desk-card desk-settings-card">
				<form
					className="desk-setting"
					onSubmit={(event) => event.preventDefault()}
				>
					<h2 className="desk-subtitle">Library folder</h2>
					<p className="desk-hint">
						Downloads are saved here. The command line uses this folder too.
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
			</div>

			<div className="desk-card desk-settings-card">
				<section className="desk-setting">
					<h2 className="desk-subtitle" id="queue-format-title">
						Format
					</h2>
					<p className="desk-hint">
						For everything in Downloads. Search keeps its own choice.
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
						For lossless sources converted to MP3 or M4A. Lossy sources keep
						their own bitrate, up to this one.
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
			</div>

			<div className="desk-card desk-settings-card">
				{showSwitch ? (
					<section className="desk-setting desk-switch-row">
						<div className="desk-switch-text">
							<label className="desk-subtitle" htmlFor="show-browser">
								Show the browser window
							</label>
							<p className="desk-hint">
								Watch a gate unlock and step in when it needs you. Off runs
								downloads in the background.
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
								Lists every finished download in History. Off stops adding new
								ones and keeps what is there.
							</p>
						</div>
						<ToggleSwitch
							id="keep-history"
							checked={keepHistory}
							onChange={(on) => void saveKeepHistory(on)}
						/>
					</section>
				)}
			</div>

			<div className="desk-card desk-settings-card">
				<section className="desk-setting desk-switch-row">
					<div className="desk-switch-text">
						<h2 className="desk-subtitle">Accounts</h2>
						<p className="desk-hint">
							Sign-in and account cleanup live in the menu next to the name in
							Search.
						</p>
					</div>
					<button
						type="button"
						className="btn-secondary btn-small"
						onClick={onOpenSearch}
					>
						Open Search
					</button>
				</section>
			</div>
		</section>
	);
}
