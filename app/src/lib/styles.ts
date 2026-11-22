import type { Style } from './types';

/*
 * The ways a focus session can be timed, with the words shown for each. Chosen in Settings > How you focus.
 * `about` is the description under the picker; `hint` is the short line on the Timer screen.
 */
export const STYLES: { id: Style; name: string; about: string; hint: string }[] = [
  {
    id: 'timer',
    name: 'Timer',
    about: 'Pick a length and go, or count up with no end. Nothing starts by itself; take a break when you want one.',
    hint: ''
  },
  {
    id: 'pomodoro',
    name: 'Pomodoro',
    about: 'Short sprints with the breaks built in: focus, a short break, and a longer break after every fourth session. The break starts by itself.',
    hint: ''
  },
  {
    id: 'habit',
    name: 'Habit length',
    about: 'The timer runs for the minutes your habit asks for, so one sitting ticks it off. Give a habit minutes under Habits, Edit.',
    hint: ''
  }
];

export const styleName = (id: Style): string => STYLES.find((s) => s.id === id)?.name ?? 'Timer';
