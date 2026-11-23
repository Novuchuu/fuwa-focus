/*
 * The shape of what a companion says. The words themselves live with each companion, in
 * src/lib/companions/<name>.ts. Every moment has three phrases, and the companion steps through them in
 * order so the same line does not repeat back to back. Keep each phrase to 52 characters or fewer so it
 * fits on two lines beside the face.
 *
 * The moments:
 *   ready     nothing is running yet
 *   paused    a session was paused partway
 *   waitFlip  flip to focus is on and the phone has not been turned face down yet
 *   softUp    flip to focus is on and the phone was lifted mid-session
 *   focus     a focus session is counting
 *   break     a break is counting
 *   done      a focus session just finished (the petals and habit follow this opener)
 *   back      a break just ended
 */
export const MOMENTS = ['ready', 'paused', 'waitFlip', 'softUp', 'focus', 'break', 'done', 'back'] as const;
export type Moment = (typeof MOMENTS)[number];
export type Script = Record<Moment, [string, string, string]>;

/*
 * Moments added later. Packs may give their own words for these; any pack that doesn't uses EXTRA_LINES.
 *   firstToday  nothing is running yet and no session has been finished today
 *   lateNight   nothing is running yet and it is late (10 PM to 4 AM)
 *   longBreak   the long break after every fourth Pomodoro session is counting
 *   weekGoal    a focus session just finished and it met the habit's goal for the week
 */
export const EXTRA_MOMENTS = ['firstToday', 'lateNight', 'longBreak', 'weekGoal'] as const;
export type ExtraMoment = (typeof EXTRA_MOMENTS)[number];
export const ALL_MOMENTS = [...MOMENTS, ...EXTRA_MOMENTS] as const;
export type AnyMoment = Moment | ExtraMoment;
/** What a companion says at each moment: Hana and the built-in companions have three phrases; your own can have
 * more (up to MAX_LINES), and the moment steps through them. */
export type FullScript = Record<AnyMoment, string[]>;
/** The most lines your own companion can have for one moment. */
export const MAX_LINES = 12;

export const EXTRA_LINES: Record<ExtraMoment, [string, string, string]> = {
  firstToday: ['First one of the day. Gently does it.', 'A fresh day. Shall we start small?', "Good to see you today. I'm ready."],
  lateNight: ["It's late. Just a short one?", 'Quiet hours. Go easy on yourself.', "Late night focus. I'll keep you company."],
  longBreak: ['A longer rest. You earned this one.', 'Step away for a while. Stretch it out.', 'Long break. Maybe a snack and some air?'],
  weekGoal: ['That was your goal for the week!', 'Week goal reached. Lovely work.', 'All done for this week. Well done.']
};

/** What the fill-in words stand for when a line is spoken. */
export interface FillIn {
  /** The habit the session is for ("Piano"), or '' for Misc. */
  habit: string;
  /** Minutes in this session (or the one that just ended). */
  minutes: number;
  /** What the person asked to be called (Settings), or ''. */
  you: string;
  /** Minutes focused so far today. */
  today: number;
}
export const FILL_INS = ['{habit}', '{minutes}', '{you}', '{today}'] as const;

/** Put the real words into a line: "Nice work on {habit}!" → "Nice work on Piano!". Unknown braces are left alone. */
export function fill(text: string, f: FillIn): string {
  let t = text.replace(/\{habit\}/g, f.habit || 'your focus').replace(/\{minutes\}/g, String(f.minutes)).replace(/\{today\}/g, String(f.today));
  if (f.you) t = t.replace(/\{you\}/g, f.you);
  else
    t = t
      .replace(/^\s*\{you\}[,!.\s]*/g, '')
      .replace(/[,\s]*\{you\}/g, '')
      .replace(/^./, (c) => c.toUpperCase());
  return t;
}
