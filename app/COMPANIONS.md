# Adding a companion pack

This page is for packs that ship with the app. Anyone using the app can also make their own companion in
Settings → Personalize (Make your own): a picture, their own lines and voice clips, stored on their device. That is
`CompanionMaker.svelte` and `mine.svelte.ts`.

A companion is one file plus one folder of images. Nothing else in the app needs to change: packs are
found automatically and show up in Personalize.

    src/lib/companions/<id>.ts     name, price, sound and everything they say
    static/mascot/<id>/            seven images
    art-source/mascot/<id>/        full-size originals (not shipped in the app)

## Steps

1. Start the pack. In the `app` folder:

       npm run new-companion -- yuki "Yuki"

   This writes `src/lib/companions/yuki.ts` with placeholder words and makes the two folders.

2. Add the seven images to `static/mascot/yuki/`. All are square `.webp` on a white background.

   | File           | Size      | Where it shows                                |
   |----------------|-----------|-----------------------------------------------|
   | `open.webp`    | 256 x 256 | Timer: ready, paused, break over              |
   | `calm.webp`    | 256 x 256 | Timer: focusing, phone lifted                 |
   | `joy.webp`     | 256 x 256 | Timer: break, session finished                |
   | `oh.webp`      | 256 x 256 | Timer: waiting for the phone to be turned over |
   | `cheer.webp`   | 360 x 360 | The card after a session ends                 |
   | `reading.webp` | 360 x 360 | Habits and Settings                           |
   | `full.webp`    | 360 x 360 | Standing pose (the welcome screen uses Hana's) |

   The faces are shown in a small circle, so keep the head centred and filling most of the square.

3. Edit `src/lib/companions/yuki.ts`:
   - `name` and `desc` are what Personalize shows.
   - `sound` is the little tune they play. `kind` is `pluck`, `flute` or `mew`; `base` is the pitch in Hz.
   - `lines` has three phrases for each of eight moments. They are used in turn. Keep each to 52
     characters or fewer. The moments are described at the top of `src/lib/lines.ts`.
   - `order` is optional. Without it the pack is listed after the others, by name.

4. Run `npm test`. Every pack is checked for missing images, repeated or over-long phrases, clashing ids
   and an unplayable sound, and a failure names what to fix.

## Outfits

An outfit is a change of clothes for an existing companion. It needs only the four faces, in
`static/mascot/<outfit id>/`, and one line in that companion's file:

    outfits: [{ id: 'study', name: 'Hana, study glasses', desc: 'Hana in round glasses.' }]

Poses, sound and words come from the companion.

## Rules that keep saved data safe

- An `id` is lowercase letters, digits and dashes, and is unique across companions and outfits.
- Never rename an `id` after a release. People's choice of companion is saved under it.
- The free companion keeps the id `default`.
- To retire a pack, leave its file in place. Anyone who has it selected would otherwise fall back to Hana.

## Making the art

The existing packs were made on PixAI with the Tsubaki.3 model: one reference image of the character,
then a 2 x 2 sheet of the four expressions and a sheet of poses, each generated with that reference so
the character stays the same. Cut the sheets into squares, resize, and save as `.webp`.
