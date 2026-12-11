import { useCallback, useEffect, useId, useLayoutEffect, useRef } from 'react';
import {
	after,
	cancel,
	clamp,
	prefersReducedMotion,
	S,
	SPRINGS,
	type Spring,
	step,
	tune,
} from './springs';
import { useMotion } from './useMotion';

const ROLL = SPRINGS.settle;
const STAGGER_MS = 70;
const mod = (n: number, m: number) => ((n % m) + m) % m;

interface Column {
	c: number;
	p: number;
	s: Spring;
	w: Spring;
	timer: ReturnType<typeof after> | null;
	blur: number;
}

/**
 * A number whose digit columns roll on their own springs (280/22), so a carry
 * ripples left one column at a time (70 ms each). Digits sit on a shallow
 * drum with motion blur from their own speed, and leading columns grow in and
 * fold away (380/22). Rebuilt from DesignBookmark's Motion Studies
 * "Odometer" (MIT).
 */
export function Odometer({
	value,
	digits = 3,
	className = '',
}: {
	value: number;
	digits?: number;
	className?: string;
}) {
	const uid = useId().replace(/:/g, '');
	const max = 10 ** digits - 1;
	const probe = useRef<HTMLSpanElement>(null);
	const colEls = useRef<(HTMLSpanElement | null)[]>([]);
	const nodeEls = useRef<(HTMLSpanElement | null)[][]>([]);
	const blurEls = useRef<(SVGFEGaussianBlurElement | null)[]>([]);
	const size = useRef({ H: 0, DW: 0, R: 1 });
	const cols = useRef<Column[]>([]);
	if (cols.current.length !== digits) {
		cols.current = Array.from({ length: digits }, (_, c) => {
			const s = S(0);
			tune(s, ...ROLL);
			const w = S(c === 0 ? 1 : 0);
			tune(w, ...SPRINGS.countWidth);
			return { c, p: 10 ** c, s, w, timer: null, blur: 0 };
		});
	}
	const shown = useRef<number | null>(null);

	const measure = useCallback(() => {
		const r = probe.current?.getBoundingClientRect();
		if (!r) return;
		size.current = { H: r.height, DW: r.width, R: r.height * 0.9 };
	}, []);

	const poke = useMotion(
		(dt) => {
			for (const col of cols.current) {
				step(col.s, dt);
				step(col.w, dt);
			}
		},
		() => {
			const { H, DW, R } = size.current;
			const reduce = prefersReducedMotion();
			let rest = true;
			for (const col of cols.current) {
				const { s, c } = col;
				const x = s.x;
				const base = Math.floor(x);
				(nodeEls.current[c] ?? []).forEach((n, k) => {
					if (!n) return;
					const i = base - 1 + k;
					// No leading zeros, nothing past the ends.
					const blank = i < 0 || i * col.p > max || (c > 0 && i === 0);
					const txt = blank ? '' : String(mod(i, 10));
					if (n.textContent !== txt) n.textContent = txt;
					const a = clamp(((i - x) * H) / R, -1.5, 1.5);
					const cs = Math.cos(a);
					n.style.transform = `translate3d(-50%,${(R * Math.sin(a)).toFixed(2)}px,0) scaleY(${cs.toFixed(3)})`;
					n.style.opacity = (cs * cs * cs).toFixed(3);
				});
				const el = colEls.current[c];
				if (el) {
					const w = Math.max(0, col.w.x);
					const wc = Math.min(w, 1);
					el.style.width = `${(w * DW).toFixed(2)}px`;
					el.style.opacity = String(clamp(w * 1.5 - 0.2, 0, 1));
					const px = Math.abs(s.v) * H; // speed in px/s
					const b = reduce
						? 0
						: Math.round(Math.min(px * 0.0032, H * 0.16) * 4) / 4;
					if (b !== col.blur) {
						col.blur = b;
						const g = blurEls.current[c];
						if (b < 0.25 || !g) el.style.filter = 'none';
						else {
							g.setAttribute('stdDeviation', `0 ${b}`);
							el.style.filter = `url(#${uid}-${c})`;
						}
					}
					el.style.transform = `scale(${(0.45 + 0.55 * wc).toFixed(3)},${(1 + Math.min(px * 0.00005, 0.16)).toFixed(3)})`;
				}
				const settled =
					Math.abs(s.x - s.t) < 0.001 &&
					Math.abs(s.v) < 0.001 &&
					Math.abs(col.w.x - col.w.t) < 0.001 &&
					Math.abs(col.w.v) < 0.001;
				if (settled) {
					s.x = s.t;
					s.v = 0;
					col.w.x = col.w.t;
					col.w.v = 0;
				}
				rest = rest && settled && !col.timer;
			}
			return rest;
		},
	);

	useLayoutEffect(() => {
		const v = clamp(Math.round(value), 0, max);
		const instant = shown.current === null;
		if (instant) measure();
		if (shown.current === v) return;
		shown.current = v;
		const target = (col: Column) => {
			col.timer = null;
			const t = Math.floor(v / col.p);
			const s = col.s;
			if (instant) {
				s.x = s.t = t;
				s.v = 0;
			} else {
				// A big jump spins two turns at most: shift by whole turns.
				const d = t - s.x;
				if (Math.abs(d) > 25 && (col.c === 0 || s.x >= 1))
					s.x += Math.trunc((d - Math.sign(d) * 15) / 10) * 10;
				s.t = t;
			}
			col.w.t = col.c === 0 || t > 0 ? 1 : 0;
			if (instant) {
				col.w.x = col.w.t;
				col.w.v = 0;
			}
		};
		for (const col of cols.current) {
			if (instant || col.c === 0) {
				cancel(col.timer);
				target(col);
			} else if (!col.timer)
				// The carry ripples left. A pending column reads the latest value.
				col.timer = after((col.c * STAGGER_MS) / 1000, () => {
					target(col);
					poke();
				});
		}
		poke();
	}, [value, max, poke, measure]);

	useEffect(() => {
		void document.fonts?.ready.then(() => {
			measure();
			poke();
		});
		const all = cols.current;
		return () => {
			for (const col of all) cancel(col.timer);
		};
	}, [poke, measure]);

	// Highest column first, as the number reads.
	const order = Array.from({ length: digits }, (_, i) => digits - 1 - i);
	return (
		<span
			className={`odo ${className}`}
			role="img"
			aria-label={String(clamp(Math.round(value), 0, max))}
		>
			<svg className="odo-defs" width="0" height="0" aria-hidden="true">
				<defs>
					{order.map((c) => (
						<filter
							key={c}
							id={`${uid}-${c}`}
							x="-20%"
							y="-60%"
							width="140%"
							height="220%"
						>
							<feGaussianBlur
								ref={(el) => {
									blurEls.current[c] = el;
								}}
								stdDeviation="0 0"
							/>
						</filter>
					))}
				</defs>
			</svg>
			<span ref={probe} className="odo-probe" aria-hidden="true">
				0
			</span>
			{order.map((c) => (
				<span
					key={c}
					className="odo-col"
					aria-hidden="true"
					ref={(el) => {
						colEls.current[c] = el;
					}}
				>
					{[0, 1, 2, 3].map((k) => (
						<span
							key={k}
							className="odo-dg"
							ref={(el) => {
								const row = nodeEls.current[c] ?? [];
								row[k] = el;
								nodeEls.current[c] = row;
							}}
						/>
					))}
				</span>
			))}
		</span>
	);
}
