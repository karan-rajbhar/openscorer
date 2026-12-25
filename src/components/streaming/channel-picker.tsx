"use client";

import { useCallback, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  createStreamChannel,
  getStreamChannelsForMatch,
  putMatchOnChannel,
} from "~/app/overlay/channel/actions";
import { channelPath, type StreamChannel } from "~/lib/overlay/channel-link";
import { CopyField } from "./copy-field";
import { useOrigin } from "./use-origin";
import { useServerResult } from "./use-server-result";

function statusOf(channel: StreamChannel, matchId: string): string {
  if (channel.match_id === matchId) return "Shows this match";
  if (channel.match_id) return "Shows another match";
  return "Shows nothing now";
}

/**
 * Puts a match on a ground's own link (a stream channel): those of its club
 * (or its tournament's club) and the producer's own, each with the link to
 * paste. Who has none of a club can make one. For the control room and
 * "Stream this match", which give it a heading.
 *
 * `onChange` gets the channel after each switch (on or off air).
 */
export function ChannelPicker({
  matchId,
  onChange,
}: {
  matchId: string;
  onChange?: (channel: StreamChannel) => void;
}) {
  const origin = useOrigin();
  const {
    data: channels,
    setData: setChannels,
    reload: load,
  } = useServerResult(
    useCallback(() => getStreamChannelsForMatch(matchId), [matchId]),
    [],
    "Could not load the links",
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const put = async (channel: StreamChannel, on: boolean) => {
    if (
      on &&
      channel.match_id &&
      channel.match_id !== matchId &&
      !confirm(`${channel.name} is showing another match. Switch it to this one?`)
    ) {
      return;
    }
    setBusyId(channel.id);
    try {
      const res = await putMatchOnChannel(channel.id, on ? matchId : null);
      if (!res.data) {
        toast.error(res.error ?? "Could not change the link");
        return;
      }
      const updated = res.data;
      setChannels(
        (channels ?? []).map((c) => (c.id === updated.id ? updated : c)),
      );
      onChange?.(updated);
    } finally {
      setBusyId(null);
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await createStreamChannel(null, name);
      if (!res.data) {
        toast.error(res.error ?? "Could not make the link");
        return;
      }
      setName("");
      await load();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-3">
      {channels === null ? (
        <div className="flex justify-center py-4 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : channels.length === 0 ? (
        <p className="rounded-xl border border-border p-3 text-center text-xs text-muted-foreground">
          There is none yet. A club&apos;s admins make them on the club&apos;s
          page, or make one of your own below.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {channels.map((c) => {
            const onAir = c.match_id === matchId;
            return (
              <li key={c.id} className="space-y-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{c.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {c.club_id ? "The club's" : "Your own"} ·{" "}
                      {statusOf(c, matchId)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={onAir ? "outline" : "default"}
                    disabled={busyId === c.id}
                    onClick={() => void put(c, !onAir)}
                    className="shrink-0"
                  >
                    {busyId === c.id && (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    )}
                    {onAir ? "Take it off" : "Show it there"}
                  </Button>
                </div>
                <CopyField
                  id={`picker-channel-url-${c.id}`}
                  label={`The link of ${c.name}`}
                  value={`${origin}${channelPath(c.id)}`}
                />
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={create} className="flex items-end gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <Label htmlFor="personal-channel-name" className="text-xs font-medium">
            A new one of your own
          </Label>
          <Input
            id="personal-channel-name"
            value={name}
            maxLength={60}
            autoCorrect="off"
            placeholder="Riverside, pitch 1"
            onChange={(e) => setName(e.target.value)}
            className="h-10 text-sm"
          />
        </div>
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={creating || !name.trim()}
          className="h-10 gap-1"
        >
          {creating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          Make it
        </Button>
      </form>
    </div>
  );
}
