# Bitrot Brawl

**[Play the arcade game](https://bitrot-brawl.vercel.app)**

![The Bitrot Brawl arcade cabinet, with Captain Crashtooth looming over Neon Harbor](docs/cabinet.webp)

Neon Harbor, 199X. Captain Crashtooth, a giant pirate cockroach, has hijacked the city's mainframe. Pick Fuse, Volt, Brick, or Roxy. Take on REX in Voltage Row and Bruiser at Rustwater Docks, then face the captain in the computer core. Victory opens Felipe Kummer's portfolio vault with his résumé, email, LinkedIn, and GitHub.

A credit gives you five minutes of active play. Each fighter has a different speed, health pool, and attack power. Clear the enemies in your lane and follow the **GO** arrow to advance. A knockout lets you retry the current district. The unlock, best score, and sound preference are saved in the browser.

## Controls

| Action | Keyboard | Standard gamepad | Touch |
| --- | --- | --- | --- |
| Move and change lanes | Arrow keys or WASD | Left stick or D-pad | Slide the directional pad |
| Strike or chain a combo | Hold J | Hold X / west face button | Hold HIT |
| Jump and dodge | K or Space | A / south face button | JUMP |
| Area special | L | B / east face button | SP |
| Pause or resume | Esc or P | Start | Pause button |

In menus, use the arrows to navigate and Enter to confirm. On a controller, use the D-pad and the south button. Arcade sticks with raw mappings use axes 0–1, action buttons 0–2, and Start on button 9 or 7. Keyboard-encoded sticks can send the listed keys. The touch pad supports simultaneous movement and attacks in both orientations.

## Run locally

Use Node 24. The version used for development is pinned in `.nvmrc`.

```sh
npm ci
npm run dev
```

`npm run build` produces the static site in `dist/`. Use `npm run preview` to play the production build locally. The Vercel project is `fskummers-projects/bitrot-brawl`, using the Vite preset and Node 24.

Pushing to `main` on GitHub triggers a Vercel production build. A successful build updates the live game.

## Project layout

| Path | Contents |
| --- | --- |
| `src/components/game/` | Cabinet, menus, control reference, touch pad, and Phaser host |
| `src/game/core/` | Combat simulation, timing, encounters, and game bootstrap |
| `src/game/scenes/` | Asset loading and Phaser rendering |
| `src/game/data/` | Fighters, enemies, districts, and portfolio data |
| `src/game/store/` | Cabinet state, unlock, and preferences |
| `src/game/systems/` | Keyboard, touch, Gamepad API, and Web Audio |
| `public/assets/` | Optimized artwork, animation sheets, audio, and résumé |
| `scripts/` | Original score, artwork prompts, and guest sprite atlas builder |

The title screen loads first. Phaser and the combat assets load when the player enters the streets. Fonts, music, and illustrations are served with the game.

## Art and music

The marquee, wordmark, original cast, Roxy’s character-select portrait, and three district backdrops were created for this game with ImageGen. Fuse, Volt, and Brick use the twelve-beat walk cycle from the Street Brawler packs as a reference, with new drawings for the weight transfer and passing step. [Art prompts](scripts/art-prompts.json)

Pozac created the guest character artwork and animations. Roxy is playable, while REX and Bruiser fight for the captain. The game includes a combined atlas of the moves used in play. You can rebuild it from the three original downloads with `uv run scripts/pack-street-cast.py ~/Downloads`. [Roxy](https://pozac.itch.io/street-brawler-roxy) · [Urban REX](https://pozac.itch.io/street-brawler-urban-rex-2d-beat-em-up-character-pack) · [Bruiser](https://pozac.itch.io/street-brawler-bruiser-2d-beat-em-up-character-pack)

The five original music cues use FM leads, bass, chord stabs, arpeggios, and synthesized drums. The music renderer contains the note patterns for every cue. To rebuild the MP3s, run `uv run scripts/compose.py`. Combat and menu sound effects are synthesized at runtime.

## Verification

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The browser tests play through all three districts using keyboard events, simultaneous touch contacts, and an emulated standard controller. They check pause, the final boss, the résumé download, the contact links, and reopening the vault after a reload. Set `BRAWL_TEST_URL` to exercise an existing deployment.
