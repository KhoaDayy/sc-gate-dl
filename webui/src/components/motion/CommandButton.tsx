import { Search } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clamp, prefersReducedMotion, S, step, tune } from './springs';
import { useMotion } from './useMotion';

/**
 * Command button, after DesignBookmark's (MIT). A quiet button that carries
 * its keyboard shortcut. Click it or press the keys anywhere and the pill
 * stretches open into a search field, keys lighting as they go down. Esc, a
 * click outside, or leaving the field empty folds it back.
 *
 * The original uses `motion`; this keeps its springs on the shared engine:
 * press `{stiffness 520, damping 34, mass .6}` and open
 * `{stiffness 300, damping 34 - bounce/100 * 20}`.
 */

type Modifier = 'mod' | 'ctrl' | 'alt' | 'shift';
const MODIFIERS: Modifier[] = ['mod', 'ctrl', 'alt', 'shift'];
const MAC: Record<Modifier, string> = {
	mod: '⌘',
	ctrl: '⌃',
	alt: '⌥',
	shift: '⇧',
};
const PC: Record<Modifier, string> = {
	mod: 'Ctrl',
	ctrl: 'Ctrl',
	alt: 'Alt',
	shift: 'Shift',
};

// Mass .6 folded into stiffness and damping (the engine uses mass 1).
const PRESS = [520 / 0.6, 34 / 0.6] as const;
const openSpring = (bounce: number) =>
	[300, 34 - (clamp(bounce, 0, 100) / 100) * 20] as const;

export function parseShortcut(shortcut: string) {
	const parts = shortcut
		.toLowerCase()
		.split('+')
		.map((p) => p.trim())
		.filter(Boolean);
	const modifiers = parts.filter((p): p is Modifier =>
		MODIFIERS.includes(p as Modifier),
	);
	const key = parts.find((p) => !MODIFIERS.includes(p as Modifier)) ?? 'k';
	return { modifiers, key };
}

// By physical key too: Option on a Mac changes event.key (Option+K types "˚").
const isKey = (e: KeyboardEvent, key: string) =>
	e.key.toLowerCase() === key ||
	e.code === `Key${key.toUpperCase()}` ||
	e.code === `Digit${key}`;

function readIsMac() {
	const nav = navigator as Navigator & {
		userAgentData?: { platform?: string };
	};
	return /mac|iphone|ipad|ipod/i.test(
		nav.userAgentData?.platform ?? navigator.platform,
	);
}

function isDown(m: Modifier, e: KeyboardEvent, mac: boolean) {
	if (m === 'mod') return mac ? e.metaKey : e.ctrlKey;
	if (m === 'ctrl') return e.ctrlKey;
	if (m === 'alt') return e.altKey;
	return e.shiftKey;
}

const typing = (t: EventTarget | null) =>
	t instanceof HTMLElement &&
	(t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

function Key({ label, on = false }: { label: string; on?: boolean }) {
	return (
		<kbd className="cmd-key" data-on={on || undefined}>
			{label}
		</kbd>
	);
}

type Props = {
	label?: string;
	/** `+`-joined: `mod` (⌘ on Mac, Ctrl elsewhere), `ctrl`, `alt`, `shift`, one key. */
	shortcut?: string;
	placeholder?: string;
	/** Called with the text when Enter is pressed in the open field. */
	onSearch?: (query: string) => void;
	/** Width of the open field, in px. */
	width?: number;
	/** How springy the open is, 0 to 100. */
	bounce?: number;
	/** Only the search icon while closed (a collapsed sidebar). */
	compact?: boolean;
	/** As wide as its parent, closed and open, instead of [width]. */
	fill?: boolean;
	/** Told when the field opens or folds back. */
	onOpenChange?: (open: boolean) => void;
	/** While [compact], a click calls this instead of opening the field. */
	onCompactClick?: () => void;
};

export function CommandButton({
	label = 'Search',
	shortcut = 'mod+k',
	placeholder = 'Search SoundCloud',
	onSearch,
	width = 300,
	bounce = 30,
	compact = false,
	fill = false,
	onOpenChange,
	onCompactClick,
}: Props) {
	const root = useRef<HTMLDivElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const [mac] = useState(readIsMac);
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState('');
	const [held, setHeld] = useState<{ mods: Modifier[]; key: boolean }>({
		mods: [],
		key: false,
	});
	const springs = useRef({ P: S(1, ...PRESS), W: S(0, ...openSpring(bounce)) });

	const poke = useMotion(
		(dt) => {
			step(springs.current.P, dt);
			step(springs.current.W, dt);
		},
		() => {
			const { P, W } = springs.current;
			const el = root.current;
			if (!el) return true;
			if (W.x > 0) el.style.width = `${W.x.toFixed(2)}px`;
			el.style.transform = `scale(${P.x.toFixed(4)})`;
			const rest =
				Math.abs(P.x - P.t) < 1e-3 &&
				Math.abs(P.v) < 1e-3 &&
				Math.abs(W.x - W.t) < 0.05 &&
				Math.abs(W.v) < 0.05;
			if (rest) {
				P.x = P.t;
				W.x = W.t;
				P.v = W.v = 0;
			}
			return rest;
		},
	);

	const press = (down: boolean) => {
		springs.current.P.t = down && !prefersReducedMotion() ? 0.97 : 1;
		poke();
	};

	const { modifiers, key } = parseShortcut(shortcut);
	const live = useRef({ modifiers, key, open });
	useLayoutEffect(() => {
		live.current = { modifiers, key, open };
	});

	// Filling, the width follows the parent (a sidebar folding or opening);
	// otherwise the closed width follows the button's own content.
	const target = () => {
		if (fill) return root.current?.parentElement?.clientWidth ?? width;
		return open ? width : (button.current?.scrollWidth ?? 40);
	};
	// biome-ignore lint/correctness/useExhaustiveDependencies: target reads the latest props.
	useLayoutEffect(() => {
		const W = springs.current.W;
		tune(W, ...openSpring(bounce));
		W.t = target();
		if (W.x === 0) W.x = W.t;
		poke();
	}, [open, width, bounce, fill, poke]);

	useLayoutEffect(() => {
		if (open && !fill) return;
		springs.current.W.t = target();
		poke();
	});

	// A filling bar keeps up with its parent; it follows the sidebar's own
	// spring, so it is set at once rather than chasing it.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when fill changes.
	useEffect(() => {
		const parent = root.current?.parentElement;
		if (!fill || !parent) return;
		const ro = new ResizeObserver(() => {
			const W = springs.current.W;
			W.t = W.x = parent.clientWidth;
			W.v = 0;
			poke();
		});
		ro.observe(parent);
		return () => ro.disconnect();
	}, [fill]);

	const told = useRef(open);
	useEffect(() => {
		if (told.current === open) return;
		told.current = open;
		onOpenChange?.(open);
	}, [open, onOpenChange]);

	useEffect(() => {
		if (open) input.current?.focus({ preventScroll: true });
	}, [open]);

	const close = () => {
		if (!live.current.open) return;
		setOpen(false);
		setQuery('');
		input.current?.blur();
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: listeners read `live`, so they mount once.
	useEffect(() => {
		const sync = (e: KeyboardEvent, down: boolean) => {
			const { modifiers, key } = live.current;
			const next = {
				mods: modifiers.filter((m) => isDown(m, e, mac)),
				key: down && isKey(e, key),
			};
			setHeld((cur) =>
				cur.key === next.key && cur.mods.join() === next.mods.join()
					? cur
					: next,
			);
			press(next.key || next.mods.length > 0);
		};
		const onDown = (e: KeyboardEvent) => {
			const { modifiers, key, open } = live.current;
			if (open) return;
			if (!modifiers.some((m) => m !== 'shift') && typing(e.target)) return;
			sync(e, true);
			if (
				!e.repeat &&
				modifiers.every((m) => isDown(m, e, mac)) &&
				isKey(e, key)
			) {
				e.preventDefault();
				setOpen(true);
			}
		};
		const onUp = (e: KeyboardEvent) => sync(e, false);
		const release = () => {
			setHeld({ mods: [], key: false });
			press(false);
		};
		window.addEventListener('keydown', onDown);
		window.addEventListener('keyup', onUp);
		window.addEventListener('blur', release);
		return () => {
			window.removeEventListener('keydown', onDown);
			window.removeEventListener('keyup', onUp);
			window.removeEventListener('blur', release);
		};
	}, [mac]);

	// A click outside folds it back.
	// biome-ignore lint/correctness/useExhaustiveDependencies: close reads `live`.
	useEffect(() => {
		if (!open) return;
		const away = (e: PointerEvent) => {
			if (!root.current?.contains(e.target as Node)) close();
		};
		document.addEventListener('pointerdown', away);
		return () => document.removeEventListener('pointerdown', away);
	}, [open]);

	const labels = mac ? MAC : PC;
	const keyLabel = key.length === 1 ? key.toUpperCase() : key;

	return (
		<div
			ref={root}
			className="cmd"
			data-open={open || undefined}
			data-fill={fill || undefined}
			onPointerDown={() => !open && press(true)}
			onPointerUp={() => press(false)}
			onPointerLeave={() => press(false)}
		>
			{open ? (
				<div className="cmd-field cmd-swap">
					<Search aria-hidden="true" />
					<input
						ref={input}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === 'Escape') close();
							if (e.key === 'Enter' && query.trim()) {
								onSearch?.(query.trim());
								close();
							}
						}}
						onBlur={() => !query && close()}
						placeholder={placeholder}
						aria-label={placeholder}
					/>
					<Key label="Esc" />
				</div>
			) : (
				<button
					ref={button}
					type="button"
					className="cmd-button cmd-swap"
					aria-label={compact ? label : undefined}
					title={
						compact
							? `${label} (${[...modifiers.map((m) => labels[m]), keyLabel].join('+')})`
							: undefined
					}
					aria-keyshortcuts={[
						...modifiers.map((m) =>
							m === 'mod'
								? mac
									? 'Meta'
									: 'Control'
								: m.charAt(0).toUpperCase() + m.slice(1),
						),
						key.toUpperCase(),
					].join('+')}
					aria-expanded={false}
					onClick={() => {
						if (compact && onCompactClick) onCompactClick();
						else setOpen(true);
					}}
				>
					<Search aria-hidden="true" />
					{!compact && (
						<>
							<span className="cmd-label">{label}</span>
							<span aria-hidden="true" className="cmd-keys">
								{modifiers.map((m) => (
									<Key key={m} label={labels[m]} on={held.mods.includes(m)} />
								))}
								<Key label={keyLabel} on={held.key} />
							</span>
						</>
					)}
				</button>
			)}
		</div>
	);
}
