import { useEffect, useRef } from 'react';
import { clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

/**
 * A switch whose knob stretches as it travels, then rounds up and bounces on
 * arrival while the track fills. Rebuilt from DesignBookmark's Motion
 * Studies "Toggle switch" (MIT) with its springs: position 320/18 and
 * stretch 300/20, kicked at 60 on every flip.
 */
export function ToggleSwitch({
	checked,
	onChange,
	label,
	disabled = false,
	id,
}: {
	checked: boolean;
	onChange: (checked: boolean) => void;
	/** Accessible name, when no `<label htmlFor>` points at [id]. */
	label?: string;
	disabled?: boolean;
	id?: string;
}) {
	const button = useRef<HTMLButtonElement>(null);
	const knob = useRef<HTMLElement>(null);
	const st = useRef({ p: S(checked ? 1 : 0, 320, 18), w: S(0, 300, 20) });
	const shown = useRef(checked);

	const poke = useMotion(
		(dt) => {
			step(st.current.p, dt);
			step(st.current.w, dt);
		},
		() => {
			const { p, w } = st.current;
			const el = button.current;
			const k = knob.current;
			if (!el || !k) return true;
			// The knob grows long while it travels; the edge in front leads.
			const grow = clamp(w.x, 0, 1) * 10;
			const x = p.x * 20;
			const on = p.t === 1;
			k.style.width = `${(26 + grow).toFixed(2)}px`;
			k.style.transform = `translateX(${(on ? x - grow * clamp(p.x, 0, 1) : x).toFixed(2)}px)`;
			el.style.setProperty(
				'--tgl-fill',
				`${(clamp(p.x, 0, 1) * 100).toFixed(1)}%`,
			);
			return settle(p, 0.001) && settle(w, 0.001);
		},
	);

	useEffect(() => {
		if (shown.current === checked) return;
		shown.current = checked;
		const { p, w } = st.current;
		p.t = checked ? 1 : 0;
		w.t = 0;
		w.v = 60;
		poke();
	}, [checked, poke]);

	return (
		<button
			ref={button}
			id={id}
			type="button"
			role="switch"
			className="tgl"
			aria-checked={checked}
			aria-label={label}
			disabled={disabled}
			onClick={() => onChange(!checked)}
		>
			<i ref={knob} />
		</button>
	);
}
