/**
 * Tapping the tab you're already on goes back to that tab's first page (Notebook home, Settings home). Panels
 * watch their counter here; +page.svelte bumps it.
 */
export const homeTaps = $state({ timer: 0, habits: 0, notebook: 0, settings: 0 });

/**
 * Opening one of Settings' pages from elsewhere (the petals, a widget): set `page` and switch to Settings.
 * `at` is an element id on that page to scroll to. SettingsPanel takes it and clears it.
 */
export const settingsGo = $state({ page: '', at: '' });

/**
 * Opening the Notebook at one note from elsewhere (the Random note widget): set `note` to its id and switch to
 * the Notebook. NotebookPanel opens that note's notebook, scrolls to it, and clears this.
 */
export const notebookGo = $state({ note: '' });
