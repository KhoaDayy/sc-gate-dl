import { ArrowLeft, Check, LogIn } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { AccountsState } from './DesktopShell';
import {
	type AppConfig,
	type SoundcloudLogin,
	showWelcome,
	type WelcomeState,
} from './desktopApi';
import { StepProgress } from './motion/StepProgress';
import { RecordSleeve } from './RecordSleeve';
import { api, errorText } from './shellApi';
import './Welcome.css';

const WELCOME_KEY = 'sc-gate-dl-welcome';

function readState(): WelcomeState {
	try {
		const value = localStorage.getItem(WELCOME_KEY);
		return value === 'open' || value === 'done' ? value : null;
	} catch {
		return null;
	}
}

function writeState(value: 'open' | 'done') {
	try {
		localStorage.setItem(WELCOME_KEY, value);
	} catch {
		// It may show again next time.
	}
}

/**
 * Whether the first-run setup is showing. Once opened it stays until it is
 * finished or skipped, also over a restart in the middle of it.
 */
export function useWelcome(login: SoundcloudLogin | undefined) {
	const [state, setState] = useState<WelcomeState>(readState);
	const set = (value: 'open' | 'done') => {
		writeState(value);
		setState(value);
	};
	const open = showWelcome(state, login);
	useEffect(() => {
		if (open && state !== 'open') {
			writeState('open');
			setState('open');
		}
	}, [open, state]);
	return { open, start: () => set('open'), close: () => set('done') };
}

const STEPS = ['Account', 'Gate details', 'Folder'];

/** The first run: sign in, what gates are filled in with, where files go. */
export function Welcome({
	accounts,
	onDone,
}: {
	accounts: AccountsState;
	onDone: () => void;
}) {
	const [step, setStep] = useState(0);
	const heading = useRef<HTMLHeadingElement>(null);
	const shown = useRef(step);
	// Moves screen readers and the keyboard along with the step.
	useEffect(() => {
		if (shown.current === step) return;
		shown.current = step;
		heading.current?.focus();
	}, [step]);

	const next = () => (step === STEPS.length - 1 ? onDone() : setStep(step + 1));
	const back = step > 0 ? () => setStep(step - 1) : undefined;

	return (
		<main className="app welcome">
			<div className="app-object">
				<RecordSleeve
					out={(step + 1) / STEPS.length}
					spinning={false}
					artworkUrl={null}
					title="First run"
					artist=""
					catalogNumber={null}
				/>
			</div>
			<div className="app-notes">
				<div className="welcome-top">
					<p className="masthead-name">
						<img
							className="masthead-logo"
							src="/favicon.svg"
							alt=""
							width={24}
							height={24}
						/>
						sc-gate-dl
					</p>
					<button type="button" className="btn-text btn-small" onClick={onDone}>
						Skip setup
					</button>
				</div>
				<StepProgress steps={STEPS} current={step} label="Setup" />
				{step === 0 && (
					<AccountStep accounts={accounts} heading={heading} onNext={next} />
				)}
				{step === 1 && (
					<DetailsStep heading={heading} onNext={next} onBack={back} />
				)}
				{step === 2 && (
					<FolderStep heading={heading} onNext={next} onBack={back} />
				)}
			</div>
		</main>
	);
}

type StepProps = {
	heading: React.RefObject<HTMLHeadingElement | null>;
	onNext: () => void;
	onBack?: () => void;
};

function BackButton({ onBack }: { onBack?: () => void }) {
	if (!onBack) return null;
	return (
		<button type="button" className="btn-text" onClick={onBack}>
			<ArrowLeft />
			Back
		</button>
	);
}

function AccountStep({
	accounts,
	heading,
	onNext,
}: StepProps & { accounts: AccountsState }) {
	const { logins, waiting, signIn } = accounts;
	const signedIn = logins?.soundcloud === 'valid';
	const opened = waiting === 'soundcloud';
	return (
		<section className="step-block">
			<div>
				<h1 className="step-heading" ref={heading} tabIndex={-1}>
					{signedIn ? 'You are signed in' : 'Sign in to SoundCloud'}
				</h1>
				<p className="step-text">
					{signedIn
						? 'Gates will use this account. You can switch it later in Settings.'
						: 'Before a gate gives you the file, it follows, likes, reposts or comments with your account. Use a spare account, not your main one.'}
				</p>
			</div>
			<p
				className="welcome-state"
				role="status"
				data-done={signedIn || undefined}
			>
				{signedIn ? (
					<>
						<Check aria-hidden="true" />
						Signed in to SoundCloud
					</>
				) : opened ? (
					<>
						<span className="spinner" aria-hidden="true" />
						Finish signing in in the browser window that opened. It closes by
						itself.
					</>
				) : (
					'A browser window opens for the sign-in and closes when you are done.'
				)}
			</p>
			{!signedIn && logins?.warning && (
				<p className="step-text">{logins.warning}</p>
			)}
			<div className="actions welcome-actions">
				{signedIn ? (
					<button type="button" className="btn-primary" onClick={onNext}>
						Continue
					</button>
				) : (
					<>
						<button
							type="button"
							className="btn-primary"
							disabled={!logins || waiting !== null}
							aria-busy={opened}
							onClick={() => void signIn('soundcloud')}
						>
							<LogIn />
							{opened ? 'Signing in' : 'Sign in'}
						</button>
						<button type="button" className="btn-text" onClick={onNext}>
							Sign in later
						</button>
					</>
				)}
			</div>
		</section>
	);
}

const DETAILS = [
	{
		key: 'SC_COMMENT',
		label: 'Comment',
		type: 'text',
		placeholder: 'Fire track!',
		hint: 'Posted on the track when a gate asks for one.',
	},
	{
		key: 'GATE_EMAIL',
		label: 'Email (optional)',
		type: 'email',
		placeholder: 'you@example.com',
		hint: 'Some gates want one. A throwaway address is fine.',
	},
	{
		key: 'GATE_NAME',
		label: 'Name (optional)',
		type: 'text',
		placeholder: 'Alex',
		hint: 'Typed in next to the email.',
	},
] as const;

function DetailsStep({ heading, onNext, onBack }: StepProps) {
	const [saved, setSaved] = useState<Record<string, string> | null>(null);
	const [draft, setDraft] = useState<Record<string, string>>({});
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		api<AppConfig>('/api/config')
			.then(({ values }) => {
				const now = Object.fromEntries(
					values.map(({ key, value }) => [
						key,
						typeof value === 'string' ? value : '',
					]),
				);
				setSaved(now);
				// Keep what was typed before the answer came.
				setDraft((typed) => ({ ...now, ...typed }));
			})
			.catch((reason) => setError(errorText(reason)));
	}, []);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if ((draft.SC_COMMENT ?? '').trim().length < 2) {
			setError('Write a comment of at least 2 characters.');
			document.getElementById('welcome-SC_COMMENT')?.focus();
			return;
		}
		const changes = Object.fromEntries(
			DETAILS.map(({ key }) => [key, (draft[key] ?? '').trim()]).filter(
				([key, value]) => value !== (saved?.[key as string] ?? ''),
			),
		);
		setBusy(true);
		setError(null);
		try {
			if (Object.keys(changes).length > 0) {
				await api('/api/config', {
					method: 'PUT',
					body: JSON.stringify(changes),
				});
			}
			onNext();
		} catch (reason) {
			setError(errorText(reason));
			setBusy(false);
		}
	};

	return (
		<form className="step-block" noValidate onSubmit={submit}>
			<div>
				<h1 className="step-heading" ref={heading} tabIndex={-1}>
					What gates ask for
				</h1>
				<p className="step-text">
					sc-gate-dl fills these in for you. They stay on this computer until a
					gate asks.
				</p>
			</div>
			{DETAILS.map(({ key, label, type, placeholder, hint }) => (
				<div className="field" key={key}>
					<label htmlFor={`welcome-${key}`}>{label}</label>
					<input
						id={`welcome-${key}`}
						type={type}
						placeholder={placeholder}
						autoComplete="off"
						value={draft[key] ?? ''}
						aria-describedby={`welcome-${key}-hint`}
						onChange={(event) =>
							setDraft({ ...draft, [key]: event.target.value })
						}
					/>
					<p className="field-hint" id={`welcome-${key}-hint`}>
						{hint}
					</p>
				</div>
			))}
			{error && (
				<p className="welcome-error" role="alert">
					{error}
				</p>
			)}
			<div className="actions welcome-actions">
				<button type="submit" className="btn-primary" disabled={busy}>
					Continue
				</button>
				<BackButton onBack={onBack} />
			</div>
		</form>
	);
}

function FolderStep({ heading, onNext, onBack }: StepProps) {
	const [saved, setSaved] = useState<string | null>(null);
	const [dir, setDir] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		api<{ libraryDir: string | null }>('/api/settings')
			.then(({ libraryDir }) => {
				setSaved(libraryDir);
				setDir((typed) => typed || (libraryDir ?? ''));
			})
			.catch((reason) => setError(errorText(reason)));
	}, []);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const libraryDir = dir.trim();
		if (!libraryDir) {
			setError('Enter the folder to save downloads in.');
			return;
		}
		setBusy(true);
		setError(null);
		try {
			if (libraryDir !== saved) {
				await api('/api/settings', {
					method: 'PUT',
					body: JSON.stringify({ libraryDir }),
				});
			}
			onNext();
		} catch (reason) {
			setError(errorText(reason));
			setBusy(false);
		}
	};

	return (
		<form className="step-block" onSubmit={submit}>
			<div>
				<h1 className="step-heading" ref={heading} tabIndex={-1}>
					Where downloads go
				</h1>
				<p className="step-text">
					Keep this folder, or paste the path of the one your music is in. It is
					created if it does not exist.
				</p>
			</div>
			<div className="field">
				<label htmlFor="welcome-folder">Library folder</label>
				<input
					id="welcome-folder"
					type="text"
					spellCheck={false}
					autoComplete="off"
					value={dir}
					onChange={(event) => setDir(event.target.value)}
				/>
			</div>
			{error && (
				<p className="welcome-error" role="alert">
					{error}
				</p>
			)}
			<div className="actions welcome-actions">
				<button type="submit" className="btn-primary" disabled={busy}>
					Start downloading
				</button>
				<BackButton onBack={onBack} />
			</div>
		</form>
	);
}
