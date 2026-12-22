import { resolveApiBase } from './apiBase';
import { apiError } from './desktopApi';

export const API_BASE = resolveApiBase(
	typeof window === 'undefined' ? undefined : window.location,
	import.meta.env.PUBLIC_API_BASE_URL,
);

/** Calls the app's server; a refused call throws an ApiError. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		...init,
		headers: init?.body
			? { 'Content-Type': 'application/json', ...init.headers }
			: init?.headers,
	});
	if (!response.ok) throw await apiError(response);
	return (await response.json()) as T;
}

export function postJson<T>(path: string, body: unknown): Promise<T> {
	return api<T>(path, { method: 'POST', body: JSON.stringify(body) });
}

export function errorText(error: unknown): string {
	return error instanceof Error ? error.message : 'Unknown error';
}
