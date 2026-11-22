import type { Style } from './types';

/*
 * The ways a focus session can be timed, with the words shown for each. Chosen in Settings > How you focus.
 * `about` is the description under the picker; `hint` is the short line on the Timer screen.
 */
export const STYLES: { id: Style; name: string; about: string; hint: string }[] = [
  {
    id: 'pomodoro',
    name: 'Pomodoro',
    about: 'Short sprints with the breaks built in: focus, a short break, and a longer break after every fourth session. The break starts by itself.',
    hint: ''
  },
  {
    id: 'timer',
    name: 'Simple timer',
    about: 'Pick a length and go. No cycles and nothing starts by itself. Take a break when you want one.',
    hint: ''
  },
  {
    id: 'habit',
    name: 'Habit length',
    about: 'The timer runs for the minutes your habit asks for, so one sitting ticks it off. Give a habit minutes under Habits, Edit.',
    hint: ''
  },
  {
    id: 'flow',
    name: 'Flowtime',
    about: 'The clock counts up instead of down. Work until your focus fades, press Finish, and take a break sized to how long you worked.',
    hint: ''
  }
];

export const styleName = (id: Style): string => STYLES.find((s) => s.id === id)?.name ?? 'Pomodoro';
