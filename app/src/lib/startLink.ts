/*
 * Opening Fuwa Focus on a task, from this device only. Fuwa Plan uses
 * fuwa-focus://start?task=<urlencoded name>. Nothing here talks to a network.
 */
import { cleanName, NAME } from './names';

const MAX_URL = 2000;

/**
 * The task name from a start link, already cleaned ('' when the link is ours but the name is empty).
 * Null when the text is not a fuwa-focus://start link.
 */
export function taskFromStartLink(raw: string): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_URL) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'fuwa-focus:' || url.hostname !== 'start') return null;
  return cleanName(url.searchParams.get('task') ?? '', NAME.habit);
}
