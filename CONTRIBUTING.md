# Contributing to COLONYTE

Thank you for wanting to improve the game. Please read this page before you start, because this project differs from most repositories on GitHub in two ways:

1. **It is source-available, not open source.** You may read, run and change the code privately and send improvements. You may not publish your own version of the game or use it commercially. The [LICENSE](LICENSE) is what counts; this page only explains it.
2. **Accepted contributions are assigned to the Owner.** Before a pull request is merged, its authors sign a document that transfers the economic copyright in that contribution, including the right to use it commercially. There is no payment. Details are in [CLA.md](CLA.md). If you do not want this, please do not send code; bug reports and ideas are welcome without any signature.

Opening a pull request does not transfer any rights.

## Ways to help

| | Signature needed? |
|---|---|
| Report a bug or propose a feature in an [issue](../../issues) | no |
| Test a pull request, review code, answer questions | no |
| Report a security problem ([SECURITY.md](SECURITY.md), privately) | no |
| Code, shaders, balance values, translations, documentation, tests, original assets | yes, before merging |

Please do not paste code, texts or images into issues with the expectation that they will be used. Send them as a pull request, so that the rights are clear.

## What you can and cannot submit

**Welcome:** bug fixes, performance work, accessibility, mobile and browser compatibility, translations, tests, and features that were agreed in an issue.

**Not accepted:**

- code, images, sounds, fonts or texts from other games or from sources whose license you cannot show;
- material under licenses that would restrict the game as a whole (for example GPL, AGPL, CC BY-NC, CC BY-SA);
- anything that uses other companies' brands or characters;
- advertising, tracking, or calls to outside services;
- secrets, keys, personal data;
- changes to the files that define the license, the contribution rules and the checks (`LICENSE`, `CLA.md`, this file, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `THIRD_PARTY_NOTICES.md`, `ASSETS.md`, `legal/`, `.github/`, `scripts/cla-record.ts`). Open an issue instead.

## Fork and pull request workflow

### 1. Agree on larger changes first

Small fixes need no announcement. For features, balance changes, new dependencies or larger refactoring, open an issue and wait for a maintainer's reply before you invest time.

### 2. Fork and set up

Use GitHub's **Fork** button. Your fork exists only to prepare contributions: do not publish releases, packages or playable builds from it, do not host it publicly, and do not rename it into a game of its own.

You need Node.js 26 (24 or newer works) and a browser with WebGL 2.

```sh
npm ci
npm run dev          # client on http://localhost:5173, game server on port 8787
```

You can play your local version with people you know on your own network, free of charge.

### 3. Make the change

Create a branch, keep the pull request to one topic, and commit with an e-mail address that is linked to your GitHub account. Otherwise the authorship check fails. A `noreply` address from GitHub works and keeps your e-mail private.

Before you push:

```sh
npm run check
npm test
npm run build
```

If you changed something that players see or feel, also run the matching browser test. These tests need an installed Google Chrome. They run without a window and without sound.

| Command | Checks |
|---|---|
| `npm run e2e` | the complete game in the browser |
| `npm run e2e:net` | connection problems and reconnecting |
| `npm run e2e:camera` | camera |
| `npm run e2e:duties` | duties and their markers |
| `npm run e2e:loop` | hunting, evading, traits, events and long trips, played with real keys |
| `npm run e2e:party` | the party: invitations, list, marks, link of a friend |
| `npm run e2e:friends` | friends, blocked players, and who may invite |
| `npm run e2e:chat` | the chat: channels, news, refused messages and the actions beside a name |
| `npm run e2e:admin` | the admin page: sign-in, live list, families, kicks, bans, number of bots |
| `npm run e2e:cling` | bees stay on the body of a flying hornet, on every screen |
| `npm run e2e:away` | players who are away: the question, the rest and the return |
| `npm run e2e:login` | signing in with Google, Apple, Steam and an e-mail, with stand-ins for all four |
| `npm run e2e:account` | one bee on several devices, and the code that brings it back |
| `npm run e2e:lineage` | the lineage: level, tree, notebook, look and album, over two lives |
| `npm run e2e:bond` | two players on two devices: the bond, its gifts, the question and the activities for two |
| `npm run e2e:together` | two players at one screen: the shared task, the strip between the halves and the window with all activities |
| `npm run e2e:activities` | the work for two: nine tasks, each played by two players from its start to its end |
| `npm run e2e:contests` | the friendly contests of two players: countdown, score, and who has won |
| `npm run e2e:adventures` | a story for two from its first chapter to the page in the album |
| `npm run e2e:tasks` | the livelier tasks from start to end: five in the hive, six outside, two at night |
| `npm run e2e:family` | a family: founding, corner on the comb, goals of the week, league, and the return after a month |
| `npm run e2e:swarm` | the swarm: young queens, royal jelly, the flight with the queen, and what happens without her |
| `npm run e2e:winter` | the winter: snow in the entrance, a numb bee, a mouse and a night of frost |
| `npm run e2e:nest` | the nest of the hornets: feeding the larvae and the next storey |
| `npm run e2e:results` | the end of a week and of a year: places, prizes, crown and the board with the champions |
| `npm run e2e:pads` | a life with nothing but a gamepad, every window and every button |
| `npm run e2e:couch` | two players at one screen, the people of a browser, and the layout of halves and televisions |
| `npm run e2e:tour` | tour of the screen for new players |
| `npm run e2e:guide` | game guide and menu links (run `npm run build` first) |
| `npm run e2e:legal` | privacy policy, terms of use, and the page that deletes an account |
| `npm run e2e:consent` | the note about counting, and what is counted after which answer |
| `npm run e2e:update` | an update and a crash of the server while somebody plays |
| `npm run e2e:compat` | older pages with the server of today, and pages of today with newer servers (needs the history of the repository) |
| `npm run e2e:app` | what the game does differently inside of an app from a store |
| `npm run e2e:settings` | every settings tab, live effect and key rebinding |
| `npm run e2e:solid` | collisions match the visible surfaces |
| `npm run e2e:audio` | sound (measured, not audible) |
| `npm run e2e:ears` | two players at one screen: each hears the own bee in one ear (measured, not audible) |
| `npm run e2e:flight` | why a bee cannot take off, and that one press is enough in every case |
| `npm run e2e:comb` | the way to a task on another side of the combs, in words, marks and on the small map |
| `npm run e2e:gathering` | how gathering and unloading show that they are finished, and how a cold friend is warmed |
| `npm run golden` | the original bee still looks the same |
| `npm run load` | server load with 200 simulated players |

### 4. Open the pull request and go through review

Fill in the template. Automated checks run the type check, the unit tests and the build. A second check, `cla/assignment`, stays yellow until the signed documents are recorded. That is normal during review, and there is nothing to sign yet.

A maintainer reviews the change and may ask for corrections or decline it. Not every good change fits the game, and the Owner makes the final decision. When everything is ready, the maintainer accepts the change and confirms the **final commit**. Please do not push anything after that.

### 5. Sign the documents

1. The maintainer sends you two documents: the **Framework Agreement** from [CLA.md](CLA.md) (only the first time) and the **Contribution Assignment Schedule** for this pull request. The Schedule names the pull request, the commit, the files and the patch hash.
2. Compare the commit SHA and the file list with your pull request.
3. Fill in your details, initial **each** of the five rights separately, and sign. Two forms are accepted:
   - by hand on paper, sent as an original to the address that the Owner gives you;
   - with a secure electronic signature based on a qualified certificate under the Turkish Law No. 5070.

   If neither is possible for you, ask before you sign anything else. A checkbox, a comment or a typed name is not enough.
4. Send the documents privately, through the channel that the maintainer names in the pull request. **Never upload them to GitHub.** They contain personal data.
5. If your employer, client or university may have rights in your work, include Annex B. If you are a minor, your legal representative signs too.
6. The Owner countersigns, sends you a copy and records the signature. The registry contains your GitHub login, the commit and a hash of the document, but not your legal name or address.

You can withdraw the pull request at any time before you sign.

### 6. Merge

The check turns green for exactly the commit that you signed, and the maintainer merges that commit. If a commit is added, the check turns red and a new Schedule is needed.

## Code quality

`npm run check` runs the formatter, the linter ([Biome](https://biomejs.dev)) and the type check. CI runs the same. `npm run format` fixes most findings.

- **Language:** everything in the project is written in English: identifiers, comments, test names, tool output, commit messages. Texts for players live only in the locales (see [Languages](#languages)).
- **Names say what a thing is.** `distanceToGate`, not `d2`. Single letters are fine for coordinates (`x`, `y`, `z`), for an index in a short loop, and in GLSL. Booleans read as a statement: `isInside`, `hasCargo`.
- **One statement per line, one declaration per `const`.** No assignment inside a condition or an expression, no comma tricks. Prefer an early `return` to nesting and a small function to a nested ternary.
- **Small functions, focused files.** A function does one thing and usually fits on a screen. When a file passes about 500 lines, look for a part with its own name and move it out.
- **Numbers have names.** Balance values and thresholds are constants with their unit, for example `DODGE_WINDOW_SECONDS`. Values that both sides need are in `shared/`.
- **Comments explain why,** a unit, or a rule of the game. They do not repeat the code. Exported things get a `/** … */` line when the name alone is not enough.
- **TypeScript:** strict, no `any` without a reason, only syntax that Node can run directly (no enums, namespaces or parameter properties).
- **Dependencies:** the game ships with one runtime dependency (`ws`). New ones need approval in an issue first, including development tools.
- **Server authority:** the server never trusts the client. Every new message is validated, limited in rate, and tested with bad input.
- **Data about players:** whoever stores something new, or for longer, changes the privacy policy as well, in every language, and its date in `client/src/legal/facts.ts`. What an account owns is deleted with it (`server/game/erase.ts`).
- **Messages and world:** an app from a store goes on playing for weeks with a newer server. Read [Older versions](#older-versions) before you change a message, the binary format, the world or the way a bee moves.
- **Apps:** whatever an app of a store does differently from a browser goes through `client/src/platform/`. The rest of the game does not ask where it runs.
- **Performance:** no allocations in per-frame code where they can be avoided. Name the device you measured on.
- **Tests:** a bug fix comes with a test that fails without it. Tests make no sound and contact no outside servers.
- **Look of the bee:** the bee is protected by `npm run golden`, which compares it with stored frames. Do not change the reference images.

## Older versions

When the server has a newer version, a page of the website loads itself again. An app from a store cannot do that. It carries its files with it, and until the store has looked at the next version and the player has installed it, the old one plays with the new server. The server is therefore always updated before the apps are, and it takes care of both.

`shared/protocol/messages.ts` has two numbers: `PROTOCOL`, the version of the messages, and `MIN_PROTOCOL`, the oldest one that may still play. For everything in between:

- **Messages change only by addition.** New messages and new fields are always possible. Whoever does not know a message ignores it, and what has an unknown name, such as a new task, look or cause of death, gets a neutral text (`app.unknown`). A field that pages read is never left out, renamed or given another type, and the server never depends on a field that an older page does not send.
- **The binary snapshot grows only at its end.** A field in the middle would move everything behind it.
- **The world is the same on both sides.** An app whose meadow has another `world.digest` cannot play at all. Such a change needs an agreed issue and waits until `MIN_PROTOCOL` rises. The same is true for the way a bee moves, unless older pages keep getting the old values. A few bodies that a page can do without, such as the reeds in the pond, are added after the digest is taken (`shared/world.ts`): an older page bumps into something that it does not show.
- **What an older page cannot show** is not sent to it. A new way to move, for example, is only for pages that know it: `client.origin.protocol >= 15`.
- **`PROTOCOL` rises** with everything that an older page would miss, so that the website loads itself again.
- **`MIN_PROTOCOL` rises** only when every store has had an app of that version for at least 60 days. Whoever is still older is asked to update.

`tests/unit/page-14.ts` is the record of what a page of version 14 needs. Every message of every unit test has to satisfy it. `npm run e2e:compat` plays with the real files of the oldest version, which it builds from the commit `OLDEST_APP`. Both change only when `MIN_PROTOCOL` rises: then a record of that version takes the place of the old one.

## Languages

English is the source language, Turkish is the second one. All texts are in `client/src/i18n/locales/<language>/` (game), `client/src/guide/locales/<language>.ts` (guide) and `client/src/legal/locales/<language>.ts` (privacy policy, terms of use, deleting an account).

- **Change a text:** edit it in the English file and in every other language.
- **Add a text:** add the key to the English file. The type check then names every language that misses it. Use it with `t('area.name', { placeholder: value })`.
- **Placeholders** have readable names, such as `{name}`. `{use}`, `{dash}` and other key names turn into the player's key or touch button.
- **Counts** take plural forms: `{ one: '{n} bee', other: '{n} bees' }`. Numbers are written in the format of the language.
- **Add a language:** copy `locales/en`, `guide/locales/en.ts` and `legal/locales/en.ts`, translate them, add a line to the three files `languages.ts` in `client/src/i18n/`, `client/src/guide/` and `client/src/legal/`, and add the pages at the addresses that you have given there, as copies of `client/guide/index.html` and `client/privacy/index.html`.

`tests/unit/i18n.test.ts` checks that keys, placeholders and names from the rules match, that no text is unused, and that no text for players hides in the code.

## AI-assisted contributions

AI tools are allowed under these conditions:

- say in the pull request which tool you used and for which parts;
- you have read, understood and tested every line, and you can explain it in review;
- the output does not reproduce recognizable code or images of others, and the terms of the tool allow this use;
- you are the author of the commits. A tool does not sign and cannot assign rights.

In many countries, purely machine-generated material has no copyright or an unclear status. That is why the Schedule asks for the AI-generated parts. A maintainer may decline contributions that consist mostly of generated material.

## Third-party assets and dependencies

List everything that you did not create yourself, with source, author, license and a link. Licenses that usually work are MIT, BSD, ISC, Apache-2.0, Zlib, CC0 and, for fonts, OFL 1.1. The maintainer adds the notice to [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Third-party material keeps its license and is not covered by the assignment.

## Reporting bugs

Use the bug report form. Good reports contain the steps, what you expected, what happened, the device, the browser and, if possible, a short video. Remove account codes and other private data from screenshots. Report security problems and exploitable cheats privately ([SECURITY.md](SECURITY.md)).

## Proposing features

Use the feature form. Describe the problem or the experience first and the solution second. Ideas are not protected by copyright: the Project may develop a similar idea on its own, without any claim by the person who proposed it.

## What stays forbidden

Contributing does not extend your rights under the license. Without the Owner's prior signed authorization, no one may sell or monetize the game or parts of it, publish a clone, rebranded version or derivative game, host a public server, or reuse the art, sound, name or logo in other projects. For permission, [open an issue](https://github.com/oguzdelioglu/colonyte/issues/new/choose).

## Conduct

Everyone follows the [Code of Conduct](CODE_OF_CONDUCT.md).
