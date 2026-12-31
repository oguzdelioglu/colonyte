# The trailer

The trailer is made by scripts: the game films itself, the music is computed, and an editor that runs in a browser cuts
everything together. When the game looks better one day, three commands make a new trailer.

```sh
node scripts/trailer/record.ts --format=wide   # films all shots: wide, tall or feed
node scripts/trailer/music/score.ts            # computes the music and the sounds
node scripts/trailer/cut.ts                    # cuts all formats in both languages
```

It needs Google Chrome and [ffmpeg](https://ffmpeg.org). Everything lands in `.shots/trailer`, which is not part of the
repository. Nothing plays a sound.

| Format | Size        | For                                   |
| ------ | ----------- | ------------------------------------- |
| `wide` | 1920 × 1080 | X, YouTube                            |
| `tall` | 1080 × 1920 | Reels, TikTok, Shorts, stories        |
| `feed` | 1080 × 1350 | Posts on Instagram, Facebook, LinkedIn |

## Filming

Every shot gets its own game server and its own browser, and both run on a slowed clock. So the picture is twice as fine
as the finished video, and no frame is late. The bees with names are real connections to that server (`cast.ts`).

- `shots.ts`: how each shot is prepared, and how its camera moves
- `formation.ts`: the flight of the named players
- `portrait.ts`: the close-ups, with the renderer of the start screen
- `cameras.ts`, `optics.ts`: tools for the cameras; one camera serves all formats
- `record.ts`, `recorder.ts`, `screens.ts`: record the picture of the game, or the whole page with its texts

`record.ts --draft hatch frog` films single shots quickly and puts a sheet with some frames beside them.

## Cutting

- `timeline.ts`: when everything happens; pictures and music share these times
- `script.ts`: which recording is seen when, and how it looks
- `texts.ts`: all texts in English and Turkish
- `edit/`: the editor: colours and transitions (`compositor.ts`), texts and drawings (`acts.ts`, `board.ts`, `devices.ts`)
- `music/`: instruments, effects and the score

`cut.ts --format=wide --language=en --still=12,24.5` makes single pictures instead of the video.
`cut.ts --format=wide --scale=2` makes the video in 4K.
