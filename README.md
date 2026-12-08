# Bitrot Brawl

**[Play the arcade game](https://bitrot-brawl.vercel.app)**

![The Bitrot Brawl arcade cabinet, with Captain Crashtooth looming over Neon Harbor](docs/cabinet.webp)

Neon Harbor, 199X. Captain Crashtooth, a giant pirate cockroach, has hijacked the city's mainframe. Pick Fuse, Volt, Brick, or Roxy. Fight through Voltage Row, break Foreman Marcos’s blockade at Rustwater Docks, and cross Switchyard Nine to reach the captain in the computer core. Victory opens Felipe Kummer's portfolio vault with his résumé, email, LinkedIn, and GitHub.

A credit gives you seven minutes of active play across four districts and 19 encounters. Each fighter has a different speed, health pool, and attack power. Rebel can reach you with a long side kick. Switch and Foreman Marcos mark their lane before charging. Change lanes to dodge the charge or jump over a boss’s ground slam. When **BACKUP INBOUND** appears, watch both ends of the street. Clear each encounter and follow **GO** to advance. A knockout lets you retry the current district. The unlock, best score, and sound preference are saved in the browser.

## Controls

| Action | Keyboard | Standard gamepad | Touch |
| --- | --- | --- | --- |
| Move and change lanes | Arrow keys or WASD | Left stick or D-pad | Slide the directional pad |
| Strike or chain a combo | Hold J | Hold X / west face button | Hold HIT |
| Jump and dodge | K or Space | A / south face button | JUMP |
| Air kick and knock down enemies | Jump, then J | A, then X | JUMP, then HIT |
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

The marquee, wordmark, cast illustrations, and four districts were drawn for Bitrot Brawl with ImageGen. The fighters share the original heroes’ ink outlines, modeled clothing and ground scale. The Street Brawler and Jump Kit poses provided the timing for the grounded walks, takeoffs, aerial kicks and knockdowns. [Art prompts](scripts/art-prompts.json)

Each district scrolls across one opaque panorama. Dock Road, the rail spur and Core Access mark the exits. The game clock pauses for the brief fade between districts.

Pozac created the six Street Brawler character designs and source animations. Roxy is playable. REX, Bruiser, Rebel, Switch (adapted from Axel), and Foreman Marcos fight for the captain. [Roxy](https://pozac.itch.io/street-brawler-roxy) · [Urban REX](https://pozac.itch.io/street-brawler-urban-rex-2d-beat-em-up-character-pack) · [Bruiser](https://pozac.itch.io/street-brawler-bruiser-2d-beat-em-up-character-pack) · [Rebel](https://pozac.itch.io/street-brawler-rebel-2d-beat-em-up-character-pack) · [Axel](https://pozac.itch.io/street-brawler-axel-2d-beat-em-up-character-pack) · [Urban Marcos](https://pozac.itch.io/street-brawler-urban-marcos-2d-beat-em-up-character-pack)

The finished WebP sheets are in `public/assets/sprites/`. To pack a new set of painted PNG masters, run `uv run scripts/pack-street-cast.py /path/to/masters`. The packer takes six pairs of `<actor>-actions.png` and `<actor>-walk.png`, four `<hero>-air.png` sheets, `roxy-strikes.png`, `marcos-specials.png`, `original-strikes.png`, and `knockdowns.png`.

The street soundtrack features two songs Felipe made with Eleven Music. “Bitrot Brawl” opens Voltage Row and returns in Switchyard Nine. “Midnight Harbor Brawl” plays at Rustwater Docks and in the Mainframe. Both loop every 32 bars at 128 BPM.

The title and fighter select share a 24-second FM funk loop. Foreman Marcos enters to an industrial dock groove and Captain Crashtooth gets a double-time pirate march. The vault opens to a short major-key fanfare. These four instrumentals were generated through the ElevenLabs MCP and ship in `public/assets/audio/elevenlabs/`.

Jabs rotate through three ElevenLabs recordings. The third punch in a combo uses one of three heavier hooks. Each recording is cut at contact to match the hit frame. Air kicks, takeoffs, landings, specials, boss slams and the two menu buttons also have ElevenLabs recordings. Other Foley layers use the **Hitstop Punch & Hit SFX – FREE Lite** pack by yetiancai and Kenney’s CC0 footsteps, cloth and leather. The ElevenLabs source takes are in `scripts/audio/elevenlabs/`. [Hitstop](https://yetiancai.itch.io/hitstop-punch-hit-sfx) · [Kenney RPG Audio](https://kenney.nl/assets/rpg-audio)

To rebuild the combat bank, run `uv run scripts/foley.py "/path/to/Hitstop-Punch-Hit-SFX-FREE-Lite.zip"`. The earlier FM score can be rendered with Game Music Emu and `uv run scripts/compose.py`. Its drums use Versilian Studios’ CC0 percussion recordings. The game serves all finished music and effects from its own deployment. [Songbook](scripts/score.py) · [Versilian Community Sample Library](https://versilian-studios.com/vcsl/)

## Verification

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The browser tests play through all four districts using keyboard events, simultaneous touch contacts, and an emulated standard controller. They check pause, both boss encounters, the résumé download, the contact links, and reopening the vault after a reload. Set `BRAWL_TEST_URL` to exercise an existing deployment.
