import { useEffect, useRef } from 'react';
import { clamp, rubber, S, SPRINGS, settle, step, tune } from './springs';
import { useMotion } from './useMotion';

/**
 * Rubber dock, after DesignBookmark's (MIT), used as a segmented picker. The
 * pill's two edges are separate springs: the leading edge is stiff (640/38),
 * the trailing edge lazy (150/16), so moving between options stretches the
 * pill like rubber; dragging uses 1100/56 and 320/26, and the picked label
 * pops (520/16). A copy of the labels in the pill's colour is clipped to the
 * pill, so text inverts exactly where it is.
 */

type Option<V extends string> = { value: V; label: string };

type Props<V extends string> = {
	label: string;
	options: Option<V>[];
	value: V;
	onChange: (value: V) => void;
	/** Width of one option in px. */
	itemWidth?: number;
};

const TAB_H = 40;
const GAP = 4;

export function RubberDock<V extends string>({
	label,
	options,
	value,
	onChange,
	itemWidth = 96,
}: Props<V>) {
	const TAB = itemWidth;
	const N = options.length;
	const TW = N * TAB + (N - 1) * GAP;
	const cx = (i: number) => TAB / 2 + i * (TAB + GAP);
	const active = Math.max(
		0,
		options.findIndex((o) => o.value === value),
	);

	const tabs = useRef<HTMLDivElement>(null);
	const ind = useRef<HTMLDivElement>(null);
	const top = useRef<HTMLDivElement>(null);
	const base = useRef<HTMLDivElement>(null);
	const st = useRef({
		L: S(cx(active) - TAB / 2),
		R: S(cx(active) + TAB / 2),
		nudge: S(0, 300, 18),
		pops: options.map(() => S(1, ...SPRINGS.dockPop)),
		current: active,
		drag: null as null | {
			id: number;
			x0: number;
			last: number;
			live: boolean;
			dir: number;
		},
		suppressClick: false,
	});

	const poke = useMotion(
		(dt) => {
			const s = st.current;
			for (const sp of [s.L, s.R, s.nudge, ...s.pops]) step(sp, dt);
		},
		() => {
			const s = st.current;
			if (!ind.current || !top.current || !tabs.current) return true;
			let l = s.L.x;
			let r = s.R.x;
			if (r < l) [l, r] = [r, l];
			const iw = Math.max(r - l, 24);
			// Area preserving: a long pill gets thinner.
			const ih = TAB_H * clamp(1 / Math.sqrt(iw / TAB), 0.66, 1.1);
			const y = (TAB_H - ih) / 2;
			ind.current.style.width = `${iw}px`;
			ind.current.style.height = `${ih}px`;
			ind.current.style.borderRadius = `${ih / 2}px`;
			ind.current.style.transform = `translate3d(${l}px,${y}px,0)`;
			top.current.style.clipPath = `inset(${y}px ${TW - l - iw}px ${TAB_H - y - ih}px ${l}px round ${ih / 2}px)`;
			tabs.current.style.transform = `translateX(${s.nudge.x}px)`;
			const baseItems = base.current ? [...base.current.children] : [];
			const topItems = [...top.current.children];
			s.pops.forEach((p, i) => {
				const t = `scale(${p.x})`;
				const a = baseItems[i]?.firstElementChild as HTMLElement | null;
				const b = topItems[i]?.firstElementChild as HTMLElement | null;
				if (a) a.style.transform = t;
				if (b) b.style.transform = t;
			});
			return [s.L, s.R, s.nudge, ...s.pops]
				.map((sp) => settle(sp))
				.every(Boolean);
		},
	);

	const moveTo = (center: number, dir: number, drag = false) => {
		const s = st.current;
		const lead = drag ? SPRINGS.dockDragLead : SPRINGS.dockLead;
		const trail = drag ? SPRINGS.dockDragTrail : SPRINGS.dockTrail;
		if (dir === 0) {
			tune(s.L, 600, 44);
			tune(s.R, 600, 44);
		} else {
			const [l, r] = dir > 0 ? [trail, lead] : [lead, trail];
			tune(s.L, l[0], l[1]);
			tune(s.R, r[0], r[1]);
		}
		s.L.t = center - TAB / 2;
		s.R.t = center + TAB / 2;
		poke();
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: follows the picked value.
	useEffect(() => {
		const s = st.current;
		if (s.current === active) return;
		const dir = Math.sign(cx(active) - (s.L.x + s.R.x) / 2);
		s.current = active;
		const pop = s.pops[active];
		if (pop) pop.v -= 3.2;
		moveTo(cx(active), dir);
	}, [active]);

	const pick = (i: number) => {
		const option = options[clamp(i, 0, N - 1)];
		if (option && option.value !== value) onChange(option.value);
	};

	const localX = (e: React.PointerEvent) => {
		const r = tabs.current?.getBoundingClientRect();
		return r ? e.clientX - r.left - st.current.nudge.x : 0;
	};

	return (
		<div className="dock" style={{ width: TW + 12 }}>
			<div
				ref={tabs}
				className="dock-tabs"
				style={{ width: TW }}
				onPointerDown={(e) => {
					st.current.drag = {
						id: e.pointerId,
						x0: e.clientX,
						last: localX(e),
						live: false,
						dir: 0,
					};
				}}
				onPointerMove={(e) => {
					const s = st.current;
					const d = s.drag;
					if (!d || e.pointerId !== d.id) return;
					if (!d.live && Math.abs(e.clientX - d.x0) > 4) {
						d.live = true;
						e.currentTarget.setPointerCapture(e.pointerId);
						e.currentTarget.dataset.dragging = '';
					}
					if (!d.live) return;
					const raw = localX(e);
					const delta = raw - d.last;
					d.last = raw;
					if (Math.abs(delta) > 0.5) d.dir = Math.sign(delta);
					const c = rubber(raw, cx(0), cx(N - 1), 46);
					moveTo(c, d.dir, true);
					s.nudge.t = (c - clamp(c, cx(0), cx(N - 1))) * 0.35;
				}}
				onPointerUp={(e) => {
					const s = st.current;
					const d = s.drag;
					s.drag = null;
					if (!d?.live) return;
					delete e.currentTarget.dataset.dragging;
					s.nudge.t = 0;
					const c = (s.L.t + s.R.t) / 2;
					const i = clamp(
						Math.round((c - cx(0)) / (TAB + GAP) + d.dir * 0.18),
						0,
						N - 1,
					);
					s.suppressClick = true;
					setTimeout(() => {
						s.suppressClick = false;
					}, 0);
					if (i === s.current) moveTo(cx(i), d.dir || 0);
					else pick(i);
				}}
			>
				<div
					ref={base}
					className="dock-icons"
					role="radiogroup"
					aria-label={label}
				>
					{options.map((o, i) => (
						// biome-ignore lint/a11y/useSemanticElements: a draggable pill; native radios cannot be styled this way
						<button
							key={o.value}
							type="button"
							role="radio"
							aria-checked={i === active}
							tabIndex={i === active ? 0 : -1}
							style={{ width: TAB }}
							onClick={() => {
								if (!st.current.suppressClick) pick(i);
							}}
							onKeyDown={(e) => {
								const next =
									e.key === 'ArrowRight' || e.key === 'ArrowDown'
										? i + 1
										: e.key === 'ArrowLeft' || e.key === 'ArrowUp'
											? i - 1
											: null;
								if (next === null) return;
								e.preventDefault();
								pick(next);
								const sib = base.current?.children[clamp(next, 0, N - 1)];
								if (sib instanceof HTMLElement) sib.focus();
							}}
						>
							<span>{o.label}</span>
						</button>
					))}
				</div>
				<div ref={ind} className="dock-indicator" />
				<div ref={top} className="dock-icons dock-top" aria-hidden="true">
					{options.map((o) => (
						<div key={o.value} style={{ width: TAB }}>
							<span>{o.label}</span>
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
