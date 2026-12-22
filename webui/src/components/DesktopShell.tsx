import {
	AppWindow,
	ArrowLeft,
	ArrowRight,
	BrushCleaning,
	Check,
	ChevronDown,
	Download,
	FolderOpen,
	History,
	Layers,
	LayoutList,
	LogIn,
	Music2,
	RotateCcw,
	Settings,
	Trash2,
	X,
} from 'lucide-react';
import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import { Toaster, toast } from 'sonner';
import App, {
	CLEANUP_SOUNDCLOUD_DESCRIPTION,
	cleanMetadataFields,
	cleanUpSoundcloudAccount,
	EXTERNAL_SEARCH_EVENT,
	type Metadata,
	metadataNeedsCleanup,
} from './App';
import {
	type AppConfig,
	type AppRelease,
	type AppUpdates,
	appUpdates,
	type CleanupResult,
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
	isQueueItemBusy,
	isSignedOut,
	isWaitingToStart,
	type Logins,
	loginView,
	type NoteBlock,
	type NoteInline,
	newlyFinished,
	type Playlist,
	type LoginProvider as Provider,
	parseLinks,
	parseNotes,
	type QueueItem,
	queueGroup,
	type ReleaseNote,
	releaseStatus,
	responseError,
	runningLabel,
	sortQueue,
	type UpdateState,
} from './desktopApi';
import { CommandButton } from './motion/CommandButton';
import { CopyButton } from './motion/CopyButton';
import { JellySlider } from './motion/JellySlider';
import { RollText } from './motion/RollText';
import { RubberDock } from './motion/RubberDock';
import { SidebarNav } from './motion/SidebarNav';
import { SpringyInput } from './motion/SpringyInput';
import { SubmitButton } from './motion/SubmitButton';
import { SwipeDeck } from './motion/SwipeDeck';
import { WeightWave } from './motion/WeightWave';
import { API_BASE, api, errorText, postJson } from './shellApi';
import { useWelcome, Welcome } from './Welcome';
import './DesktopShell.css';
import { Expand, Rise, useStaggerIn } from './motion/Expand';
import { HoldButton } from './motion/HoldButton';
import { type IslandShape, MorphIsland } from './motion/MorphIsland';
import { Odometer } from './motion/Odometer';
import { PromptBox } from './motion/PromptBox';
import { ScrambleText } from './motion/ScrambleText';
import { SegmentedControl } from './motion/SegmentedControl';
import { SpringCheckbox } from './motion/SpringCheckbox';
import { clamp, S, settle, step } from './motion/springs';
import { TabPill } from './motion/TabPill';
import { ToggleSwitch } from './motion/ToggleSwitch';
import { useMotion } from './motion/useMotion';
import { WordRoll } from './motion/WordRoll';
import './motion/motion.css';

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
const QUEUE_REVIEW_TAGS_KEY = 'sc-gate-dl-queue-review-tags';
const OFFER_CLEANUP_KEY = 'sc-gate-dl-offer-track-cleanup';

const FORMATS = [
	{ value: 'mp3-320', label: 'MP3' },
	{ value: 'm4a-aac', label: 'M4A' },
	{ value: 'flac', label: 'FLAC' },
	{ value: 'original', label: 'Original' },
] as const;
type Format = (typeof FORMATS)[number]['value'];

const BROWSER_MODE_LABELS: Record<string, string> = {
	headless: 'Hidden (headless)',
	xvfb: 'Hidden window (Xvfb)',
	headed: 'Visible',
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
		<span className="desk-art desk-art-empty" aria-hidden="true">
			<Music2 />
		</span>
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

/** What became of links sent to the queue. */
interface Enqueued {
	added: number;
	/** Links not sent, because SoundCloud needs a sign-in first. */
	blocked: string[];
}

/** The desktop app: the Web UI plus queue, playlist, history and settings. */
export default function DesktopShell() {
	const [desktop, setDesktop] = useState<boolean | null>(null);
	const [browserModes, setBrowserModes] = useState<string[]>([]);

	useEffect(() => {
		let live = true;
		// The server may still be starting, or restarting after a crash: keep
		// asking for a while instead of falling back to the Web UI at once.
		const ask = async () => {
			for (let tries = 0; tries < 40 && live; tries++) {
				try {
					const capabilities = await api<{
						desktop?: boolean;
						browserModes?: string[];
					}>('/api/capabilities');
					if (!live) return;
					setDesktop(capabilities.desktop === true);
					setBrowserModes(capabilities.browserModes ?? []);
					return;
				} catch {
					await new Promise((done) => setTimeout(done, 500));
				}
			}
			if (live) setDesktop(false);
		};
		void ask();
		return () => {
			live = false;
		};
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
	const [reviewTags, setReviewTags] = useState(
		() => readStorage(QUEUE_REVIEW_TAGS_KEY) !== 'false',
	);
	const [offerCleanup, setOfferCleanup] = useState(
		() => readStorage(OFFER_CLEANUP_KEY) !== 'false',
	);
	const queue = useQueue();
	const showWhatsNew = useCallback(() => {
		setView('settings');
		window.setTimeout(
			() =>
				document
					.getElementById('updates')
					?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
			150,
		);
	}, []);
	useUpdateToasts(showWhatsNew);
	const [collapsed, setCollapsed] = useState(() => {
		const stored = readStorage(NAV_COLLAPSED_KEY);
		// Folded to icons until the user opens it; the choice is remembered.
		return stored === null || stored === 'true';
	});

	// A folded sidebar opens while its search is open, then folds back.
	const [peek, setPeek] = useState(false);
	const folded = collapsed && !peek;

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
		reviewTags,
		setReviewTags: (on: boolean) => {
			setReviewTags(on);
			writeStorage(QUEUE_REVIEW_TAGS_KEY, String(on));
		},
		offerCleanup,
		setOfferCleanup: (on: boolean) => {
			setOfferCleanup(on);
			writeStorage(OFFER_CLEANUP_KEY, String(on));
		},
	};

	const accounts = useAccounts();
	const { load: loadAccounts, signIn } = accounts;
	const enqueue = useCallback(
		async (links: string[], quiet = false): Promise<Enqueued> => {
			let added = 0;
			const toastId = quiet
				? undefined
				: toast.loading(
						links.length === 1
							? 'Adding 1 track'
							: `Adding ${links.length} tracks`,
					);
			for (const [index, link] of links.entries()) {
				if (toastId !== undefined)
					toast.loading(`Adding ${index + 1} of ${links.length}`, {
						id: toastId,
					});
				try {
					await postJson('/api/job', {
						soundcloudUrl: link,
						destination: 'library',
						outputFormat: format,
						browserMode: settings.browserMode,
						reviewTags,
					});
					added++;
				} catch (error) {
					if (isLoginRequired(error)) {
						// The rest would be refused too: stop, and offer the sign-in.
						void loadAccounts();
						if (toastId !== undefined)
							toast.error('Sign in to SoundCloud first', {
								id: toastId,
								description: errorText(error),
								action: {
									label: 'Sign in',
									onClick: () => void signIn('soundcloud'),
								},
							});
						return { added, blocked: links.slice(index) };
					}
					// A track that fails to load still shows up in the list as failed.
				}
				void queue.refresh();
			}
			if (toastId !== undefined)
				toast.success(
					added === links.length
						? `Added ${added} to downloads`
						: `Added ${added} of ${links.length} to downloads`,
					{ id: toastId },
				);
			return { added, blocked: [] };
		},
		[
			format,
			settings.browserMode,
			reviewTags,
			queue.refresh,
			loadAccounts,
			signIn,
		],
	);

	const visible = queue.items.filter((item) => !queue.hidden.has(item.id));
	const cleanup = useTrackCleanup(queue.items, offerCleanup);
	const setup = useSetup(view, accounts);
	const welcome = useWelcome(accounts.logins?.soundcloud);
	const activeCount = visible.filter((item) =>
		isQueueItemBusy(item.stage),
	).length;
	const needsYouCount = visible.filter(
		(item) => queueGroup(item.stage) === 'needs-you',
	).length;

	return (
		<div className="desk" data-welcome={welcome.open || undefined}>
			{welcome.open && (
				<Welcome
					accounts={accounts}
					onDone={() => {
						welcome.close();
						setup.refresh();
						setView('downloads');
						requestAnimationFrame(() =>
							document.getElementById('queue-links')?.focus(),
						);
					}}
				/>
			)}
			{!welcome.open && (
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
					collapsed={folded}
					onToggle={() => {
						writeStorage(NAV_COLLAPSED_KEY, folded ? 'false' : 'true');
						setPeek(false);
						setCollapsed(!folded);
					}}
					brand={<WeightWave text="sc-gate-dl" />}
					top={
						<CommandButton
							label="Search"
							placeholder="Search or paste a link"
							compact={folded}
							fill
							onOpenChange={(open) => setPeek(open && collapsed)}
							onCompactClick={() => {
								// Folded, the icon goes to the link bar in the middle of Downloads.
								setView('downloads');
								requestAnimationFrame(() =>
									document.getElementById('queue-links')?.focus(),
								);
							}}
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
							title={folded ? 'Library folder' : undefined}
							onClick={() => void revealInFolder(null)}
						>
							<FolderOpen />
							<span className="nav-lb">
								<RollText text="Library folder" />
							</span>
						</button>
					}
				/>
			)}

			<div className="desk-island" hidden={welcome.open}>
				<StatusIsland
					items={visible}
					cleanup={cleanup}
					onOpen={() => setView('downloads')}
				/>
			</div>

			{/* The Web UI stays mounted, so a download keeps going on other views. */}
			<div className="desk-search" hidden={welcome.open || view !== 'search'}>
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
				<App onAdd={async (link) => (await enqueue([link])).added > 0} />
			</div>
			<Toaster closeButton theme="light" position="bottom-center" />

			{!welcome.open && view !== 'search' && (
				<main className="desk-main">
					{view === 'downloads' && (
						<DownloadsPanel
							queue={queue}
							browserMode={settings.browserMode}
							canShowWindow={browserModes.includes('headed')}
							accounts={accounts}
							needsComment={setup.needsComment}
							onOpenSettings={() => setView('settings')}
							onAdd={(links) => enqueue(links, true)}
						/>
					)}
					{view === 'history' && (
						<HistoryPanel
							onGoToDownloads={() => setView('downloads')}
							onDownloadAgain={async (link) => {
								setView('downloads');
								await enqueue([link]);
							}}
						/>
					)}
					{view === 'settings' && (
						<SettingsPanel
							browserModes={browserModes}
							accounts={accounts}
							onSetupChanged={setup.refresh}
							onRunSetup={welcome.start}
							{...settings}
						/>
					)}
				</main>
			)}
		</div>
	);
}

/**
 * Whether the comment gates post is still missing. The comment and the
 * accounts are checked again whenever the view changes.
 */
function useSetup(
	view: View,
	accounts: AccountsState,
): { needsComment: boolean; refresh: () => void } {
	const [needsComment, setNeedsComment] = useState(false);
	const refresh = useCallback(() => {
		void api<{ missing: string[] }>('/api/config')
			.then(({ missing }) => setNeedsComment(missing.includes('SC_COMMENT')))
			// Older server, or restarting: say nothing.
			.catch(() => {});
	}, []);
	const { load } = accounts;
	// biome-ignore lint/correctness/useExhaustiveDependencies: checked again on each view change.
	useEffect(() => {
		refresh();
		void load();
	}, [refresh, load, view]);
	return { needsComment, refresh };
}

const OFFLINE_TOAST = 'server-offline';

/** Says why the server stopped last time, once, after the launcher restarted it. */
async function tellLastCrash(): Promise<void> {
	try {
		const { crash } = await api<{
			crash: { message: string; at: string } | null;
		}>('/api/last-crash');
		if (!crash) return;
		toast.error('sc-gate-dl restarted after an error', {
			id: 'server-crash',
			description: `${crash.message.replace(/[.\s]*$/, '.')} Downloads that were running stopped; add them again.`,
			duration: Number.POSITIVE_INFINITY,
		});
	} catch {
		// Older server, or still starting.
	}
}

const RELEASE_TOAST = 'new-release';

/** Opens a release page in the default browser, outside the app window. */
function openRelease(url: string): void {
	window.open(url, '_blank', 'noopener');
}

/** Once per start: says so when GitHub has a newer release of the app. */
async function tellNewRelease(): Promise<void> {
	try {
		const release = await api<AppRelease>('/api/app-release');
		if (!release.outdated || !release.latest || !release.url) return;
		const { url } = release;
		toast.info(`sc-gate-dl ${release.latest} is out`, {
			id: RELEASE_TOAST,
			description: releaseStatus(release).hint,
			duration: Number.POSITIVE_INFINITY,
			action: { label: 'Download', onClick: () => openRelease(url) },
		});
	} catch {
		// Older server, or offline: Settings can check again.
	}
}

/** Restarts into a downloaded update; says so when it cannot. */
async function installUpdate(updates: AppUpdates): Promise<void> {
	try {
		if (!(await updates.install())) {
			toast.error('The update is not ready yet');
		}
	} catch (error) {
		toast.error('Could not install the update', {
			description: errorText(error),
		});
	}
}

/** The installed app's update state, kept current; null in a browser. */
function useAppUpdates(): UpdateState | null {
	const [state, setState] = useState<UpdateState | null>(null);
	useEffect(() => {
		const updates = appUpdates();
		if (!updates) return;
		let live = true;
		void updates
			.state()
			.then((next) => {
				if (live && next) setState(next);
			})
			.catch(() => {});
		const stop = updates.onChange((next) => setState(next));
		return () => {
			live = false;
			stop();
		};
	}, []);
	return state;
}

/**
 * The installed app downloads updates itself and says so once one is ready
 * to install. In a browser, or when its download fails, the toast links to
 * the release instead.
 */
function useUpdateToasts(onWhatsNew: () => void): void {
	const update = useAppUpdates();
	const bridge = useRef(appUpdates());
	const fellBack = useRef(false);

	useEffect(() => {
		if (!bridge.current) void tellNewRelease();
	}, []);

	useEffect(() => {
		const updates = bridge.current;
		if (!updates || !update) return;
		if (update.status === 'ready') {
			toast.success(`sc-gate-dl ${update.version ?? 'update'} is ready`, {
				id: RELEASE_TOAST,
				description: 'Restart to install it. Your settings and logins stay.',
				duration: Number.POSITIVE_INFINITY,
				action: {
					label: 'Restart',
					onClick: () => void installUpdate(updates),
				},
				cancel: { label: "What's new", onClick: onWhatsNew },
			});
		} else if (update.status === 'error' && !fellBack.current) {
			fellBack.current = true;
			void tellNewRelease();
		}
	}, [update, onWhatsNew]);
}

function useQueue() {
	const [items, setItems] = useState<QueueItem[]>([]);
	const [hidden, setHidden] = useState<Set<string>>(() => new Set());

	const failures = useRef(0);
	const refresh = useCallback(async () => {
		try {
			setItems((await api<{ jobs: QueueItem[] }>('/api/jobs')).jobs);
			if (failures.current >= 2) toast.dismiss(OFFLINE_TOAST);
			if (failures.current > 0) void tellLastCrash();
			failures.current = 0;
		} catch {
			// The server may be restarting; say so once it is gone for a while.
			failures.current += 1;
			if (failures.current === 2) {
				toast.loading('Lost the connection to sc-gate-dl', {
					id: OFFLINE_TOAST,
					description:
						'Reconnecting. If it does not come back, check the terminal window.',
					duration: Number.POSITIVE_INFINITY,
				});
			}
		}
	}, []);

	// A crash before this window opened (the launcher restarted the server).
	useEffect(() => {
		void tellLastCrash();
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

type TrackCleanup = {
	/** Finished downloads waiting for an answer, newest last. */
	offered: QueueItem[];
	phase:
		| { kind: 'offer' }
		| { kind: 'working'; count: number }
		| { kind: 'result'; ok: boolean; title: string; text: string };
	accept: () => void;
	dismiss: () => void;
};

/**
 * After a download finishes, offer to undo what its gate did on SoundCloud:
 * only that track, not the whole account.
 */
function useTrackCleanup(items: QueueItem[], enabled: boolean): TrackCleanup {
	const stages = useRef(new Map<string, QueueItem['stage']>());
	const [ids, setIds] = useState<string[]>([]);
	const [phase, setPhase] = useState<TrackCleanup['phase']>({ kind: 'offer' });
	const resultTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		const fresh = newlyFinished(stages.current, items);
		stages.current = new Map(items.map((item) => [item.id, item.stage]));
		if (enabled && fresh.length) {
			setIds((current) => [
				...current,
				...fresh.filter((id) => !current.includes(id)),
			]);
		}
	}, [items, enabled]);

	useEffect(() => {
		if (!enabled) setIds([]);
	}, [enabled]);

	useEffect(
		() => () => {
			if (resultTimer.current) clearTimeout(resultTimer.current);
		},
		[],
	);

	// A download removed from the list is no longer offered.
	const offered = ids
		.map((id) => items.find((item) => item.id === id))
		.filter((item): item is QueueItem => item !== undefined);

	const showResult = (ok: boolean, title: string, text: string) => {
		setPhase({ kind: 'result', ok, title, text });
		if (resultTimer.current) clearTimeout(resultTimer.current);
		resultTimer.current = setTimeout(
			() => setPhase({ kind: 'offer' }),
			ok ? 3200 : 6000,
		);
	};

	const accept = () => {
		const batch = offered;
		if (!batch.length || phase.kind === 'working') return;
		setIds([]);
		setPhase({ kind: 'working', count: batch.length });
		void (async () => {
			const total: CleanupResult = {
				unfollowed: 0,
				unliked: 0,
				deletedComments: 0,
				deletedReposts: 0,
				failed: 0,
				firstError: null,
			};
			for (const item of batch) {
				try {
					const response = await fetch(
						`${API_BASE}/api/job/${item.id}/soundcloud-cleanup`,
						{ method: 'POST' },
					);
					if (!response.ok) throw new Error(await responseError(response));
					const data = (await response.json()) as CleanupResult;
					total.unfollowed += data.unfollowed;
					total.unliked += data.unliked;
					total.deletedComments += data.deletedComments;
					total.deletedReposts += data.deletedReposts;
					total.failed = (total.failed ?? 0) + (data.failed ?? 0);
					total.firstError ??= data.firstError ?? null;
				} catch (error) {
					total.failed = (total.failed ?? 0) + 1;
					total.firstError ??=
						error instanceof Error ? error.message : 'Cleanup failed';
				}
			}
			const summary = cleanupSummary(total);
			if (total.failed) {
				showResult(
					false,
					'Cleanup was not finished',
					summary ? `Only ${summary}` : 'SoundCloud refused it',
				);
				toast.warning('Cleanup was not finished', {
					description: `${summary ? `${summary}. ` : ''}${total.firstError ?? 'Check the server log.'}`,
					duration: 12_000,
				});
			} else {
				showResult(
					true,
					batch.length === 1
						? 'Track cleaned up'
						: `${batch.length} tracks cleaned up`,
					summary ?? 'Nothing was left to undo',
				);
			}
		})();
	};

	return {
		offered,
		phase,
		accept,
		dismiss: () => setIds([]),
	};
}

/** The island at the top: what the downloads are doing, from anywhere. */
function StatusIsland({
	items,
	cleanup,
	onOpen,
}: {
	items: QueueItem[];
	cleanup: TrackCleanup;
	onOpen: () => void;
}) {
	const needs = items.filter((item) => queueGroup(item.stage) === 'needs-you');
	const running = items.filter((item) => isQueueItemBusy(item.stage));
	const done = items.filter((item) => queueGroup(item.stage) === 'done');
	const failed = items.filter((item) => queueGroup(item.stage) === 'failed');

	let shape: IslandShape;
	let label: string;
	const first = needs[0];
	// Name the one being worked on, not one that waits for it.
	const lead =
		running.find((item) => !isWaitingToStart(item.stage)) ?? running[0];
	const { phase, offered } = cleanup;
	const offer = offered[offered.length - 1];
	if (phase.kind === 'working') {
		label = 'Cleaning up SoundCloud';
		shape = {
			key: 'cleaning',
			width: 236,
			height: 36,
			clickable: false,
			content: (
				<span className="isl-row isl-small">
					<span className="isl-spin" aria-hidden="true" />
					<span className="isl-title">
						{phase.count === 1
							? 'Cleaning up the track'
							: `Cleaning up ${phase.count} tracks`}
					</span>
				</span>
			),
		};
	} else if (phase.kind === 'result') {
		label = `${phase.title}. ${phase.text}`;
		shape = {
			key: `cleaned-${phase.ok}`,
			width: 380,
			height: 56,
			clickable: false,
			content: (
				<span className="isl-row isl-result" role="status">
					<span className="isl-mark" data-ok={phase.ok || undefined}>
						{phase.ok ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
					</span>
					<span className="isl-text">
						<span className="isl-title">{phase.title}</span>
						<span className="isl-sub">{phase.text}</span>
					</span>
				</span>
			),
		};
	} else if (first) {
		const tagsOnly = needs.every((item) => item.stage === 'waiting_metadata');
		const gatesOnly = needs.every((item) => item.stage !== 'waiting_metadata');
		const title =
			needs.length === 1
				? needsLabel(first.stage)
				: tagsOnly
					? `${needs.length} to check the tags`
					: gatesOnly
						? `${needs.length} need gate links`
						: `${needs.length} need you`;
		label = `${title}. Open downloads`;
		shape = {
			key: 'needs',
			width: 320,
			height: 56,
			content: (
				<span className="isl-row">
					<Artwork url={first.artworkUrl} />
					<span className="isl-text">
						<span className="isl-title">{title}</span>
						<span className="isl-sub">
							{first.title ?? first.soundcloudUrl}
						</span>
					</span>
					<span className="isl-go" aria-hidden="true">
						<ArrowRight />
					</span>
				</span>
			),
		};
	} else if (lead) {
		// The island names the step the first download is on, and morphs as
		// it moves on: reading the track, getting the link, downloading.
		const step = runningLabel(lead.stage);
		const downloading = lead.stage === 'downloading';
		const percent = Math.round(lead.percent);
		const more = running.length - 1;
		label = `${step}${downloading ? `, ${percent}%` : ''}: ${lead.title ?? lead.soundcloudUrl}${more ? `, and ${more} more` : ''}. Open downloads`;
		shape = {
			key: `running-${lead.stage}`,
			width: downloading ? 300 : 280,
			height: 56,
			content: (
				<span className="isl-row">
					{downloading ? (
						<ProgressRing value={percent} />
					) : (
						<span className="isl-spin isl-spin-lg" aria-hidden="true" />
					)}
					<span className="isl-text">
						<span className="isl-title">{step}</span>
						<span className="isl-sub">
							{lead.title ?? lead.soundcloudUrl}
							{more > 0 && ` · ${more} more`}
						</span>
					</span>
					{downloading && <span className="isl-pct">{percent}%</span>}
				</span>
			),
		};
	} else if (offer) {
		const many = offered.length > 1;
		label = many
			? `${offered.length} downloads finished. Undo their follows, likes, reposts and comments on SoundCloud?`
			: `${offer.title ?? 'Download'} finished. Undo its follow, like, repost and comment on SoundCloud?`;
		shape = {
			key: 'offer',
			width: 420,
			height: 56,
			clickable: false,
			content: (
				<span className="isl-row">
					<Artwork url={offer.artworkUrl} />
					<span className="isl-text">
						<span className="isl-title">
							{many
								? `Clean up ${offered.length} tracks?`
								: 'Clean up this track?'}
						</span>
						<span className="isl-sub">
							{many
								? 'Unfollow, unlike and remove what their gates did'
								: (offer.title ?? offer.soundcloudUrl)}
						</span>
					</span>
					<span className="isl-actions">
						<button type="button" className="isl-btn" onClick={cleanup.dismiss}>
							Keep
						</button>
						<button
							type="button"
							className="isl-btn isl-btn-main"
							onClick={cleanup.accept}
						>
							Clean up
						</button>
					</span>
				</span>
			),
		};
	} else if (done.length || failed.length) {
		label = `${done.length} saved${failed.length ? `, ${failed.length} failed` : ''}. Open downloads`;
		shape = {
			key: 'done',
			width: failed.length ? 236 : 168,
			height: 36,
			content: (
				<span className="isl-row isl-small">
					<Check className="isl-check" aria-hidden="true" />
					<span className="isl-title">{done.length} saved</span>
					{failed.length > 0 && (
						<span className="isl-fail">{failed.length} failed</span>
					)}
				</span>
			),
		};
	} else {
		// Nothing going on: the island shrinks to a dot and fades away.
		label = 'Nothing downloading';
		shape = { key: 'idle', width: 36, height: 36, content: null };
	}
	return (
		<MorphIsland
			shape={shape}
			label={label}
			onClick={onOpen}
			hidden={shape.key === 'idle'}
		/>
	);
}

function ProgressRing({ value }: { value: number }) {
	const r = 13;
	const c = 2 * Math.PI * r;
	return (
		<svg className="isl-ring" viewBox="0 0 32 32" aria-hidden="true">
			<circle cx="16" cy="16" r={r} />
			<circle
				cx="16"
				cy="16"
				r={r}
				className="isl-ring-on"
				strokeDasharray={c}
				strokeDashoffset={c * (1 - value / 100)}
			/>
		</svg>
	);
}

const HERO_WORDS = ['tracks', 'playlists', 'free downloads', 'gated tracks'];

/**
 * Downloads: one link bar in the middle of the page. Once something is
 * added, the bar rides up to the top (280/22), the headline folds away, and
 * the downloads rise in under it one after another. Cleared, it slides back.
 */
function DownloadsPanel({
	queue,
	browserMode,
	canShowWindow,
	accounts,
	needsComment,
	onOpenSettings,
	onAdd,
}: {
	queue: Queue;
	browserMode: string;
	canShowWindow: boolean;
	accounts: AccountsState;
	needsComment: boolean;
	onOpenSettings: () => void;
	onAdd: (links: string[]) => Promise<Enqueued>;
}) {
	const [text, setText] = useState('');
	const [adding, setAdding] = useState(false);
	const [said, setSaid] = useState<{
		text: string;
		tone?: 'done' | 'error';
	} | null>(null);
	const [playlist, setPlaylist] = useState<Playlist | null>(null);
	const links = useMemo(() => parseLinks(text), [text]);
	const playlists = links.filter(isPlaylistLink);
	// One playlist on its own opens the track picker instead of adding all.
	const picksTracks = links.length === 1 && playlists.length === 1;
	const visible = queue.items.filter((item) => !queue.hidden.has(item.id));
	const sorted = sortQueue(visible);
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
	const docked = visible.length > 0 || playlist !== null;

	// The stage: 0 = the bar in the middle, 1 = at the top.
	const stage = useRef<HTMLElement>(null);
	const flow = useRef<HTMLDivElement>(null);
	const hero = useRef<HTMLDivElement>(null);
	const title = useRef<HTMLDivElement>(null);
	const dock = useRef(S(docked ? 1 : 0, 280, 22));
	const pokeDock = useMotion(
		(dt) => step(dock.current, dt),
		() => {
			const d = dock.current.x;
			const t = title.current;
			const natural = t?.scrollHeight ?? 0;
			const fold = clamp(d, 0, 1);
			if (t) {
				t.style.height =
					fold === 0 ? '' : `${(natural * (1 - fold)).toFixed(2)}px`;
				t.style.opacity = clamp(1 - d * 1.6, 0, 1).toFixed(3);
			}
			const room = stage.current?.clientHeight ?? 0;
			const heroH = (hero.current?.offsetHeight ?? 0) - natural * fold;
			const lift = Math.max(0, (room - heroH) / 2 - 24);
			if (flow.current)
				flow.current.style.transform = `translateY(${(lift * (1 - d)).toFixed(2)}px)`;
			return settle(dock.current, 0.001);
		},
	);
	useLayoutEffect(() => {
		dock.current.t = docked ? 1 : 0;
		pokeDock();
	}, [docked, pokeDock]);
	useEffect(() => {
		const again = () => pokeDock();
		window.addEventListener('resize', again);
		return () => window.removeEventListener('resize', again);
	}, [pokeDock]);

	useEffect(() => {
		if (!said || adding) return;
		const timer = setTimeout(() => setSaid(null), 2200);
		return () => clearTimeout(timer);
	}, [said, adding]);

	const signedOut = isSignedOut(accounts.logins?.soundcloud);
	const signingIn = accounts.waiting === 'soundcloud';

	/** Links the server refused go back in the bar, ready to send again. */
	const askToSignIn = (blocked?: string[]) => {
		if (blocked) setText(blocked.join('\n'));
		setSaid({ text: 'Sign in to SoundCloud first', tone: 'error' });
		void accounts.load();
	};

	const loadPlaylist = (link: string) =>
		api<Playlist>(`/api/playlist?url=${encodeURIComponent(link)}`);

	const addLinks = async () => {
		if (!links.length) return;
		setAdding(true);
		try {
			if (picksTracks && playlists[0]) {
				setSaid({ text: 'Loading the playlist' });
				try {
					const loaded = await loadPlaylist(playlists[0]);
					setPlaylist(loaded);
					setText('');
					setSaid({
						text: `${loaded.tracks.length} tracks. Pick the ones you want`,
						tone: 'done',
					});
				} catch (error) {
					if (isLoginRequired(error)) {
						askToSignIn();
						return;
					}
					setSaid({
						text: `Could not load the playlist. ${errorText(error)}`,
						tone: 'error',
					});
				}
				return;
			}
			setSaid({
				text: playlists.length
					? 'Reading the playlists'
					: `Adding ${links.length} track${links.length === 1 ? '' : 's'}`,
			});
			const tracks: string[] = [];
			let lost = 0;
			for (const link of links) {
				if (!isPlaylistLink(link)) {
					tracks.push(link);
					continue;
				}
				try {
					tracks.push(...(await loadPlaylist(link)).tracks.map((t) => t.url));
				} catch (error) {
					if (isLoginRequired(error)) {
						askToSignIn();
						return;
					}
					lost++;
				}
			}
			if (!tracks.length) {
				setSaid({ text: 'Could not load the playlist', tone: 'error' });
				return;
			}
			setText('');
			setSaid({
				text: `Adding ${tracks.length} track${tracks.length === 1 ? '' : 's'}`,
			});
			const { added, blocked } = await onAdd(tracks);
			if (blocked.length) {
				askToSignIn(blocked);
				return;
			}
			setSaid({
				text:
					added === tracks.length && !lost
						? `Added ${added}`
						: `Added ${added} of ${tracks.length}${lost ? `, ${lost} playlist${lost === 1 ? '' : 's'} failed` : ''}`,
				tone: added ? 'done' : 'error',
			});
		} finally {
			setAdding(false);
		}
	};

	return (
		<section
			ref={stage}
			className="dl"
			data-docked={docked || undefined}
			aria-labelledby="downloads-title"
		>
			<div ref={flow} className="dl-flow">
				<div ref={hero} className="dl-hero">
					<div ref={title} className="dl-title-wrap">
						<h1 className="dl-title" id="downloads-title">
							<WordRoll lead="Download" words={HERO_WORDS} />
						</h1>
						<p className="dl-lede">
							Paste a SoundCloud link. A playlist on its own lets you pick its
							tracks.
						</p>
					</div>
					<PromptBox
						id="queue-links"
						label="SoundCloud links"
						placeholder="Paste a track or playlist link"
						value={text}
						onChange={setText}
						onSubmit={() => void addLinks()}
						ready={links.length > 0}
						busy={adding}
						status={said?.text ?? null}
						tone={said?.tone}
						sendLabel={
							picksTracks
								? 'Pick tracks'
								: links.length > 1
									? `Add ${links.length} links`
									: 'Add'
						}
					/>
					{(signedOut || signingIn) && (
						<p className="dl-setup" role="status">
							<span>
								{signingIn
									? 'Finish signing in in the browser window that opened.'
									: accounts.logins?.soundcloud === 'invalid'
										? 'Your SoundCloud sign-in no longer works. Sign in again to download.'
										: 'Sign in to SoundCloud to download.'}
							</span>
							<button
								type="button"
								className="btn-primary btn-small"
								disabled={accounts.waiting !== null}
								aria-busy={signingIn}
								onClick={() => void accounts.signIn('soundcloud')}
							>
								<LogIn />
								{signingIn ? 'Signing in' : 'Sign in'}
							</button>
						</p>
					)}
					{needsComment && (
						<p className="dl-setup" role="status">
							<span>Set the comment that gates post for you.</span>
							<button
								type="button"
								className="btn-text btn-small"
								onClick={onOpenSettings}
							>
								Open Settings
								<ArrowRight />
							</button>
						</p>
					)}
				</div>

				{playlist && (
					<Rise key={playlist.url} className="dl-block">
						<PlaylistPicker
							playlist={playlist}
							onClose={() => setPlaylist(null)}
							onAdd={async (tracks) => {
								setPlaylist(null);
								setSaid({ text: `Adding ${tracks.length} tracks` });
								const { added, blocked } = await onAdd(tracks);
								if (blocked.length) {
									askToSignIn(blocked);
									return;
								}
								setSaid({ text: `Added ${added}`, tone: 'done' });
							}}
						/>
					</Rise>
				)}

				{visible.length > 0 && (
					<Rise className="dl-summary-row" index={0}>
						<p className="desk-summary">
							{needsYou.length > 0 && (
								<span className="desk-summary-attn">
									{needsYou.length} need{needsYou.length === 1 ? 's' : ''} you
								</span>
							)}
							<span>{running.length} running</span>
							<span>{done.length} done</span>
						</p>
						{finished.length > 0 && (
							<button
								type="button"
								className="btn-text btn-small"
								onClick={() => queue.hide(finished.map((item) => item.id))}
							>
								Clear finished
							</button>
						)}
					</Rise>
				)}

				{sorted.length > 0 && (
					<ol className="dl-list" aria-label="Downloads">
						{sorted.map((item, index) => (
							<QueueRow
								key={item.id}
								index={index + 1}
								item={item}
								browserMode={browserMode}
								canShowWindow={canShowWindow}
								onChange={queue.refresh}
								onHide={() => queue.hide([item.id])}
							/>
						))}
					</ol>
				)}
			</div>
		</section>
	);
}

/** What a row that needs you is waiting for. */
function needsLabel(stage: QueueItem['stage']): string {
	return stage === 'waiting_metadata' ? 'Check the tags' : 'Needs a gate link';
}

/** A row's chip: the step it is on, or how it ended. */
function stageLabel(stage: QueueItem['stage']): string {
	const group = queueGroup(stage);
	if (group === 'active') return runningLabel(stage);
	if (group === 'needs-you') return needsLabel(stage);
	if (group === 'done') return 'Saved';
	return stage === 'cancelled' ? 'Cancelled' : 'Failed';
}

/** A download as an expand card: the row opens into its details. */
function QueueRow({
	item,
	index,
	browserMode,
	canShowWindow,
	onChange,
	onHide,
}: {
	item: QueueItem;
	index: number;
	browserMode: string;
	canShowWindow: boolean;
	onChange: () => Promise<void>;
	onHide: () => void;
}) {
	const group = queueGroup(item.stage);
	const [pending, setPending] = useState(false);
	const [leaving, setLeaving] = useState(false);
	const needsGate =
		item.stage === 'waiting_gate' || (group === 'failed' && !item.gateUrl);
	const needsTags = item.stage === 'waiting_metadata';
	const [open, setOpen] = useState(needsGate || needsTags);
	// A row that comes to need a gate link or its tags opens by itself.
	useEffect(() => {
		if (needsGate || needsTags) setOpen(true);
	}, [needsGate, needsTags]);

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

	const start = (mode = browserMode) =>
		act(
			() => postJson(`/api/job/${item.id}/start`, { browserMode: mode }),
			'Could not start the download',
		);
	// Some gates refuse a hidden browser: offer the visible one after a failure.
	const ranHidden = item.browserMode !== null && item.browserMode !== 'headed';

	const submitGate = async (gateUrl: string) => {
		try {
			await postJson(`/api/job/${item.id}/gate`, { gateUrl });
			await postJson(`/api/job/${item.id}/start`, { browserMode });
		} finally {
			await onChange();
		}
	};

	const waiting = isWaitingToStart(item.stage);
	const working = group === 'active' && !waiting;
	const chip =
		waiting || item.stage === 'cancelled' ? 'idle' : (group as string);
	const detail =
		item.stage === 'waiting_gate'
			? 'No gate link was found for this track. If you know it, paste it here.'
			: group === 'failed'
				? (item.error ?? item.message)
				: item.message;
	const panelId = `row-more-${item.id}`;

	return (
		<Rise
			as="li"
			index={index}
			leaving={leaving}
			onGone={onHide}
			className="dl-row"
			data-group={group}
			data-open={open ? '' : undefined}
		>
			<button
				type="button"
				className="dl-row-head"
				aria-expanded={open}
				aria-controls={panelId}
				onClick={() => setOpen(!open)}
			>
				<Artwork url={item.artworkUrl} />
				<span className="desk-row-main">
					<span className="desk-row-title">
						{item.title ?? item.soundcloudUrl}
					</span>
					<span className="desk-row-sub">
						{item.artist && <span>{item.artist}</span>}
						<span className="desk-status" data-group={chip}>
							<ScrambleText text={stageLabel(item.stage)} />
						</span>
						{item.stage === 'error' && !open && detail && (
							<span className="desk-row-detail">{detail}</span>
						)}
						{working && (
							<span className="desk-row-detail">
								{Math.round(item.percent)}%
							</span>
						)}
					</span>
				</span>
				<ChevronDown className="dl-chevron" aria-hidden="true" />
				{working && (
					<span
						className="desk-meter"
						role="progressbar"
						aria-label="Progress"
						aria-valuenow={Math.round(item.percent)}
						aria-valuemin={0}
						aria-valuemax={100}
					>
						<span
							className="desk-meter-fill"
							style={{ transform: `scaleX(${item.percent / 100})` }}
						/>
					</span>
				)}
			</button>
			<Expand open={open} id={panelId}>
				<div className="dl-more">
					{detail && group !== 'done' && !needsTags && (
						<p className="dl-detail">{detail}</p>
					)}
					{group === 'done' && item.filename && (
						<p className="dl-detail dl-file">{item.filename}</p>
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
					{needsTags && <TagForm jobId={item.id} onSaved={onChange} />}
					<div className="dl-actions">
						<a
							className="btn-text btn-small"
							href={item.soundcloudUrl}
							target="_blank"
							rel="noreferrer"
						>
							Open on SoundCloud
						</a>
						{group === 'active' && (
							<button
								type="button"
								className="btn-secondary btn-small"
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
								className="btn-secondary btn-small"
								disabled={pending}
								onClick={() => void start()}
							>
								<RotateCcw />
								Retry
							</button>
						)}
						{group === 'failed' &&
							item.gateUrl &&
							ranHidden &&
							canShowWindow && (
								<button
									type="button"
									className="btn-secondary btn-small"
									disabled={pending}
									onClick={() => void start('headed')}
								>
									<AppWindow />
									Try with the window shown
								</button>
							)}
						{group === 'done' && item.filename && (
							<button
								type="button"
								className="btn-primary btn-small"
								onClick={() =>
									void revealInFolder(item.filename, item.libraryDir)
								}
							>
								<FolderOpen />
								Show in folder
							</button>
						)}
						{group !== 'active' && (
							<button
								type="button"
								className="btn-text btn-small"
								onClick={() => setLeaving(true)}
							>
								<X />
								Remove
							</button>
						)}
					</div>
				</div>
			</Expand>
		</Rise>
	);
}

const TAG_FIELDS = [
	['title', 'Title'],
	['artist', 'Artist'],
	['album', 'Album'],
	['genre', 'Genre'],
] as const;

/**
 * The tags a download is saved with. Promo text like [FREE DL] is cleaned up
 * when the form opens, and one click puts it back.
 */
function TagForm({
	jobId,
	onSaved,
}: {
	jobId: string;
	onSaved: () => Promise<void>;
}) {
	const [tags, setTags] = useState<Metadata | null>(null);
	const [cleanup, setCleanup] = useState<{
		before: Metadata;
		after: Metadata;
	} | null>(null);

	useEffect(() => {
		let live = true;
		api<{ defaultMetadata: Metadata | null }>(`/api/job/${jobId}`)
			.then((job) => {
				if (!live) return;
				const found = job.defaultMetadata ?? {};
				const cleaned = cleanMetadataFields(found);
				setTags(cleaned);
				setCleanup(
					metadataNeedsCleanup(found)
						? { before: found, after: cleaned }
						: null,
				);
			})
			.catch((error) => {
				if (live) {
					toast.error('Could not load the tags', {
						description: errorText(error),
					});
				}
			});
		return () => {
			live = false;
		};
	}, [jobId]);

	if (!tags) return null;
	const cleaned = cleanup !== null && tags === cleanup.after;
	const canClean = metadataNeedsCleanup(tags);

	const save = async () => {
		try {
			await postJson(`/api/job/${jobId}/metadata`, tags);
		} catch (error) {
			toast.error('Could not save the tags', { description: errorText(error) });
			throw error;
		} finally {
			await onSaved();
		}
	};

	return (
		<form className="dl-tags" onSubmit={(event) => event.preventDefault()}>
			<div className="dl-tag-grid">
				{TAG_FIELDS.map(([key, label]) => (
					<label key={key} className="dl-tag">
						<span className="dl-tag-label">{label}</span>
						<input
							type="text"
							className="desk-input"
							spellCheck={false}
							value={tags[key] ?? ''}
							onChange={(event) =>
								setTags({ ...tags, [key]: event.target.value })
							}
						/>
					</label>
				))}
			</div>
			<div className="dl-actions">
				{cleaned ? (
					<button
						type="button"
						className="btn-text btn-small"
						onClick={() => setTags(cleanup.before)}
					>
						<RotateCcw />
						Undo cleanup
					</button>
				) : (
					<button
						type="button"
						className="btn-secondary btn-small"
						disabled={!canClean}
						onClick={() => {
							const after = cleanMetadataFields(tags);
							setCleanup({ before: tags, after });
							setTags(after);
						}}
					>
						<BrushCleaning />
						Clean up tags
					</button>
				)}
				<SubmitButton
					doneLabel="Saved"
					disabled={!tags.title?.trim()}
					onRun={save}
				>
					Save
				</SubmitButton>
			</div>
		</form>
	);
}

/**
 * Gate details, other accounts and network: the `.env` settings, edited here
 * so nobody has to open the file. One Save sends what changed.
 */
function GateDetails({ onSaved }: { onSaved: () => void }) {
	const [config, setConfig] = useState<AppConfig | null>(null);
	const [draft, setDraft] = useState<Record<string, string | boolean>>({});
	const [cleared, setCleared] = useState<Set<string>>(() => new Set());

	const load = useCallback(async () => {
		try {
			const next = await api<AppConfig>('/api/config');
			setConfig(next);
			setDraft(
				Object.fromEntries(
					next.values.map((v) => [
						v.key,
						v.value === null ? '' : (v.value as string | boolean),
					]),
				),
			);
			setCleared(new Set());
		} catch {
			// Older server: the card stays hidden.
		}
	}, []);
	useEffect(() => {
		void load();
	}, [load]);

	if (!config) return null;
	const changes = configChanges(config.fields, config.values, draft, cleared);
	const dirty = Object.keys(changes).length > 0;
	const commentShort =
		String(draft.SC_COMMENT ?? '').trim().length < 2 &&
		config.fields.some((f) => f.key === 'SC_COMMENT');

	const save = async () => {
		try {
			await api('/api/config', {
				method: 'PUT',
				body: JSON.stringify(changes),
			});
			await load();
			onSaved();
		} catch (error) {
			toast.error('Could not save the settings', {
				description: errorText(error),
			});
			throw error;
		}
	};

	const field = (f: ConfigField) => {
		const saved = config.values.find((v) => v.key === f.key);
		const id = `cfg-${f.key}`;
		if (f.kind === 'switch') {
			return (
				<div key={f.key} className="desk-switch-row cfg-switch">
					<div className="desk-switch-text">
						<label className="desk-subtitle" htmlFor={id}>
							{f.label}
						</label>
						{f.hint && <p className="desk-hint">{f.hint}</p>}
					</div>
					<ToggleSwitch
						id={id}
						checked={draft[f.key] === true}
						onChange={(on) => setDraft({ ...draft, [f.key]: on })}
					/>
				</div>
			);
		}
		const secretSaved =
			f.kind === 'secret' && saved?.set && !cleared.has(f.key);
		return (
			<label key={f.key} className="dl-tag cfg-field" data-key={f.key}>
				<span className="dl-tag-label">
					{f.label}
					{f.required && <span className="cfg-required"> · needed</span>}
				</span>
				<span className="cfg-input">
					<input
						id={id}
						type={
							f.kind === 'secret'
								? 'password'
								: f.kind === 'email'
									? 'email'
									: 'text'
						}
						className="desk-input"
						spellCheck={false}
						autoComplete="off"
						placeholder={secretSaved ? 'Saved. Type to replace' : f.placeholder}
						value={String(draft[f.key] ?? '')}
						aria-invalid={(f.key === 'SC_COMMENT' && commentShort) || undefined}
						onChange={(event) =>
							setDraft({ ...draft, [f.key]: event.target.value })
						}
					/>
					{secretSaved && (
						<button
							type="button"
							className="btn-text btn-small"
							onClick={() => {
								setCleared(new Set([...cleared, f.key]));
								setDraft({ ...draft, [f.key]: '' });
							}}
						>
							Clear
						</button>
					)}
				</span>
				{f.hint && <span className="cfg-hint">{f.hint}</span>}
			</label>
		);
	};

	const group = (name: ConfigField['group']) =>
		config.fields.filter((f) => f.group === name);

	return (
		<form
			className="desk-card desk-settings-card cfg"
			onSubmit={(event) => event.preventDefault()}
		>
			<section className="desk-setting">
				<h2 className="desk-subtitle">Gate details</h2>
				<p className="desk-hint">
					What the gates are filled in with. Kept in .env next to the app.
				</p>
				<div className="dl-tag-grid cfg-grid">{group('gate').map(field)}</div>
			</section>
			<section className="desk-setting">
				<h2 className="desk-subtitle">Other accounts</h2>
				<p className="desk-hint">
					Some gates ask you to follow on these. Leave them empty and the
					browser asks you instead.
				</p>
				<div className="dl-tag-grid cfg-grid">
					{group('handles').map(field)}
				</div>
			</section>
			<section className="desk-setting">
				<h2 className="desk-subtitle">Network</h2>
				<div className="dl-tag-grid cfg-grid">
					{group('network')
						.filter((f) => f.kind !== 'switch')
						.map(field)}
				</div>
				{group('network')
					.filter((f) => f.kind === 'switch')
					.map(field)}
			</section>
			<div className="cfg-actions">
				{commentShort && (
					<p className="cfg-note">Add a comment of at least 2 characters.</p>
				)}
				<SubmitButton
					doneLabel="Saved"
					disabled={!dirty || commentShort}
					onRun={save}
				>
					Save
				</SubmitButton>
			</div>
		</form>
	);
}

const PROVIDERS: { id: Provider; name: string; hint: string }[] = [
	{
		id: 'soundcloud',
		name: 'SoundCloud',
		hint: 'Gates follow, like and comment with this account. Search and Clean up use it too.',
	},
	{
		id: 'spotify',
		name: 'Spotify',
		hint: 'Only some gates ask for it.',
	},
];

/**
 * SoundCloud and Spotify sign-in, shared by Downloads and Settings. A sign-in
 * opens a browser window on this computer; this waits for it and says how it
 * went.
 */
function useAccounts() {
	const [logins, setLogins] = useState<Logins | null>(null);
	const [starting, setStarting] = useState<Provider | null>(null);
	const waiting = logins?.signingIn ?? starting;
	// Set while a sign-in is open, so its result is told once when it ends.
	const wasOpen = useRef(false);

	const load = useCallback(async (quiet = true) => {
		try {
			const next = await api<Logins>('/api/logins');
			setLogins(next);
			if (next.signingIn) wasOpen.current = true;
			else if (wasOpen.current) {
				wasOpen.current = false;
				const last = next.last;
				const name = last?.provider === 'spotify' ? 'Spotify' : 'SoundCloud';
				if (last?.ok) toast.success(`Signed in to ${name}`);
				else
					toast.error(`${name} sign-in did not finish`, {
						description: last?.message,
					});
			}
		} catch (error) {
			// The server may be restarting; the queue says so on its own.
			if (quiet) return;
			toast.error('Could not check the accounts', {
				description: errorText(error),
			});
		}
	}, []);

	// Poll while a sign-in window is open.
	useEffect(() => {
		if (!logins?.signingIn) return;
		const timer = window.setInterval(() => void load(), 1500);
		return () => window.clearInterval(timer);
	}, [logins?.signingIn, load]);

	const signIn = useCallback(
		async (provider: Provider) => {
			setStarting(provider);
			try {
				await postJson(`/api/logins/${provider}`, {});
				wasOpen.current = true;
			} catch (error) {
				toast.error('Could not start the sign-in', {
					description: errorText(error),
				});
			} finally {
				await load(false);
				setStarting(null);
			}
		},
		[load],
	);

	return { logins, waiting, load, signIn };
}

export type AccountsState = ReturnType<typeof useAccounts>;

function Accounts({ accounts }: { accounts: AccountsState }) {
	const { logins, waiting, signIn } = accounts;
	return (
		<>
			{PROVIDERS.map(({ id, name, hint }) => {
				const state = logins?.[id];
				const view = state ? loginView(state) : null;
				const open = waiting === id;
				return (
					<section key={id} className="desk-setting desk-switch-row">
						<div className="desk-switch-text">
							<h2 className="desk-subtitle desk-account">
								{name}
								<span
									className="desk-status"
									data-group={open ? 'active' : (view?.group ?? 'active')}
								>
									<ScrambleText
										text={
											open ? 'Waiting for you' : (view?.label ?? 'Checking')
										}
									/>
								</span>
							</h2>
							<p className="desk-hint">
								{open
									? 'Finish signing in in the browser window that opened. It closes by itself when you are done.'
									: hint}
							</p>
						</div>
						<button
							type="button"
							className={
								view?.group === 'done'
									? 'btn-secondary btn-small'
									: 'btn-primary btn-small'
							}
							disabled={!logins || waiting !== null}
							aria-busy={open}
							onClick={() => void signIn(id)}
						>
							<LogIn />
							{open ? 'Signing in' : (view?.action ?? 'Sign in')}
						</button>
					</section>
				);
			})}
			{logins?.warning && (
				<p className="desk-hint desk-account-warning">{logins.warning}</p>
			)}
		</>
	);
}

/** The app's version, its updates, and what changed. */
function Updates() {
	const [release, setRelease] = useState<AppRelease | null>(null);
	const [checking, setChecking] = useState(false);
	const update = useAppUpdates();

	const check = useCallback(async (refresh: boolean) => {
		setChecking(true);
		try {
			const next = await api<AppRelease>(
				refresh ? '/api/app-release?refresh=1' : '/api/app-release',
			);
			setRelease(next);
			if (refresh) await appUpdates()?.check();
		} catch (error) {
			toast.error('Could not look for updates', {
				description: errorText(error),
			});
		} finally {
			setChecking(false);
		}
	}, []);

	useEffect(() => {
		void check(false);
	}, [check]);

	const status = releaseStatus(release, update);
	const updates = appUpdates();
	const url = release?.url;
	const notes = release?.notes ?? [];
	const fresh = status.action === 'restart' || Boolean(release?.outdated);
	return (
		<>
			<section className="desk-setting desk-switch-row" id="updates">
				<div className="desk-switch-text">
					<h2 className="desk-subtitle desk-account">
						Updates
						<span
							className="desk-status"
							data-group={
								status.action === 'restart' || release?.outdated
									? 'active'
									: 'done'
							}
						>
							<ScrambleText text={status.label} />
						</span>
					</h2>
					<p className="desk-hint">{status.hint}</p>
					{update?.status === 'downloading' && (
						<div
							className="desk-update-meter"
							role="progressbar"
							aria-label="Update download"
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={update.percent}
						>
							<span style={{ width: `${update.percent}%` }} />
						</div>
					)}
				</div>
				{status.action === 'restart' && updates ? (
					<button
						type="button"
						className="btn-primary btn-small"
						onClick={() => void installUpdate(updates)}
					>
						<RotateCcw />
						Restart to update
					</button>
				) : status.action === 'download' && url ? (
					<button
						type="button"
						className="btn-primary btn-small"
						onClick={() => openRelease(url)}
					>
						<Download />
						Download {release?.latest}
					</button>
				) : status.action === 'check' ? (
					<button
						type="button"
						className="btn-secondary btn-small"
						disabled={checking}
						aria-busy={checking}
						onClick={() => void check(true)}
					>
						<RotateCcw />
						{checking ? 'Checking' : 'Check now'}
					</button>
				) : null}
			</section>
			{notes.length > 0 && (
				<section className="desk-setting desk-release-notes">
					<details open={fresh}>
						<summary className="desk-subtitle">
							{fresh ? "What's new" : `What's in ${release?.version}`}
						</summary>
						{notes.map((note) => (
							<ReleaseNotes key={note.tag} note={note} />
						))}
					</details>
				</section>
			)}
		</>
	);
}

/** Parsed notes never reorder, so their position is a stable key. */
function withKeys<T>(items: T[], prefix: string): { item: T; key: string }[] {
	return items.map((item, index) => ({ item, key: `${prefix}-${index}` }));
}

function NoteText({ inline }: { inline: NoteInline[] }) {
	return (
		<>
			{withKeys(inline, 'part').map(({ item: part, key }) => {
				if (part.kind === 'bold') return <strong key={key}>{part.text}</strong>;
				if (part.kind === 'code') return <code key={key}>{part.text}</code>;
				if (part.kind === 'link') {
					return (
						<a
							key={key}
							className="desk-note-text-link"
							href={part.href}
							target="_blank"
							rel="noreferrer"
						>
							{part.text}
						</a>
					);
				}
				return <span key={key}>{part.text}</span>;
			})}
		</>
	);
}

/** One release's notes, from GitHub's Markdown, as plain elements. */
function ReleaseNotes({ note }: { note: ReleaseNote }) {
	const blocks = parseNotes(note.body);
	const date = note.date
		? new Date(note.date).toLocaleDateString(undefined, {
				day: 'numeric',
				month: 'short',
				year: 'numeric',
			})
		: null;
	// Consecutive items share one list.
	const groups: (NoteBlock | NoteBlock[])[] = [];
	for (const block of blocks) {
		const last = groups.at(-1);
		if (block.kind === 'item' && Array.isArray(last)) last.push(block);
		else groups.push(block.kind === 'item' ? [block] : block);
	}
	return (
		<article className="desk-note">
			<h3 className="desk-note-title">
				{note.url ? (
					<a
						className="desk-note-link"
						href={note.url}
						target="_blank"
						rel="noreferrer"
					>
						{note.tag}
					</a>
				) : (
					note.tag
				)}
				{date && <span className="desk-note-date">{date}</span>}
			</h3>
			{blocks.length === 0 && <p className="desk-hint">No notes.</p>}
			{withKeys(groups, note.tag).map(({ item: group, key }) => {
				if (Array.isArray(group)) {
					return (
						<ul key={key}>
							{withKeys(group, key).map(({ item, key: itemKey }) => (
								<li key={itemKey}>
									<NoteText inline={item.inline} />
								</li>
							))}
						</ul>
					);
				}
				if (group.kind === 'heading') {
					return (
						<h4 key={key}>
							<NoteText inline={group.inline} />
						</h4>
					);
				}
				return (
					<p key={key}>
						<NoteText inline={group.inline} />
					</p>
				);
			})}
		</article>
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
	onGoToDownloads,
}: {
	onGoToDownloads: () => void;
	onDownloadAgain: (link: string) => Promise<void>;
}) {
	const panel = useRef<HTMLElement>(null);
	useStaggerIn(panel);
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
		<section ref={panel} className="desk-panel">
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

			{entries && entries.length > 0 && (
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
											HISTORY_STATUSES.find((o) => o.value === value)?.label ??
											''
										).toLowerCase();
							return (
								<>
									<b>{n}</b> {noun}
								</>
							);
						}}
					/>
				</div>
			)}

			{entries === null ? (
				<p className="desk-card desk-empty">Loading</p>
			) : entries.length === 0 ? (
				<div className="desk-card desk-empty">
					<p>
						Nothing here yet. Downloads are listed once they finish, saved or
						not.
					</p>
					<button
						type="button"
						className="btn-primary btn-small"
						onClick={onGoToDownloads}
					>
						<Download />
						Go to Downloads
					</button>
				</div>
			) : shown.length === 0 ? (
				<div className="desk-card desk-empty">
					<p>No downloads match.</p>
					<button
						type="button"
						className="btn-secondary btn-small"
						onClick={() => {
							setQuery('');
							setStatus('all');
						}}
					>
						Show all
					</button>
				</div>
			) : (
				groupByDay(shown).map(({ day, entries: finished }) => (
					<section key={day} className="desk-day" aria-label={day}>
						<h2 className="desk-day-title">{day}</h2>
						<ol className="desk-card desk-list">
							{finished.map((entry) => (
								<HistoryRow
									key={entry.id}
									entry={entry}
									onDownloadAgain={onDownloadAgain}
									onRemove={() => void remove(entry.id)}
								/>
							))}
						</ol>
					</section>
				))
			)}
		</section>
	);
}

function HistoryRow({
	entry,
	onDownloadAgain,
	onRemove,
}: {
	entry: HistoryEntry;
	onDownloadAgain: (link: string) => Promise<void>;
	onRemove: () => void;
}) {
	const [group, label] = (
		{
			ready: ['done', 'Saved'],
			error: ['failed', 'Failed'],
			cancelled: ['idle', 'Cancelled'],
		} as const
	)[entry.status];
	const detail = entry.status === 'error' ? entry.error : entry.filename;
	const saved = entry.status === 'ready' && entry.filename;
	const action = saved ? 'Show in folder' : 'Try again';
	return (
		<li className="desk-row" data-group={group}>
			<Artwork url={entry.artworkUrl} />
			<div className="desk-row-main">
				<p className="desk-row-title">
					<a href={entry.soundcloudUrl} target="_blank" rel="noreferrer">
						{entry.title ?? entry.soundcloudUrl}
					</a>
				</p>
				<p className="desk-row-sub">
					{entry.artist && <span>{entry.artist}</span>}
					<span className="desk-status" data-group={group}>
						{label}
					</span>
					{detail && (
						<span className="desk-row-detail" title={detail}>
							{detail}
						</span>
					)}
				</p>
			</div>
			<span className="desk-duration">{formatTime(entry.finishedAt)}</span>
			<div className="desk-row-actions">
				<button
					type="button"
					className="btn-text btn-small desk-row-action"
					aria-label={action}
					title={action}
					onClick={() =>
						void (saved
							? revealInFolder(entry.filename, entry.libraryDir)
							: onDownloadAgain(entry.soundcloudUrl))
					}
				>
					{saved ? <FolderOpen /> : <RotateCcw />}
					<span>{action}</span>
				</button>
				<CopyButton
					iconOnly
					text={entry.soundcloudUrl}
					label="Copy link"
					copiedLabel="Copied"
					ariaLabel={`Copy the SoundCloud link of ${entry.title ?? 'this track'}`}
				/>
				<button
					type="button"
					className="btn-icon"
					aria-label="Remove from history"
					title="Remove from history"
					onClick={onRemove}
				>
					<X />
				</button>
			</div>
		</li>
	);
}

const SETTINGS_SECTIONS = [
	{ id: 'library', label: 'Library' },
	{ id: 'downloading', label: 'Downloading' },
	{ id: 'accounts', label: 'Accounts' },
	{ id: 'gate-details', label: 'Gate details' },
	{ id: 'app-updates', label: 'Updates' },
];

/** Jumps between the settings' cards, and marks the one being read. */
function SettingsNav() {
	const [current, setCurrent] = useState('library');
	useEffect(() => {
		const update = () => {
			const atEnd =
				window.scrollY > 0 &&
				window.innerHeight + window.scrollY >=
					document.documentElement.scrollHeight - 2;
			const passed = SETTINGS_SECTIONS.filter(({ id }) => {
				const top = document.getElementById(id)?.getBoundingClientRect().top;
				return top !== undefined && top <= 160;
			});
			const next = atEnd ? SETTINGS_SECTIONS.at(-1) : passed.at(-1);
			setCurrent(next?.id ?? 'library');
		};
		window.addEventListener('scroll', update, { passive: true });
		return () => window.removeEventListener('scroll', update);
	}, []);
	return (
		<nav className="desk-settings-nav" aria-label="Settings sections">
			{SETTINGS_SECTIONS.map(({ id, label }) => (
				<a
					key={id}
					href={`#${id}`}
					aria-current={current === id ? 'true' : undefined}
				>
					{label}
				</a>
			))}
		</nav>
	);
}

function SettingsPanel({
	browserModes,
	format,
	setFormat,
	browserMode,
	setBrowserMode,
	reviewTags,
	setReviewTags,
	offerCleanup,
	setOfferCleanup,
	accounts,
	onSetupChanged,
	onRunSetup,
}: {
	browserModes: string[];
	accounts: AccountsState;
	onSetupChanged: () => void;
	onRunSetup: () => void;
	format: Format;
	setFormat: (value: Format) => void;
	browserMode: string;
	setBrowserMode: (value: string) => void;
	reviewTags: boolean;
	setReviewTags: (on: boolean) => void;
	offerCleanup: boolean;
	setOfferCleanup: (on: boolean) => void;
}) {
	const panel = useRef<HTMLElement>(null);
	useStaggerIn(panel);
	const [libraryDir, setLibraryDir] = useState('');
	const [savedDir, setSavedDir] = useState<string | null>(null);
	const [bitrate, setBitrate] = useState<number | null>(null);
	const [keepHistory, setKeepHistory] = useState<boolean | null>(null);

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
		<div className="desk-settings-layout">
			<SettingsNav />
			<section ref={panel} className="desk-panel desk-settings">
				<PanelHeader title="Settings">
					<button
						type="button"
						className="btn-text btn-small"
						onClick={onRunSetup}
					>
						Run setup again
					</button>
				</PanelHeader>

				<div className="desk-card desk-settings-card" id="library">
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
						<h2 className="desk-subtitle desk-setting-value">
							MP3 and AAC bitrate
							{bitrate !== null && <span>{bitrate} kbps</span>}
						</h2>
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

				<div className="desk-card desk-settings-card" id="downloading">
					{browserModes.length > 1 && (
						<section className="desk-setting">
							<h2 className="desk-subtitle">Browser while downloading</h2>
							<p className="desk-hint">
								Hidden (headless) runs gates in the background. Visible opens
								the browser so you can watch a gate and step in; some gates only
								work this way. A download that fails hidden can be tried again
								visible.
							</p>
							<SegmentedControl
								label="Browser while downloading"
								value={browserMode}
								onChange={setBrowserMode}
								options={browserModes.map((mode) => ({
									value: mode,
									label: BROWSER_MODE_LABELS[mode] ?? mode,
								}))}
							/>
						</section>
					)}

					<section className="desk-setting desk-switch-row">
						<div className="desk-switch-text">
							<label className="desk-subtitle" htmlFor="review-tags">
								Check tags before saving
							</label>
							<p className="desk-hint">
								Each download waits in Downloads so you can fix its title,
								artist, album and genre. Promo text like [FREE DL] is cleaned up
								first.
							</p>
						</div>
						<ToggleSwitch
							id="review-tags"
							checked={reviewTags}
							onChange={setReviewTags}
						/>
					</section>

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

				<div className="desk-card desk-settings-card" id="accounts">
					<Accounts accounts={accounts} />
					<section className="desk-setting desk-switch-row">
						<div className="desk-switch-text">
							<label className="desk-subtitle" htmlFor="offer-cleanup">
								Offer to clean up each track
							</label>
							<p className="desk-hint">
								When a download finishes, the island asks whether to undo the
								follow, like, repost and comment its gate made.
							</p>
						</div>
						<ToggleSwitch
							id="offer-cleanup"
							checked={offerCleanup}
							onChange={setOfferCleanup}
						/>
					</section>
					<section className="desk-setting desk-switch-row">
						<div className="desk-switch-text">
							<h2 className="desk-subtitle">Clean up SoundCloud</h2>
							<p className="desk-hint">{CLEANUP_SOUNDCLOUD_DESCRIPTION}</p>
						</div>
						<HoldButton
							icon={<BrushCleaning className="hold-ic" aria-hidden="true" />}
							doneLabel="Cleanup started"
							onConfirm={() => void cleanUpSoundcloudAccount()}
						>
							Hold to clean up
						</HoldButton>
					</section>
				</div>

				<div id="gate-details">
					<GateDetails onSaved={onSetupChanged} />
				</div>

				<div className="desk-card desk-settings-card" id="app-updates">
					<Updates />
				</div>
			</section>
		</div>
	);
}
