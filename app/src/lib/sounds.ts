/** End-of-session chimes. All free. Each is a list of [frequency in Hz, start in seconds] notes. */
export const CHIMES = {
  bell: { name: 'Bell', notes: [[659.25, 0], [880, 0.22]] },
  soft: { name: 'Soft chime', notes: [[523.25, 0], [659.25, 0.18], [783.99, 0.36], [1046.5, 0.6]] }
} as const;
export type ChimeId = keyof typeof CHIMES;

/** Built-in background sounds that play while a focus session is counting. People can add their own (mine.svelte.ts). */
export interface Ambient {
  id: string;
  name: string;
  desc: string;
}
export const AMBIENTS: Ambient[] = [
  { id: 'rain', name: 'Soft rain', desc: 'A steady, gentle hiss, like rain on a window.' },
  { id: 'hum', name: 'Low hum', desc: 'Deep, even noise that covers chatter and traffic.' }
];
