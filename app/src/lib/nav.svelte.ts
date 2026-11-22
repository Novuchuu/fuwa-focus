/**
 * Tapping the tab you're already on goes back to that tab's first page (Notebook home, Settings home). Panels
 * watch their counter here; +page.svelte bumps it.
 */
export const homeTaps = $state({ timer: 0, habits: 0, notebook: 0, shop: 0, settings: 0 });
