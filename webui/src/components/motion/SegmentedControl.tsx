import type { ReactNode } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { after, cancel, clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

export interface SegmentOption<T extends string> {
	value: T;
	label: string;
}

/**
 * A segmented control. The highlight rides one spring (300/20) and its speed
 * squashes it, wider and a touch shorter; the caption under it blurs out and
 * the new one rises in (300/26). Rebuilt from DesignBookmark's Motion
 * Studies "Segmented control" (MIT).
 */
export function SegmentedControl<T extends string>({
	label,
	options,
	value,
	onChange,
	caption,
}: {
	label: string;
	options: SegmentOption<T>[];
	value: T;
	onChange: (value: T) => void;
	/** Shown under the control for the picked value. */
	caption?: (value: T) => ReactNode;
}) {
	const hl = useRef<HTMLSpanElement>(null);
	const cap = useRef<HTMLSpanElement>(null);
	const btns = useRef<(HTMLButtonElement | null)[]>([]);
	const st = useRef({
		X: S(0, 300, 20),
		C: S(1, 300, 26),
		cur: -1,
		swap: null as ReturnType<typeof after> | null,
	});
	// The caption on show lags the value by the blur-out.
	const [shown, setShown] = useState(value);

	const index = Math.max(
		0,
		options.findIndex((o) => o.value === value),
	);

	const poke = useMotion(
		(dt) => {
			const s = st.current;
			const el = btns.current[s.cur];
			if (el) s.X.t = el.offsetLeft;
			step(s.X, dt);
			step(s.C, dt);
		},
		() => {
			const s = st.current;
			const el = btns.current[s.cur];
			if (hl.current && el) {
				const sp = clamp(Math.abs(s.X.v) / 1400, 0, 0.22);
				hl.current.style.width = `${el.offsetWidth}px`;
				hl.current.style.transform = `translateX(${s.X.x.toFixed(2)}px) scale(${(1 + sp).toFixed(4)},${(1 - sp * 0.5).toFixed(4)})`;
			}
			if (cap.current) {
				const c = s.C.x;
				const k = clamp(c, 0, 1);
				cap.current.style.opacity = k.toFixed(3);
				cap.current.style.transform = `translateY(${(c < 0 ? -c * 10 : (1 - k) * -6).toFixed(2)}px)`;
				cap.current.style.filter = `blur(${((1 - k) * 4).toFixed(2)}px)`;
			}
			return settle(s.X, 0.05) && settle(s.C, 0.002) && !s.swap;
		},
	);

	useLayoutEffect(() => {
		const s = st.current;
		if (index === s.cur) return;
		const first = s.cur === -1;
		s.cur = index;
		const el = btns.current[index];
		if (first) {
			if (el) s.X.x = s.X.t = el.offsetLeft;
			poke();
			return;
		}
		s.C.t = 0;
		cancel(s.swap);
		s.swap = after(0.14, () => {
			s.swap = null;
			setShown(options[s.cur]?.value ?? value);
			s.C.x = -0.4;
			s.C.t = 1;
			poke();
		});
		poke();
	}, [index, options, value, poke]);

	useLayoutEffect(() => () => cancel(st.current.swap), []);

	return (
		<div className="segc">
			<div className="segc-bar" role="tablist" aria-label={label}>
				<span ref={hl} className="segc-hl" aria-hidden="true" />
				{options.map((o, i) => (
					<button
						key={o.value}
						ref={(el) => {
							btns.current[i] = el;
						}}
						type="button"
						className="segc-tab"
						role="tab"
						aria-selected={i === index}
						tabIndex={i === index ? 0 : -1}
						onClick={() => onChange(o.value)}
						onKeyDown={(e) => {
							const n = options.length;
							const to =
								e.key === 'ArrowRight'
									? (i + 1) % n
									: e.key === 'ArrowLeft'
										? (i - 1 + n) % n
										: -1;
							if (to < 0) return;
							e.preventDefault();
							const next = options[to];
							if (next) onChange(next.value);
							btns.current[to]?.focus();
						}}
					>
						{o.label}
					</button>
				))}
			</div>
			{caption && (
				<p className="segc-cap" aria-live="polite">
					<span ref={cap}>{caption(shown)}</span>
				</p>
			)}
		</div>
	);
}
