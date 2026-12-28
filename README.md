# Keytelier

Profiles, keys and lights for Royal Kludge keyboards, from the browser. Nothing to install, no account, no network.

**[Open Keytelier](https://bergoblin.github.io/keytelier/)** in Chrome or Edge, or download `Keytelier.html` from the [releases](https://github.com/bergoblin/keytelier/releases) and open it.

![Keytelier with an RK S98 connected](docs/images/s98-light.png)

## What it does

- **Edits the keyboard directly.** Change a key or a light and press Apply. Profiles are optional.
- **Keeps as many profiles as you want**, with search, undo, comparison, import and export.
- **Lights with a live preview** on a drawing of your keyboard, with a color for each key where the keyboard has it.
- **Finds any key.** Type "F5" or "volume" and the drawing shows what to press.
- **Warns before a change** that would leave you without a key you have now.
- **Goes back to factory settings** in one step.
- **Backs up to a folder** of your choice, which two computers can share.
- **10 languages**, light and dark themes.

| Dark theme, a color for each key | RK R65 |
|---|---|
| ![S98 in the dark theme](docs/images/s98-dark.png) | ![R65 with a rainbow](docs/images/r65-light.png) |

## Keyboards

| | RK R65 | RK S98 |
|---|---|---|
| USB | 342D:E453 | 258A:022B and the other regions |
| Layout on the drawing | US | Spanish |
| Keys, also with Fn | Yes | Yes |
| Knob | Yes | No |
| Lights | Yes | Yes |
| A color for each key | Only with a custom firmware, not included here | Yes |
| Clock on the screen | - | Yes |
| Image or GIF on the screen | - | Yes |
| Idle time and bounce filter | - | Yes |

Both were tried on real keyboards: an R65, and a Spanish S98 with firmware 7001. On the S98, new keys and the image for the screen were only checked with a simulated keyboard so far, and so were its other regions.

## Use it

1. Close VIA and the RK software. Two programs can confuse each other.
2. Plug the keyboard in with a data cable. On the R65, set the switch on the back to the center. On the S98, choose USB on its screen.
3. Press **Connect keyboard** and choose it.

The cable is only for setting it up: what you apply stays in the keyboard and works over Bluetooth and 2.4 GHz too.

## Safety and privacy

- Nothing is written until you press Apply, Save, Send or Reset. The clock of the S98 is the one exception, and it can be turned off.
- Only a short list of commands can be sent. The ones that erase or update the firmware are not in it, and the tests check that.
- Settings are read again after writing them, to make sure they stayed.
- A content security policy blocks every network request of the page. Profiles stay in your browser: export them, or turn on the automatic backup, before clearing its data.

## Limits

- It needs Chrome, Edge or another browser with WebHID. Firefox and Safari do not have it.
- The S98 does not tell the color of each key. Keytelier remembers the last ones it sent.
- Plug the S98 into a port of the computer, not a hub. Through a slow port it works, but it cannot check that new keys stayed.
- The preview of the lights is an imitation: timing and random colors differ from the real ones.
- Macros are neither read nor changed.

## Develop

Needs Node.js 22 or newer.

```sh
npm install
npm test         # with simulated keyboards
npm start        # http://localhost:5265
npm run build    # writes dist/index.html, the whole app in one file
```

| Path | What is there |
|---|---|
| `src/device/` | Talking to the keyboards: what may be sent, reading and writing |
| `src/keyboards/` | One file for each keyboard |
| `src/setup.js`, `src/profiles.js` | What a profile holds, how it changes and how it is stored |
| `src/effects.js` | Preview of the lights |
| `src/ui/` | Screens and styles |
| `src/locales/` | Texts, one file for each language |
| `tests/` | Tests and the simulated keyboards |

To add one, read [Adding a keyboard](docs/ADDING_A_KEYBOARD.md).

## Credits and license

Made by [Bergoblin](https://github.com/bergoblin). Copyright 2026, under the [GNU General Public License, version 3](LICENSE).

The code was written for this project. The R65 is reached through the public VIA protocol. The messages of the S98 have no official documentation: they were learned from the notes of the projects SpareKey, RK-S98 Studio and RK Studio, without using their code, and by testing on a real one. The page includes three fonts under the SIL Open Font License: see [third-party notices](THIRD_PARTY.md).

Keytelier is not affiliated with Royal Kludge. RK and the names of its keyboards belong to their owner.
