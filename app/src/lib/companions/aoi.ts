import { definePack } from '../pack';

/** Aoi: quiet and steady, a boy of few words. Images: static/mascot/aoi/ */
export default definePack({
  id: 'aoi',
  name: 'Aoi',
  desc: 'A quiet boy with lavender hair and a carnation on his vest.',
  sound: { kind: 'flute', base: 329.63, len: 0.24, step: 0.19 },
  lines: {
    ready: ['Whenever you like.', "I'm ready if you are.", "Let's take it slowly."],
    paused: ["Paused. That's fine.", 'Take a breath.', "I'll hold your place."],
    waitFlip: ["Phone face down, then I'll start.", 'Turn it over and we begin.', "Set the phone down. I'll count."],
    softUp: ["Phone's up. The clock is waiting.", "Paused until it's face down.", "I'll wait."],
    focus: ["I'm right here.", 'Quietly now.', 'Just this one thing.'],
    break: ['Rest a little.', 'Look out a window for a bit.', 'Loosen your shoulders.'],
    done: ['Nicely done.', "Good. That's finished.", 'Well done. Truly.'],
    back: ["Break's over. Again?", 'Ready when you are.', 'Shall we continue?']
  }
});
