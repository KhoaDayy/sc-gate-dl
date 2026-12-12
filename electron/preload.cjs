/**
 * Gives the app's page the app's updates: their state, checking, and
 * restarting into a downloaded update. Nothing else of Electron reaches the
 * page, and main.cjs answers only pages the app serves itself.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('scGateDlApp', {
	updates: {
		state: () => ipcRenderer.invoke('updates:state'),
		check: () => ipcRenderer.invoke('updates:check'),
		install: () => ipcRenderer.invoke('updates:install'),
		onChange: (listener) => {
			const handler = (_event, state) => listener(state);
			ipcRenderer.on('updates:changed', handler);
			return () => ipcRenderer.removeListener('updates:changed', handler);
		},
	},
});
