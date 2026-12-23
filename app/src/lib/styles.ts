import type { Style } from './types';

/*
 * The ways a focus session can be timed, with the words shown for each. Chosen in Settings > How you focus.
 * `about` is the description under the picker; `hint` is the short line on the Timer screen.
 */
export const STYLES: { id: Style; name: string; about: string; hint: string }[] = [
  {
    id: 'timer',
    name: 'Timer',
    about: 'Pick a length, or count up with no end. Breaks only when you ask.',
    hint: ''
  },
  {
    id: 'pomodoro',
    name: 'Pomodoro',
    about: 'Focus, short break, repeat — a longer break every fourth round. Breaks start on their own.',
    hint: ''
  },
  {
    id: 'habit',
    name: 'Habit length',
    about: 'Each session lasts as long as the habit asks. Set minutes under Habits → Edit.',
    hint: ''
  }
];

export const styleName = (id: Style): string => STYLES.find((s) => s.id === id)?.name ?? 'Timer';
