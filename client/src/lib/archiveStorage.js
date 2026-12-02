import { api } from '@/services/api';

/**
 * Checks whether a novel has been explicitly bookmarked into the user's local Archive.
 */
export function hasLocalArchiveBookmark(novelId) {
  try {
    if (typeof localStorage === 'undefined' || !novelId) return false;
    return (
      localStorage.getItem(`synctone_archive_${novelId}`) === 'true' ||
      localStorage.getItem(`synctone_library_${novelId}`) === 'true'
    );
  } catch (_) {
    return false;
  }
}

/**
 * Checks whether a novel has a local listening progress record.
 */
export function hasLocalListeningRecord(novelId) {
  try {
    if (typeof localStorage === 'undefined' || !novelId) return false;
    if (localStorage.getItem(`synctone_listening_${novelId}`)) return true;
    const lastRaw = localStorage.getItem('synctone_last_listening');
    if (lastRaw) {
      const parsed = JSON.parse(lastRaw);
      if (parsed?.novelId === novelId) return true;
    }
  } catch (_) {}
  return false;
}

/**
 * Reads all bookmarked Archive IDs and locally listened novel IDs from localStorage.
 */
export function readLocalArchiveAndListeningIds() {
  const archived = new Set();
  const listened = new Set();
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return { archived, listened };
    }
    if (typeof localStorage.key === 'function' && Number.isFinite(localStorage.length)) {
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith('synctone_archive_') && localStorage.getItem(k) === 'true') {
          archived.add(k.slice('synctone_archive_'.length));
        } else if (k.startsWith('synctone_library_') && localStorage.getItem(k) === 'true') {
          archived.add(k.slice('synctone_library_'.length));
        } else if (k.startsWith('synctone_listening_')) {
          const nid = k.slice('synctone_listening_'.length);
          if (nid && localStorage.getItem(k)) {
            listened.add(nid);
          }
        }
      }
    }
    const lastRaw = localStorage.getItem('synctone_last_listening');
    if (lastRaw) {
      const parsed = JSON.parse(lastRaw);
      if (parsed?.novelId) listened.add(parsed.novelId);
    }
  } catch (_) {}
  return { archived, listened };
}

/**
 * Removes local listening records for a novel (including synctone_last_listening if matching).
 */
export function clearLocalListeningHistory(novelId) {
  try {
    if (typeof localStorage === 'undefined' || !novelId) return;
    localStorage.removeItem(`synctone_listening_${novelId}`);
    const lastRaw = localStorage.getItem('synctone_last_listening');
    if (lastRaw) {
      const parsed = JSON.parse(lastRaw);
      if (parsed?.novelId === novelId) {
        localStorage.removeItem('synctone_last_listening');
      }
    }
  } catch (_) {}
}

/**
 * Broadcasts an in-tab Archive/History change so Archive grids update immediately.
 */
export function dispatchArchiveUpdated() {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('synctone_archive_updated'));
    }
  } catch (_) {}
}

/**
 * Removes a novel from the user's Archive bookmark and/or Listening History (local + server).
 */
export async function removeNovelFromArchiveAndHistory(
  novelId,
  { isAuthenticated = false, clearBookmark = true, clearHistory = true } = {}
) {
  if (!novelId) return;
  try {
    if (clearBookmark && typeof localStorage !== 'undefined') {
      localStorage.removeItem(`synctone_archive_${novelId}`);
      localStorage.removeItem(`synctone_library_${novelId}`);
    }
    if (clearHistory) {
      clearLocalListeningHistory(novelId);
    }
  } catch (_) {}

  if (clearHistory && isAuthenticated && typeof api.playback?.removeHistory === 'function') {
    try {
      await api.playback.removeHistory(novelId);
    } catch (_) {}
  }

  dispatchArchiveUpdated();
}
