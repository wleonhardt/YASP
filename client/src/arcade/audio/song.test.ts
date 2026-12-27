import { describe, expect, it } from "vitest";
import { ARCADE_THEME_IDS } from "../themes/registry";
import { arrange, type SongData } from "./song";

const files = import.meta.glob("../../../public/audio/music/*/*", { query: "?url", import: "default" });
const songs = import.meta.glob<SongData>("../../../public/audio/music/*/song.json", {
  import: "default",
});

describe("shipped songs", () => {
  it.each(ARCADE_THEME_IDS)("%s has every sprite it plays", async (theme) => {
    const folder = `../../../public/audio/music/${theme}/`;
    const data = await songs[`${folder}song.json`]();

    const sprites = new Set(Object.values(data.instruments).map(({ sprite }) => sprite));
    sprites.add("room");
    if (data.room2) {
      sprites.add("room2");
    }
    if (data.bed) {
      sprites.add("bed");
    }
    for (const sprite of sprites) {
      expect(files).toHaveProperty([`${folder}${sprite}.m4a`]);
    }
  });
});

describe("arrange", () => {
  const song = {
    parts: {
      lead: {
        notes: [
          [0, 1, 60, 80],
          [4, 1, 62, 80],
          [8, 1, 64, 80],
        ],
      },
      bass: { notes: [[0, 1, 36, 80]] },
    },
    alts: [
      { at: 0, to: 4, parts: { lead: { notes: [[0, 1, 70, 80]] } } },
      { at: 4, to: 8, parts: { lead: { notes: [[4, 1, 72, 80]] } } },
    ],
  } as unknown as SongData;

  const leadPitches = (pass: number) =>
    arrange(song, pass)
      .lead.notes.map(([start, , pitch]) => [start, pitch])
      .sort((a, b) => a[0] - b[0])
      .map(([, pitch]) => pitch);

  it("plays the song as written first, then swaps in its alternate phrases by turns", () => {
    expect(leadPitches(0)).toEqual([60, 62, 64]);
    expect(leadPitches(1)).toEqual([70, 62, 64]);
    expect(leadPitches(2)).toEqual([60, 72, 64]);
    expect(leadPitches(3)).toEqual([70, 72, 64]);
    expect(leadPitches(4)).toEqual([60, 62, 64]);
  });

  it("leaves parts without an alternate phrase alone", () => {
    expect(arrange(song, 3).bass.notes).toEqual([[0, 1, 36, 80]]);
  });
});
