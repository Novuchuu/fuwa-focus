import { definePack } from '../pack';

/** Mochi: a sleepy, playful kitten. Images: static/mascot/mochi/ */
export default definePack({
  id: 'mochi',
  name: 'Mochi',
  desc: 'A round cream kitten in a blossom crown.',
  sound: { kind: 'mew', base: 659.25, len: 0.2, step: 0.21 },
  lines: {
    ready: ['Mew. Shall we?', "I'm awake. Mostly.", 'Ready when you are. Mew.'],
    paused: ['Paused. Nap time?', "I'll sit on your notes.", 'Mm. No hurry.'],
    waitFlip: ['Phone face down, please. Mew.', "Flip it over and I'll count.", 'Put the phone to bed first.'],
    softUp: ["Phone's up. I stopped counting.", 'Mew? Put it back down.', "I'll wait. I'm good at waiting."],
    focus: ["I'll nap here while you work.", 'Purr. Keep going.', "I'm watching. One eye open."],
    break: ['Break time. Big stretch.', 'Go get a snack. Bring me one.', 'Rest your paws.'],
    done: ['Mew! You did it.', 'Purr. All done.', 'Finished! I knew you would.'],
    back: ["Break's over. One more?", 'Mm. Back to it?', "I'm ready. Are you?"]
  }
});
