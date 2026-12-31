import { describe, expect, it, vi } from "vitest";
import type { PublicRoomState } from "@yasp/shared";
import { makePublicRoomState } from "../test/roomState";
import {
  buildRoundReport,
  formatExportFilename,
  sessionToCsv,
  sessionToPlainText,
  sessionToJson,
  toCsv,
  toJson,
  toPlainTextSummary,
  writeTextToClipboard,
} from "./roundReport";

function revealedState(overrides: Partial<PublicRoomState> = {}): PublicRoomState {
  return makePublicRoomState({
    id: "ROOM01",
    roundNumber: 3,
    revealed: true,
    participants: [
      {
        id: "me",
        name: "Alice",
        role: "voter",
        connected: true,
        hasVoted: true,
        isSelf: true,
        isModerator: true,
      },
      {
        id: "p2",
        name: "Bob",
        role: "voter",
        connected: true,
        hasVoted: true,
        isSelf: false,
        isModerator: false,
      },
      {
        id: "p3",
        name: "Carol",
        role: "voter",
        connected: true,
        hasVoted: true,
        isSelf: false,
        isModerator: false,
      },
      {
        id: "p4",
        name: "Dan",
        role: "spectator",
        connected: true,
        hasVoted: false,
        isSelf: false,
        isModerator: false,
      },
    ],
    votes: { me: "3", p2: "5", p3: "5" },
    stats: {
      totalVotes: 3,
      numericAverage: 5,
      arithmeticMean: 13 / 3,
      distribution: { "3": 1, "5": 2 },
      consensus: false,
      mostCommon: "5",
    },
    ...overrides,
  });
}

describe("buildRoundReport", () => {
  it("exports the names, votes, story and timestamp at reveal after the roster changes", () => {
    const state = revealedState();
    if (!state.stats) throw new Error("Missing stats");
    state.sessionRounds = [
      {
        roundNumber: state.roundNumber,
        attemptNumber: 2,
        storyLabel: "Checkout",
        revealedAt: 1234,
        deck: state.deck,
        stats: state.stats,
        participants: state.participants.map((p) => ({
          participantId: p.id,
          name: p.name,
          role: p.role,
          vote: state.votes?.[p.id] ?? null,
          connected: true,
        })),
      },
    ];
    state.participants = [{ ...state.participants[0], name: "New name" }];
    const report = buildRoundReport(state, 5678);
    if (!report) throw new Error("Missing report");
    expect(report.revealedAt).toBe(1234);
    expect(report.attemptNumber).toBe(2);
    expect(formatExportFilename(report, "csv")).toContain("-r3-a2-");
    expect(report.voters.map((v) => v.name)).toEqual(["Alice", "Bob", "Carol"]);
    expect(toCsv(report)).toContain(`Checkout,Bob,voter,5,${13 / 3},5`);
    expect(JSON.parse(toJson(report))).toMatchObject({
      stats: { numericAverage: 5, arithmeticMean: 13 / 3 },
    });
    expect(JSON.parse(sessionToJson(state.sessionRounds))).toMatchObject([
      { stats: { numericAverage: 5, arithmeticMean: 13 / 3 } },
    ]);
    const [header, firstRow] = sessionToCsv(state.sessionRounds, "en")
      .split("\r\n")
      .map((row) => row.split(","));
    expect(firstRow[header.indexOf("attempt_number")]).toBe("2");
    expect(firstRow[header.indexOf("average")]).toBe("5");
    expect(firstRow[header.indexOf("arithmetic_mean")]).toBe(String(13 / 3));
    const copy = sessionToPlainText(state.sessionRounds, state.id, "en", (key) => key);
    expect(copy).toContain("room.average: 4.33333");
    expect(copy).toContain("room.nearestCard: 5");
    expect(toJson(report)).not.toContain("New name");
  });

  it("returns null when the round is not revealed", () => {
    expect(buildRoundReport(makePublicRoomState({ revealed: false }), 0)).toBeNull();
  });

  it("snapshots voters sorted by name with numeric/spectator flags", () => {
    const report = buildRoundReport(revealedState(), 1_700_000_000_000);
    expect(report).not.toBeNull();
    expect(report?.voters.map((v) => v.name)).toEqual(["Alice", "Bob", "Carol"]);
    expect(report?.voters.map((v) => v.vote)).toEqual(["3", "5", "5"]);
    expect(report?.voters.every((v) => v.voteIsNumeric)).toBe(true);
  });

  it("includes the current story label when one is set", () => {
    const report = buildRoundReport(revealedState({ currentStoryLabel: "Checkout total" }), 0);
    expect(report?.storyLabel).toBe("Checkout total");
  });

  it("computes median, spread, and sorted distribution", () => {
    const report = buildRoundReport(revealedState(), 1_700_000_000_000);
    expect(report?.stats.median).toBe(5);
    expect(report?.stats.spread).toBe(2);
    expect(report?.stats.distribution.map((d) => d.value)).toEqual(["5", "3"]);
    expect(report?.stats.mostCommon).toBe("5");
    expect(report?.stats.consensus).toBe(false);
    expect(report?.stats.totalVotes).toBe(3);
  });

  it("marks non-numeric votes as non-numeric", () => {
    const state = revealedState({
      votes: { me: "?", p2: "5", p3: "XL" },
      stats: {
        totalVotes: 3,
        numericAverage: 5,
        arithmeticMean: 5,
        distribution: { "?": 1, "5": 1, XL: 1 },
        consensus: false,
        mostCommon: null,
      },
    });
    const report = buildRoundReport(state, 0);
    const alice = report?.voters.find((v) => v.name === "Alice");
    const carol = report?.voters.find((v) => v.name === "Carol");
    expect(alice?.voteIsNumeric).toBe(false);
    expect(carol?.voteIsNumeric).toBe(false);
  });
});

describe("toCsv", () => {
  it("produces RFC-ish CSV with header and escaped fields", () => {
    const report = buildRoundReport(revealedState(), 0);
    const csv = toCsv(report!);
    expect(csv.split("\r\n")[0]).toBe("Story,Participant,Role,Vote,Arithmetic Mean,Nearest Card,Attempt");
    expect(csv).toContain(",Alice,voter,3");
    expect(csv).toContain(",Bob,voter,5");
  });

  it("escapes names containing commas and quotes", () => {
    const state = revealedState({
      participants: [
        {
          id: "me",
          name: 'Alice, "A"',
          role: "voter",
          connected: true,
          hasVoted: true,
          isSelf: true,
          isModerator: true,
        },
      ],
      votes: { me: "3" },
      stats: {
        totalVotes: 1,
        numericAverage: 3,
        arithmeticMean: 3,
        distribution: { "3": 1 },
        consensus: true,
        mostCommon: "3",
      },
    });
    const csv = toCsv(buildRoundReport(state, 0)!);
    expect(csv).toContain(',"Alice, ""A""",voter,3');
  });
});

describe("toJson", () => {
  it("produces pretty-printed JSON with snapshot fields", () => {
    const report = buildRoundReport(revealedState(), 1_700_000_000_000)!;
    const json = toJson(report);
    const parsed = JSON.parse(json);
    expect(parsed.roomId).toBe("ROOM01");
    expect(parsed.roundNumber).toBe(3);
    expect(parsed.storyLabel).toBeNull();
    expect(parsed.revealedAt).toBe(1_700_000_000_000);
    expect(parsed.voters).toHaveLength(3);
    expect(parsed.stats.mostCommon).toBe("5");
  });
});

describe("formatExportFilename", () => {
  it("uses a date-stamped name per extension", () => {
    const report = buildRoundReport(revealedState(), Date.UTC(2026, 3, 15, 14, 30))!;
    expect(formatExportFilename(report, "csv")).toMatch(/^yasp-round-ROOM01-r3-.*\.csv$/);
    expect(formatExportFilename(report, "json")).toMatch(/^yasp-round-ROOM01-r3-.*\.json$/);
  });
});

describe("toPlainTextSummary", () => {
  it("formats a compact plain-text summary for clipboard use", () => {
    const summary = toPlainTextSummary({
      heading: "Round summary",
      meta: "Round 3 • Revealed 2:30 PM",
      story: "Story: Checkout total",
      deck: "Deck: Fibonacci",
      stats: [
        { label: "Average", value: "4" },
        { label: "Median", value: "4" },
        { label: "Most common", value: "Tie" },
        { label: "Consensus", value: "Tie" },
      ],
      votesHeading: "Votes",
      votes: ["Alice: 3", "Bob: 5"],
    });

    expect(summary).toContain("Round summary");
    expect(summary).toContain("Story: Checkout total");
    expect(summary).toContain("Average: 4");
    expect(summary).toContain("Votes: Alice: 3; Bob: 5");
  });
});

describe("writeTextToClipboard", () => {
  it("writes text using the provided clipboard implementation", async () => {
    const clipboard = {
      writeText: vi.fn().mockResolvedValue(undefined),
    };

    await writeTextToClipboard("Round summary", clipboard);

    expect(clipboard.writeText).toHaveBeenCalledWith("Round summary");
  });

  it("throws when clipboard access is unavailable", async () => {
    await expect(writeTextToClipboard("Round summary", undefined)).rejects.toThrow(/clipboard unavailable/i);
  });
});
