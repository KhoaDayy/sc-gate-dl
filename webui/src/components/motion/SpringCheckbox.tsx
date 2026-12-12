import { useEffect, useRef } from 'react';
import { after, cancel, clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

/**
 * A checkbox whose box fills with a pop and whose check draws itself a beat
 * later. Springs from DesignBookmark's Motion Studies "Checkbox list" (MIT):
 * fill 300/24, pop 520/13 (kicked from 0.7 on, 0.85 off, at 5), check
 * 160/20 after 80 ms. The original's strike-through means "done"; a picked
 * track is not done, so it is left out.
 */
export function SpringCheckbox({
	checked,
	onChange,
	id,
	label,
}: {
	checked: boolean;
	onChange: (checked: boolean) => void;
	id?: string;
	/** Accessible name, when no `<label htmlFor>` points at [id]. */
	label?: string;
}) {
	const box = useRef<HTMLSpanElement>(null);
	const path = useRef<SVGPathElement>(null);
	const st = useRef({
		f: S(checked ? 1 : 0, 300, 24),
		p: S(1, 520, 13),
		c: S(checked ? 1 : 0, 160, 20),
		timer: null as ReturnType<typeof after> | null,
		shown: checked,
	});

	const poke = useMotion(
		(dt) => {
			const s = st.current;
			step(s.f, dt);
			step(s.p, dt);
			step(s.c, dt);
		},
		() => {
			const s = st.current;
			const f = clamp(s.f.x, 0, 1);
			if (box.current) {
				box.current.style.setProperty('--cbx-fill', `${(f * 100).toFixed(1)}%`);
				box.current.style.transform = `scale(${s.p.x.toFixed(4)})`;
			}
			if (path.current)
				path.current.style.strokeDashoffset = (
					18 *
					(1 - clamp(s.c.x, 0, 1))
				).toFixed(2);
			return (
				settle(s.f, 0.002) &&
				settle(s.p, 0.002) &&
				settle(s.c, 0.002) &&
				!s.timer
			);
		},
	);

	useEffect(() => {
		const s = st.current;
		if (s.shown === checked) return;
		s.shown = checked;
		s.f.t = checked ? 1 : 0;
		s.p.x = checked ? 0.7 : 0.85;
		s.p.v = 5;
		cancel(s.timer);
		s.timer = null;
		if (checked)
			s.timer = after(0.08, () => {
				s.timer = null;
				if (s.shown) s.c.t = 1;
				poke();
			});
		else s.c.t = 0;
		poke();
	}, [checked, poke]);

	useEffect(() => () => cancel(st.current.timer), []);

	return (
		<span ref={box} className="cbx">
			<input
				id={id}
				type="checkbox"
				checked={checked}
				aria-label={label}
				onChange={(e) => onChange(e.target.checked)}
			/>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path ref={path} d="M6 12.5l4 4L18 8" />
			</svg>
		</span>
	);
}
