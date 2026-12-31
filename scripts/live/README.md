# Live videos

These videos show the game as a player sees and hears it: the screen of the player with its display, at normal speed and
without a cut. The trailer in `scripts/trailer` is a film with its own cameras; this is gameplay.

```sh
node scripts/live/record.ts --sheet party                          # one take: party, raid or squad
node scripts/live/record.ts --format=tall --language=tr raid       # on a phone, in Turkish
node scripts/trailer/music/score.ts --stems                        # once: the music of the trailer, by instruments
node scripts/live/cut.ts                                           # captions, music and the last picture
```

It needs Google Chrome, [ffmpeg](https://ffmpeg.org) and the finished trailer, whose last picture ends these videos as
well. Everything lands in `.shots/live`, which is not part of the repository. Nothing plays a sound.

| Scene   | What happens                                                                   | Screens               |
| ------- | ------------------------------------------------------------------------------ | --------------------- |
| `party` | An invitation, a hornet attacks the party, and all of them bring it down       | Mira                  |
| `raid`  | A hornet catches a bee, fights the others and looks at the ranking             | Vex                   |
| `squad` | The same fight as in `party`, on four screens at once                          | Mira, Luna, Kaan, Vex |

## How it works

Every take gets its own game server. Up to four players have a real browser whose tab is recorded; the others are real
connections without a screen. All of them are steered by scripts, so nobody on these videos is a person who happened to
be online. Do not claim that in a post.

- `scenes.ts`: who takes part and what happens when; `cue` marks the moments for the captions
- `crew.ts`: the roles of the players: escort, strike, hold on, tear itself about …
- `pilot.ts`: the hands of a recorded player: keys, and a view that turns the way a person turns it
- `studio.ts`: the server, the browsers and their players
- `tab-recorder.ts`: records a tab together with the sound of the game
- `texts.ts`, `labels.ts`: the captions in English and Turkish
- `cut.ts`: puts everything together

The fights are not rehearsed blow by blow, so every take is a little different. `--sheet` puts a picture with one frame
per second beside the recording: look at it, and record again when a fight went badly.
