# ADR 0007 · Bound round commands and frozen results

Status: Accepted

## Context

A display round number survives a reset and a re-open. Commands sent from an
earlier view could therefore change a later estimate. Scheduled callbacks
can already be in the mutation queue when their timeout is cancelled.
Recomputing a revealed result from live membership also changed decisions
after participants left.

## Decision

Use the existing ephemeral session snapshot as the result at reveal. Keep
attendance current. The latest matching snapshot supplies votes, names,
statistics and reveal time for discussion and export.

Publish a positive integer `roundRevision` in each public room state.
Initialize existing active records to 1. Advance the revision on reveal,
reset, re-open, deck replacement and round or story advance. Ordinary votes
and presence updates leave it unchanged so concurrent voters can participate.
Round commands echo the displayed revision. Starting the next story also
requires the displayed queue head ID. The room service compares these inside
the same operation as the write, including in the single-instance Redis queue.
Background timers capture the revision and countdown deadline when scheduled.
A stale callback does nothing.

## Consequences

Deploy the client and server together. Older tabs must reload before sending
round commands. Missing or stale revisions fail closed. No extra keys, services
or durable records are introduced. Scores retain their distinct display-round
semantics because a re-vote preserves the same mini-game.
