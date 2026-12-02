// References only: no extra fetch, serialization or copy while opening a page.
const loadedLabs = new Map<string, { url: string; data: unknown }>();
export function registerLoadedLab(task: string, url: string, data: unknown) {
  const entry = { url, data };
  loadedLabs.set(task, entry);
  return () => { if (loadedLabs.get(task) === entry) loadedLabs.delete(task); };
}
export function getLoadedLab(task: string) { return loadedLabs.get(task); }
