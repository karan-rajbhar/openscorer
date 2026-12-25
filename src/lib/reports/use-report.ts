"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { addToReport, sendReport, type SentReport } from "~/app/reports/actions";
import { useAuth } from "~/lib/auth";
import { whyNotDone } from "~/lib/network-error";
import { hidesAtOnce, reportPath, type ReportKind, type ReportReason } from "./words";

const KEY = "openscorer-reported";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * What was reported here while nobody was signed in, and when. The server
 * cannot tell that it is the same person, so a second one is left out here.
 */
function reportedHere(): Record<string, number> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, number>;
    return Object.fromEntries(Object.entries(kept).filter(([, at]) => Date.now() - at < WEEK_MS));
  } catch {
    return {};
  }
}

function rememberHere(path: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...reportedHere(), [path]: Date.now() }));
  } catch {
    // Not remembered: a second one would go.
  }
}

/**
 * One report, for the website's dialog and the app's sheet: the reason goes
 * as it is tapped, then one line of their own if they like.
 */
export function useReport(kind: ReportKind, id: string) {
  const { user } = useAuth();
  const [sent, setSent] = useState<(SentReport & { why: ReportReason }) | null>(null);
  const [added, setAdded] = useState(false);
  const [sending, setSending] = useState<ReportReason | "line" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const there = useRef(false);
  useEffect(() => {
    there.current = true;
    return () => {
      there.current = false;
    };
  }, []);

  const once = async (what: ReportReason | "line", ask: () => Promise<string | null>) => {
    // Not told from what is drawn: a second tap can come before that.
    if (busy.current) return;
    busy.current = true;
    setSending(what);
    setError(null);
    const problem = await ask().catch(whyNotDone);
    busy.current = false;
    setSending(null);
    setError(problem);
    if (problem && !there.current) toast.error(problem);
  };

  const send = (why: ReportReason) =>
    once(why, async () => {
      const path = reportPath(kind, id);
      // What hides a picture always goes: there may be another one by now.
      if (!user && !hidesAtOnce(why) && path in reportedHere()) {
        setSent({ key: null, maker: null, why });
        return null;
      }
      const { data, error: refused } = await sendReport(kind, id, why);
      if (!data) return refused;
      if (!user) rememberHere(path);
      setSent({ ...data, why });
      return null;
    });

  const addLine = (text: string) =>
    once("line", async () => {
      const { error: refused } = await addToReport(kind, id, sent?.key ?? "", text);
      if (!refused) setAdded(true);
      return refused;
    });

  return {
    /** The answer, once it is sent, and what was sent. */
    sent,
    /** Their line went too. */
    added,
    /** What is under way. */
    sending,
    error,
    send,
    addLine,
  };
}
