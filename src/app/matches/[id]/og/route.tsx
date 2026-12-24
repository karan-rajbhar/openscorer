import { ImageResponse } from "next/og";
import { matchShareSummary, type ShareSide } from "~/lib/match-share";
import { loadShareMatch } from "~/lib/match-share-server";
import { OG_COLORS, OG_SIZE, OgMark as Mark } from "~/components/og/og-kit";

/**
 * Link preview image for a match (1200x630): the two teams and their
 * scores on the calm light theme. One read (the match document). Linked
 * from the page's Open Graph / Twitter metadata with a `?v=` score key, so
 * crawlers fetch a new image when the score changes.
 */

const SIZE = OG_SIZE;
const C = OG_COLORS;

function Side({ side }: { side: ShareSide }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "20px 40px",
        borderRadius: 20,
        background: C.card,
        border: `2px solid ${C.border}`,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flexShrink: 1,
          maxWidth: 640,
          marginRight: 24,
        }}
      >
        <div
          style={{
            fontSize: 52,
            fontWeight: 600,
            color: C.foreground,
            overflow: "hidden",
            whiteSpace: "nowrap",
            textOverflow: "ellipsis",
          }}
        >
          {side.name}
        </div>
        <div style={{ fontSize: 28, color: C.muted, marginTop: 6 }}>
          {side.note}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            // Both innings of a side that bats twice, on one line.
            fontSize: (side.score?.length ?? 0) > 7 ? 60 : 88,
            fontWeight: 700,
            color: C.foreground,
            lineHeight: 1,
          }}
        >
          {side.score ?? "-"}
        </div>
        {side.overs && (
          <div style={{ fontSize: 28, color: C.muted, marginTop: 8 }}>
            {`${side.overs} ov`}
          </div>
        )}
      </div>
    </div>
  );
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const match = await loadShareMatch(id);
  const summary = match ? matchShareSummary(match) : null;
  const live = match?.status === "live";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: 56,
          background: C.background,
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 30,
            color: C.muted,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              fontWeight: 600,
              color: C.foreground,
            }}
          >
            <Mark />
            OpenScorer
          </div>
          {summary && (
            <div style={{ display: "flex", alignItems: "center" }}>
              {live && (
                <div
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 8,
                    background: C.live,
                    marginRight: 12,
                  }}
                />
              )}
              <div style={{ color: live ? C.live : C.muted, fontWeight: 600 }}>
                {summary.status}
              </div>
            </div>
          )}
        </div>

        {summary ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              justifyContent: "center",
              gap: 20,
            }}
          >
            <Side side={summary.sides[0]} />
            <Side side={summary.sides[1]} />
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              flex: 1,
              alignItems: "center",
              fontSize: 64,
              fontWeight: 600,
              color: C.foreground,
            }}
          >
            Live cricket scoring
          </div>
        )}

        {summary?.lines.map((line) => (
          <div
            key={line}
            style={{
              fontSize: 30,
              color: C.foreground,
              overflow: "hidden",
              whiteSpace: "nowrap",
              textOverflow: "ellipsis",
            }}
          >
            {line}
          </div>
        ))}
      </div>
    ),
    {
      ...SIZE,
      headers: {
        // Live scores change; finished ones do not.
        "Cache-Control": live
          ? "public, max-age=60, s-maxage=60"
          : "public, max-age=3600, s-maxage=86400",
      },
    },
  );
}
