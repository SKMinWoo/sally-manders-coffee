"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { sendOne, type Sent } from "@/app/journey/actions";
import { HOLD_MS, PARTS } from "./parts";

export const LAST = PARTS.length;

export interface Journey {
  order: Sent | null;
  /** why the last try didn't become an order, in the shop's words */
  refused: string | null;
  pending: boolean;
  /** the part being told; -1 before any, LAST once all are */
  step: number;
  /** how many parts this order has reached */
  seen: number;
  playing: boolean;
  done: boolean;
  send: (item: string) => void;
  play: () => void;
  hold: () => void;
  look: (i: number) => void;
  again: () => void;
}

/**
 * One order, and how far its story has been told. The home page has one of these: whatever sends the
 * order (the menu beside the shop, the buttons in its act), the same story plays on the same model.
 * `active` is whether that act is on screen: the story waits for its reader rather than run on unseen.
 */
export function useJourney({ active, reduced, onSent }: { active: boolean; reduced: boolean; onSent: (o: Sent) => void }): Journey {
  const [order, setOrder] = useState<Sent | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [step, setStep] = useState(-1);
  const [seen, setSeen] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!playing || !active) return;
    const id = setTimeout(() => {
      setStep(step + 1);
      setSeen((n) => Math.max(n, step + 1 === LAST ? LAST : step + 2));
      if (step + 1 === LAST) setPlaying(false);
    }, step < 0 ? 700 : HOLD_MS);
    return () => clearTimeout(id);
  }, [playing, active, step]);

  const play = useCallback(() => {
    // everything at once for someone who asked for less motion; they can still step through the parts
    setStep(reduced ? LAST : -1);
    setSeen(reduced ? LAST : 0);
    setPlaying(!reduced);
  }, [reduced]);

  const again = useCallback(() => {
    setOrder(null);
    setRefused(null);
    setPlaying(false);
    setStep(-1);
    setSeen(0);
  }, []);

  const send = useCallback(
    (item: string) => {
      again();
      start(async () => {
        let r;
        try {
          r = await sendOne({ item, key: crypto.randomUUID?.() ?? null });
        } catch {
          r = { ok: false as const, message: "The shop didn’t answer. Try it again in a moment." };
        }
        if (!r.ok) return setRefused(r.message);
        setOrder(r);
        onSent(r);
        play();
      });
    },
    [again, onSent, play],
  );

  const look = useCallback(
    (i: number) => {
      setPlaying(false);
      setStep(i);
      if (order) setSeen((n) => Math.max(n, i + 1));
    },
    [order],
  );
  const hold = useCallback(() => setPlaying((p) => !p), []);

  return { order, refused, pending, step, seen, playing, done: order !== null && step === LAST, send, play, hold, look, again };
}
