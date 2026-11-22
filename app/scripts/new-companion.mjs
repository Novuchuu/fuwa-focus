#!/usr/bin/env node
/*
 * Starts a new companion pack.
 *
 *   npm run new-companion -- yuki "Yuki"
 *
 * It writes src/lib/companions/yuki.ts with placeholder words and makes the folders the images go in.
 * It never overwrites anything. COMPANIONS.md explains the rest.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [id, nameArg] = process.argv.slice(2);

if (!id || !/^[a-z0-9][a-z0-9-]{0,30}$/.test(id)) {
  console.error('Usage: npm run new-companion -- <id> "<Name>"\nThe id is lowercase letters, digits and dashes, for example: yuki');
  process.exit(1);
}
const name = (nameArg ?? id[0].toUpperCase() + id.slice(1)).replace(/[^\p{L}\p{N} ,.'-]/gu, '').slice(0, 30) || id;
const file = join(root, 'src', 'lib', 'companions', id + '.ts');
if (existsSync(file) || existsSync(join(root, 'static', 'mascot', id))) {
  console.error(`A companion or outfit called "${id}" already exists. Pick another id.`);
  process.exit(1);
}

const q = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
writeFileSync(
  file,
  `import { definePack } from '../pack';

/** ${name}: describe their personality here. Images: static/mascot/${id}/ */
export default definePack({
  id: ${q(id)},
  name: ${q(name)},
  desc: 'One sentence shown in the Garden.',
  /* kind is 'pluck', 'flute' or 'mew'. base is the pitch in Hz, len the note length and step the gap, in seconds. */
  sound: { kind: 'pluck', base: 440, len: 0.3, step: 0.15 },
  /* Three phrases for each moment, 52 characters at most. Rewrite these in their voice. */
  lines: {
    ready: ['Ready when you are.', 'Shall we begin?', 'Whenever you like.'],
    paused: ['Paused. Take your time.', 'No rush.', 'I will wait.'],
    waitFlip: ['Lay the phone face down and I will start.', 'Turn the phone over to begin.', 'Phone down first.'],
    softUp: ['The phone is up, so the clock is resting.', 'Paused while you have the phone.', 'I will wait for you.'],
    focus: ['I will keep watch.', 'One step at a time.', 'Stay with it.'],
    break: ['Break time.', 'Rest your eyes.', 'Have some water.'],
    done: ['Lovely work.', 'Well done.', 'Another one finished.'],
    back: ['Break is over. Again?', 'Shall we go again?', 'Ready for the next one?']
  }
});
`,
  { flag: 'wx' }
);
mkdirSync(join(root, 'static', 'mascot', id), { recursive: true });
mkdirSync(join(root, 'art-source', 'mascot', id), { recursive: true });

console.log(`Made src/lib/companions/${id}.ts

Next:
  1. Put seven square .webp images in static/mascot/${id}/
       open, calm, joy, oh       faces, 256 x 256
       cheer, reading, full      poses, 360 x 360
  2. Keep the full-size originals in art-source/mascot/${id}/
  3. Rewrite the words, price and sound in src/lib/companions/${id}.ts
  4. Run "npm test". It lists anything still missing.`);
