<p align="center"><a href="https://colonyte.com"><img src=".github/media/banner.webp" alt="COLONYTE: live the life of a bee" width="100%"></a></p>

<p align="center">
  <a href="https://colonyte.com"><b>Play now</b></a> &nbsp;·&nbsp;
  <a href="https://colonyte.com/guide/">Game guide</a> &nbsp;·&nbsp;
  <a href="https://colonyte.com/privacy/">Privacy</a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">Contribute</a> &nbsp;·&nbsp;
  <a href="README.tr.md">Türkçe</a>
</p>

COLONYTE is a multiplayer survival game that runs in the browser. You hatch in a comb cell and live a worker bee's life: clean cells, feed larvae, build comb, guard the entrance and fly out to the flowers. The other bees in your hive can be real players, and so can the hornet at the gate.

There is nothing to install and nothing to sign up for. Type a name and you are in the hive.

<p align="center"><img src=".github/media/play.webp" alt="A bee crossing the meadow, the queen on the comb, a bee in the lavender, a hornet" width="720"></p>

## What you do

- **Live a whole life.** One bee day takes 4 minutes, a life takes 168 minutes of play. You start as a cleaner and grow into nurse, builder, guard and forager. Your bee sleeps in its cell while you are away.
- **Always have something else to do.** No two tasks in a row ask for the same movement, and seven of ten lead out of the hive: take young bees on their first flight, cut a bee out of a spider's web, follow the fireflies through the night. At home you sniff out the robber among the bees at the entrance, or drive a beetle into a corner of the comb.
- **Raise a lineage.** Bees die, your lineage stays. Everything you earn raises its level for good, and three goals a week add to it. Each level gives a point for the tree of inheritance, and every new life can share them out differently. The lives you have lived stay in an album, and a notebook keeps the first time of everything.
- **Work for one colony.** Nectar, pollen, brood, comb and temperature are shared by everyone. The queen lays as well as you feed her, and the one who follows her is raised by you, with royal jelly.
- **Live through its year.** A year takes four hours. When the hive is full, the old queen leaves with a swarm, and you guard her on the way to a hollow tree. Winter brings snow, nights of frost and a hungry mouse, and the stored honey decides how the colony gets through it.
- **Talk like bees, or type.** Dance on the comb and the bees behind you learn the direction and distance of your flowers. The chat has a channel for everyone, one for each side, one for your party, one for your family, and the news of the meadow.
- **Form a party.** Up to six players of one side see each other everywhere, on the screen, on the compass and on the map. Invite players nearby or send a friend the link.
- **Do things together.** There are ten activities for two: you carry a twig that neither of you could lift alone, gather at night by the light of the other one's lantern, or one of you lures the lizard and the other one strikes. Three friendly contests and three adventures in four chapters come on top, and the key J shows what is possible right now. The bond between you grows over months and outlives every bee.
- **Found a family.** Up to twelve players stay together for good: with a name, a seal, and a corner in the comb where everybody who is not playing sleeps. Each week brings a goal for the whole family, and the families have a league of their own.
- **Share the screen.** Two people play side by side at one computer or television, with the keyboard and a gamepad or with two gamepads. They have the same tasks, and whatever one of them does counts for both. With a shared pair of earphones, each of them hears only their own bee. A whole family can use the same browser, and small children get a profile without a chat.
- **Keep your friends.** Add the players you like and see when they are in the game. You choose who may invite you, and you can block a player.
- **Hunt and be hunted.** Mantises wait in the lavender, frogs on the pond, lizards on the poppy slope. Dodge at the right moment and strike back.
- **Beat the hornet together.** One bee cannot. Eight bees that cling to it and shiver can: the ball passes 44 °C and the hornet dies.
- **Or be the hornet.** Every few players open one more place for a hornet, and bots keep seven bees for each of them. Your nest is founded in spring, grows storey by storey with the prey you bring, and ends with the frost.
- **Race in the Honey League.** Every task earns points. While you play, the league shows your place and whom you can pass next. The first hundred carry a badge beside their name. The weekly ranking starts from zero each Monday, and only real players are in it. The best of the week wears a crown for seven days, and the champions of every week and every year are remembered.
- **Play the way you like.** Keyboard and mouse, touch screen or gamepad. Every text shows the keys of the device in your hands, and your bee is on all your devices.

<table>
  <tr>
    <td><img src="client/src/guide/img/cells.webp" alt="Brood cells"></td>
    <td><img src="client/src/guide/img/zone2.webp" alt="Poppy slope"></td>
    <td><img src="client/src/guide/img/mantis.webp" alt="Mantis"></td>
  </tr>
  <tr>
    <td><img src="client/src/guide/img/frog.webp" alt="Frog on a lily pad"></td>
    <td><img src="client/src/guide/img/zone1.webp" alt="Lavender field"></td>
    <td><img src="client/src/guide/img/spider.webp" alt="Orb web"></td>
  </tr>
  <tr>
    <td><img src="client/src/guide/img/swarm.webp" alt="A swarm of thousands of bees leaves the hive tree"></td>
    <td><img src="client/src/guide/img/winter.webp" alt="A bee on the snow in front of the hive"></td>
    <td><img src="client/src/guide/img/nest-comb.webp" alt="Hornets on the paper comb in their hollow log"></td>
  </tr>
  <tr>
    <td colspan="3"><img src="client/src/guide/img/lights.webp" alt="A bee follows a row of fireflies over the meadow at night"></td>
  </tr>
  <tr>
    <td colspan="3"><img src="client/src/guide/img/couch-en.webp" alt="Two players at one screen with one task: one above the clover, the other one on the comb"></td>
  </tr>
  <tr>
    <td colspan="3"><img src="client/src/guide/img/family-en.webp" alt="The corner of a family in the comb: a wax seal, lit cells around it, and eight sleeping bees"></td>
  </tr>
</table>

The [game guide](https://colonyte.com/guide/) explains every task, animal, zone and season.

## Run it locally

You need Node.js 24 or newer (26 is used here) and a browser with WebGL 2.

```sh
git clone https://github.com/oguzdelioglu/colonyte.git
cd colonyte
npm ci
npm run dev
```

Open <http://localhost:5173>. The game server runs next to it on port 8787. To let people on your own network join, use `npm run play` instead; it builds the game and prints the addresses.

### The admin page

Start the server with a password of at least 12 characters, for example `ADMIN_PASSWORD=<your password> npm run dev`, and open `/admin/`. Without the variable the page stays closed. `npm run deploy` creates a random password on the server, in the file `admin.env` beside the compose file; it is never printed.

### Signing in

Players can keep their progress with Google, Apple, Steam or a code by e-mail. Each way appears only when the server knows its values, which are listed in `server/login/settings.ts`; without a `LOGIN_SECRET` there are none. On the server they stand in `login.env` beside the compose file. `npm run deploy` creates that file once, with a random secret. **Keep a copy of this secret in a safe place:** all stored logins depend on it, and without it nobody can sign in to an old account.

## How it is built

The game uses its own WebGL 2 engine and has **one runtime dependency**, [`ws`](https://github.com/websockets/ws). There are no model, texture or sound files: bees, flowers, comb, bark, wings and wing hum are all generated by code when the game starts.

| Part | How it works |
|---|---|
| Bees | One skinned mesh per species with jointed legs, inverse kinematics on every surface, individual hairs and levels of detail. All bees at the same level are drawn in one instanced call. |
| Comb | Cells are traced in the fragment shader, so the cost does not depend on how many there are. |
| World | A 40 × 40 m meadow at 1 unit = 1 cm, built from the same code on client and server and compared by checksum when you join. |
| Server | Authoritative Node.js simulation at 30 Hz. Clients send only input. Snapshots go out 15 times a second as binary messages, limited to what is near you. |
| Your own bee | Predicted locally with the server's movement code and reconciled, so it reacts at once even on a slow connection. |
| Two players | The page `/couch/` shows the whole game twice, in two frames of the same origin. It alone reads the gamepads and hands each one to its half, so whatever works for one player works for two. |
| Guard | Every message is checked against its exact shape. Connections, players and new lives are limited for each network, and nonsense or floods lead to a ban for a while. |
| Bots | Use the same input interface as players. They fill the hive and leave as people join. Those with a name carry the mark “bot” and are never ranked. |
| Admin page | `/admin/` shows live who is connected and where, and every player with filters, lives and visits, with kicks, bans and the number of bots. Messages and names that players have reported wait there, each with what is left of its 24 hours. Visits hold the internet address and are deleted after 30 days. It exists only when the server has an `ADMIN_PASSWORD`. |
| Saves | SQLite through `node:sqlite`. Each of your devices keeps its own key to your bee; a code brings it back when all of them are lost, and so does a login, of which the database knows only a keyed fingerprint. Whoever wants to be forgotten deletes the account in the settings or on a page of its own, and a restored copy of the database does not bring it back. |
| Updates | After an update a page of the website loads itself again. An app from a store would keep its files for a while, so the server also speaks with older versions: messages change only by addition, and the tests play with the real files of the oldest one. |

With 200 simulated players, the most that fit into the game, a server step took 4.6 ms on average and 8.9 ms at the 99th percentile on an Apple M3 Max. Each client received about 8.5 KB per second.

```
client/src/
  engine/   WebGL 2 pipeline, light, shadows, quality levels
  bee/      anatomy, skeleton, inverse kinematics, animation, hair, wings
  world/    terrain, grass, flowers, hive, water, animals, weather
  game/     camera, input, prediction, task guidance
  ui/       menu, HUD, settings
  couch/    the page around two players at one screen
  platform/ what an app from a store does differently from a browser
  i18n/     all texts: English is the source, Turkish the second language
  guide/    the game guide, filled from the game's own data at build time
  legal/    privacy policy, terms of use, and the page that deletes an account
  admin/    the admin page
shared/     rules, movement, protocol and world, used by both sides
server/     simulation, colony, combat, tasks, bots, storage
tests/      unit, browser, load, image comparison and long-run simulation
```

## Tests

```sh
npm run check       # formatter, linter and types
npm test            # unit tests
npm run e2e         # the complete game in a real browser
npm run load        # 200 simulated players
```

[CONTRIBUTING.md](CONTRIBUTING.md) lists the other suites. Browser tests need Google Chrome. They open no window and make no sound.

## Contribute

Bug reports, ideas, code and translations are welcome.

1. Report problems and propose features in the [issues](https://github.com/oguzdelioglu/colonyte/issues). Agree on larger changes there before you start.
2. Fork the repository, make the change and open a pull request.
3. Before a pull request is merged, its authors sign a document that assigns the economic rights in that contribution to the owner. There is no payment. Opening a pull request alone transfers nothing.

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [CLA.md](CLA.md) before you send code. Report security problems privately as described in [SECURITY.md](SECURITY.md).

## License

COLONYTE is **source-available for non-commercial use**. It is not open source in the OSI sense, because the [LICENSE](LICENSE) restricts what you may do with the code.

| You may | You may not without written permission |
|---|---|
| read and study the code | sell, rent or monetize the game or parts of it |
| run it privately, also with friends on your own network | publish a clone, a rebranded version or a derivative game |
| change it for yourself and for testing | host a public server or distribute modified versions |
| send improvements as pull requests | reuse the art, sound, name or logo elsewhere |

This table is a summary; the LICENSE is what counts. [ASSETS.md](ASSETS.md) lists the protected material. Third-party components keep their own licenses, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
