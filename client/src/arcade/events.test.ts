import type { PublicParticipant, PublicRoomState } from "@yasp/shared";
import { describe, expect, it } from "vitest";
import { makePublicRoomState } from "../test/roomState";
import { diffRoomState } from "./events";

function participant(id: string, overrides: Partial<PublicParticipant> = {}): PublicParticipant {
  return {
    id,
    name: id,
    role: "voter",
    connected: true,
    hasVoted: false,
    isSelf: id === "me",
    isModerator: id === "me",
    ...overrides,
  };
}

function room(overrides: Partial<PublicRoomState> = {}): PublicRoomState {
  return makePublicRoomState({ participants: [participant("me"), participant("bob")], ...overrides });
}

describe("diffRoomState", () => {
  it("reports nothing when nothing changed", () => {
    expect(diffRoomState(room(), room())).toEqual([]);
  });

  it("reports another participant's vote", () => {
    const next = room({ participants: [participant("me"), participant("bob", { hasVoted: true })] });

    expect(diffRoomState(room(), next)).toEqual([{ type: "vote_cast", participantId: "bob" }]);
  });

  it("reports my own vote, and a changed vote, as self_vote only", () => {
    const voted = room({
      participants: [participant("me", { hasVoted: true }), participant("bob")],
      me: { ...room().me, ownVote: "5" },
    });
    const changed = { ...voted, me: { ...voted.me, ownVote: "8" } };

    expect(diffRoomState(room(), voted)).toEqual([{ type: "self_vote" }]);
    expect(diffRoomState(voted, changed)).toEqual([{ type: "self_vote" }]);
  });

  it("does not report a cleared vote", () => {
    const voted = room({ me: { ...room().me, ownVote: "5" } });

    expect(diffRoomState(voted, room())).toEqual([]);
  });

  it("reports a consensus reveal", () => {
    const next = room({
      revealed: true,
      votes: { me: "5", bob: "5" },
      stats: {
        totalVotes: 2,
        numericAverage: 5,
        arithmeticMean: 5,
        distribution: { "5": 2 },
        consensus: true,
        mostCommon: "5",
      },
    });

    expect(diffRoomState(room(), next)).toEqual([{ type: "reveal", outcome: "consensus" }]);
  });

  it("reports a split reveal when votes are three or more cards apart", () => {
    const stats = {
      totalVotes: 2,
      numericAverage: 5,
      arithmeticMean: 5,
      distribution: {},
      consensus: false,
      mostCommon: null,
    };
    const near = room({ revealed: true, votes: { me: "3", bob: "8" }, stats });
    const far = room({ revealed: true, votes: { me: "2", bob: "8" }, stats });

    expect(diffRoomState(room(), near)).toEqual([{ type: "reveal", outcome: "mixed" }]);
    expect(diffRoomState(room(), far)).toEqual([{ type: "reveal", outcome: "split" }]);
  });

  it("reports the reveal once, not on every later update", () => {
    const revealed = room({ revealed: true, votes: { me: "5", bob: "8" } });

    expect(diffRoomState(revealed, { ...revealed, currentStoryLabel: "Next" })).toEqual([]);
  });

  it("reports a new round and no vote noise from the reset", () => {
    const revealed = room({
      revealed: true,
      participants: [participant("me", { hasVoted: true }), participant("bob", { hasVoted: true })],
    });

    expect(diffRoomState(revealed, room({ roundNumber: 2 }))).toEqual([{ type: "round_start" }]);
  });

  it("reports people arriving and leaving, including by disconnect", () => {
    const withCara = room({ participants: [participant("me"), participant("bob"), participant("cara")] });
    const bobOffline = room({ participants: [participant("me"), participant("bob", { connected: false })] });

    expect(diffRoomState(room(), withCara)).toEqual([{ type: "player_joined", participantId: "cara" }]);
    expect(diffRoomState(withCara, room())).toEqual([{ type: "player_left", participantId: "cara" }]);
    expect(diffRoomState(room(), bobOffline)).toEqual([{ type: "player_left", participantId: "bob" }]);
    expect(diffRoomState(bobOffline, room())).toEqual([{ type: "player_joined", participantId: "bob" }]);
  });

  it("does not treat someone who arrives already voted as casting a vote", () => {
    const next = room({
      participants: [participant("me"), participant("bob"), participant("cara", { hasVoted: true })],
    });

    expect(diffRoomState(room(), next)).toEqual([{ type: "player_joined", participantId: "cara" }]);
  });

  it("reports the timer running out once, and each honk", () => {
    const timer = room().timer;
    const done = room({ timer: { ...timer, remainingSeconds: 0, completedAt: 1000 } });
    const honked = room({ timer: { ...timer, lastHonkAt: 2000 } });
    const honkedAgain = room({ timer: { ...timer, lastHonkAt: 9000 } });

    expect(diffRoomState(room(), done)).toEqual([{ type: "timer_done" }]);
    expect(diffRoomState(done, done)).toEqual([]);
    expect(diffRoomState(done, room())).toEqual([]);
    expect(diffRoomState(room(), honked)).toEqual([{ type: "honk" }]);
    expect(diffRoomState(honked, honkedAgain)).toEqual([{ type: "honk" }]);
  });

  it("reports nothing across two different rooms", () => {
    expect(diffRoomState(room(), room({ id: "OTHER1", roundNumber: 4 }))).toEqual([]);
  });
});
