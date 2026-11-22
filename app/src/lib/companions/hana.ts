import { definePack } from '../pack';

/** Hana: warm and encouraging. She comes with the app, so her id is "default". Images: static/mascot/default/ */
export default definePack({
  id: 'default',
  name: 'Hana',
  order: 0,
  desc: 'A flower spirit in a petal dress. She comes with the app.',
  sound: { kind: 'pluck', base: 523.25, len: 0.34, step: 0.13 },
  outfits: [{ id: 'study', name: 'Hana, study glasses', desc: 'Hana in round glasses and a warm cardigan.' }],
  lines: {
    ready: ['Ready when you are.', 'Shall we begin?', "I'm here whenever you'd like to start."],
    paused: ['Paused. Take your time.', "No rush. I'll wait.", "Resting a moment? That's fine."],
    waitFlip: ["Lay the phone face down and I'll start counting.", "Turn me face down and we'll begin.", "Phone down first, then I'll start the clock."],
    softUp: ['The phone is up, so the clock is resting too.', "I've paused while you have the phone.", "I'll wait until the phone is face down again."],
    focus: ["I'll keep watch. You keep going.", 'One small step at a time.', "You're doing well. Stay with it."],
    break: ['Break time. Stretch your hands and look far away.', 'Rest your eyes for a moment.', "Have some water. You've earned it."],
    done: ['Lovely work.', 'Beautifully done.', "That's another one finished."],
    back: ['Break is over. Ready for the next one?', 'Feeling rested? Shall we go again?', "Whenever you're ready, I am too."]
  }
});
