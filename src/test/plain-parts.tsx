import type { ReactNode } from "react";
import { STANDARD_PALETTE } from "~/components/overlay/overlay-themes";
import { gridColumns, rowHeight, type Forms, type LookParts, type SideNo } from "~/components/overlay/packages/parts";
import { AvatarSlot, CARD, CrestSlot, Fit, FULL_FRAME, namesInLine, SAFE, SAFE_WIDTH, scoreBugAnchor, thirdAnchor } from "~/components/overlay/packages/shared";
import type { BroadcastPackage, PackageElements } from "~/components/overlay/packages/types";

/**
 * The plainest look there can be: every part draws all it is given, in black
 * on white, at the sizes a look keeps to. The pieces are made and tested with
 * it, so that they need no real look, and none of them hides a fault.
 */
const SIDE = { 1: "#1d4ed8", 2: "#c8102e" } as const;
const lead = (side?: SideNo | null) => (side ? SIDE[side] : "#11132c");
const longest = (forms: Forms) => (typeof forms === "string" ? [forms] : forms);
const TONE = { now: "#e7e8fd", best: "#fdf0cf" } as const;

function Panel({ side, width, children }: { side: SideNo | null; width: number; children: ReactNode }) {
  return (
    <div style={{ width, background: "#fff", color: "#11132c", borderTop: `10px solid ${lead(side)}`, padding: "28px 36px", fontSize: 30 }}>
      {children}
    </div>
  );
}

const WIDTH = { wide: CARD.width, mid: 1400, slim: 1000 } as const;

export const PLAIN_PARTS: LookParts = {
  Card: ({ label, side, eyebrow, title, sub, crest, figure, size = "mid", stars: [star] = [], foot, sponsor, children }) => (
    <div style={{ ...FULL_FRAME, display: "grid", placeItems: "center" }}>
      <section aria-label={label}>
        <Panel side={side} width={WIDTH[size]}>
          <header style={{ display: "flex", alignItems: "center", gap: 24, marginBottom: 20 }}>
            {crest && <PLAIN_PARTS.Crest team={crest} size={90} />}
            <div style={{ flex: "1 1 0", minWidth: 0 }}>
              {eyebrow && <Fit forms={eyebrow} max={26} min={24} />}
              <Fit forms={longest(title)} max={56} min={36} />
              {sub && <Fit forms={sub} max={28} min={24} />}
            </div>
            {figure && (
              <p>
                {figure.label} <b style={{ fontSize: 56 }}>{figure.value}</b> {figure.note}
              </p>
            )}
            {sponsor && size !== "slim" && <PLAIN_PARTS.Sponsor sponsor={sponsor} width={260} height={90} />}
          </header>
          {children}
          {(foot || star) && (
            <footer style={{ display: "flex", gap: 36, alignItems: "center", marginTop: 16 }}>
              {foot?.facts && <PLAIN_PARTS.Facts items={foot.facts} />}
              {star && (
                <span>
                  {star.label} {star.person.name} <b>{star.value}</b> {star.note}
                </span>
              )}
              {foot?.end && <Fit forms={foot.end} max={38} min={26} style={{ flex: "1 1 0", textAlign: "right", fontWeight: 800 }} />}
            </footer>
          )}
        </Panel>
      </section>
    </div>
  ),
  Table: ({ label, columns, rows, dense }) => {
    const row = { display: "grid", gridTemplateColumns: gridColumns(columns), columnGap: 16, alignItems: "center", padding: "0 12px" };
    const height = rowHeight(rows.length, dense ? 48 : 57);
    return (
      <div role="table" aria-label={label} style={{ fontSize: dense ? 28 : 34 }}>
        <div role="row" style={{ ...row, height: 42, fontSize: 24, ...(columns.every((c) => !c.label) && { display: "none" }) }}>
          {columns.map((c) => (
            <span key={c.id} role="columnheader" aria-label={c.says} style={{ textAlign: c.align }}>
              {c.label}
            </span>
          ))}
        </div>
        {rows.map((r) => (
          <div key={r.id} role="row" data-tone={r.tone} style={{ ...row, height, background: r.tone && TONE[r.tone] }}>
            {columns.map((c) => {
              const cell = r.cells[c.id];
              const words = c.kind === "name" || c.kind === "text";
              return (
                <span key={c.id} role="cell" style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0, justifyContent: c.align === "right" ? "end" : c.align, fontWeight: c.kind === "figure" ? 800 : 500 }}>
                  {c.kind === "name" && r.crest && <PLAIN_PARTS.Crest team={r.crest} size={dense ? 34 : 44} />}
                  {c.kind === "name" && r.person && <PLAIN_PARTS.Portrait person={r.person} width={dense ? 34 : 44} height={dense ? 34 : 44} />}
                  {words && cell ? <Fit forms={longest(cell as Forms)} max={dense ? 28 : 34} min={24} style={{ flex: "1 1 0" }} /> : cell}
                  {c.kind === "name" && r.mark && "*"}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    );
  },
  Third: ({ label, layout, side, tone = "plain", eyebrow, title, figure, person, crest, children }) => (
    <section aria-label={label} data-tone={tone} style={{ position: "fixed", ...thirdAnchor(layout) }}>
      <Panel side={side} width={1200}>
        <div style={{ display: "flex", gap: 24 }}>
          {person && <PLAIN_PARTS.Portrait person={person} width={160} height={160} />}
          {crest && <PLAIN_PARTS.Crest team={crest} size={160} />}
          <div style={{ flex: "1 1 0", minWidth: 0 }}>
            {eyebrow && <Fit forms={eyebrow} max={26} min={24} />}
            <div style={{ display: "flex", gap: 24 }}>
              <Fit forms={longest(title)} max={56} min={36} style={{ flex: "1 1 0" }} />
              {figure && (
                <p>
                  <b style={{ fontSize: 56 }}>{figure.value}</b> {figure.note}
                </p>
              )}
            </div>
            {children}
          </div>
        </div>
      </Panel>
    </section>
  ),
  Hero: ({ label, person, side, crest, eyebrow, title, sub, figure, facts, foot, sponsor }) => (
    <PLAIN_PARTS.Card label={label} side={side} eyebrow={eyebrow} title={title} sub={sub} crest={crest} figure={figure} foot={foot} sponsor={sponsor}>
      <div style={{ display: "flex", gap: 36 }}>
        <PLAIN_PARTS.Portrait person={person} width={440} height={440} />
        <div style={{ flex: "1 1 0" }}>
          <PLAIN_PARTS.Facts items={facts} layout="grid" side={side} />
        </div>
      </div>
    </PLAIN_PARTS.Card>
  ),
  Facts: ({ label, items, layout = "row" }) => (
    <dl aria-label={label ?? undefined} style={{ display: layout === "row" ? "flex" : "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 28, alignItems: "end" }}>
      {label && <dt style={{ fontSize: 24, maxWidth: 200 }}>{label}</dt>}
      {items.map((f) => (
        <div key={f.label}>
          <dt style={{ fontSize: 24 }}>{f.label}</dt>
          <dd style={{ fontWeight: f.strong ? 800 : 500, whiteSpace: "nowrap" }}>
            {f.value} {f.note && <span style={{ fontSize: 24 }}>{f.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  ),
  Versus: ({ left, right, middle = "v" }) => (
    <div style={{ display: "flex", alignItems: "start", gap: 32 }}>
      {[left, right].map((half, i) => (
        <div key={i} data-strong={half.strong} style={{ flex: "1 1 0", minWidth: 0, order: i * 2, color: lead(half.team.no) }}>
          <PLAIN_PARTS.Crest team={half.team} size={170} />
          <Fit forms={[half.team.name, half.team.code]} max={48} min={30} />
          {half.value && <b style={{ fontSize: 60 }}>{half.value}</b>} {half.note}
        </div>
      ))}
      <span style={{ order: 1, fontSize: 48 }}>{middle}</span>
    </div>
  ),
  Share: ({ part, left, right }) => (
    <div style={{ display: "flex", color: "#fff" }}>
      {[left, right].map((s, i) => (
        <span key={i} style={{ flex: `${i ? 100 - part : part} 1 0`, minWidth: 320, opacity: i && left.side === right.side ? 0.85 : 1, background: lead(s.side), padding: 8, whiteSpace: "nowrap" }}>
          {s.label} {s.value}
        </span>
      ))}
    </div>
  ),
  People: ({ label, people, columns = 1, photos }) => (
    <ol aria-label={label} style={{ columns }}>
      {people.map((p) => (
        <li key={p.id} style={{ display: "flex", gap: 16, breakInside: "avoid" }}>
          {photos && <PLAIN_PARTS.Portrait person={{ name: String(longest(p.name)[0]), photo: p.photo ?? null, side: null }} width={56} height={56} />}
          {p.no && <span>{p.no}</span>}
          <Fit forms={longest(p.name)} max={34} min={26} style={{ flex: "1 1 0" }} />
          <span>{[p.mark, p.figure, p.note].filter(Boolean).join(" ")}</span>
        </li>
      ))}
    </ol>
  ),
  Names: ({ label, names }) => {
    const lines = namesInLine(names);
    return (
      <p style={{ display: "flex", gap: 20, alignItems: "baseline", marginTop: 8 }}>
        <span style={{ fontSize: 24 }}>{label}</span>
        <Fit forms={lines.map((line) => line.join(" / "))} max={30} min={24} style={{ flex: "1 1 0" }} />
      </p>
    );
  },
  Balls: ({ tokens, toCome = 0, size = "third" }) => (
    <ol aria-label="Balls" style={{ display: "flex", gap: 12, fontSize: size === "card" ? 56 : 34 }}>
      {tokens.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
      {Array.from({ length: toCome }, (_, i) => (
        <li key={`to-come-${i}`} data-to-come="" />
      ))}
    </ol>
  ),
  Banner: ({ side, text, crest, figure }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 16, background: lead(side), color: "#fff", padding: "6px 20px", margin: "8px 0" }}>
      {crest && <PLAIN_PARTS.Crest team={crest} size={48} />}
      <Fit forms={longest(text)} max={38} min={26} style={{ flex: "1 1 0" }} />
      {figure && (
        <span>
          <b style={{ fontSize: 38 }}>{figure.value}</b> {figure.note}
        </span>
      )}
    </div>
  ),
  Note: ({ text }) => <p style={{ fontSize: 28, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{text}</p>,
  Portrait: ({ person, width, height }) => (
    <AvatarSlot url={person.photo} name={person.name} style={{ width, height, display: "block", background: lead(person.side), color: "#fff", fontSize: 28 }} imgStyle={{ width, height, objectFit: "cover" }} />
  ),
  Crest: ({ team, size }) => (
    <CrestSlot logo={team.logo} name={team.name} code={team.code} style={{ height: size, display: "inline-block", fontSize: 28 }} imgStyle={{ height: size }} />
  ),
  Sponsor: ({ sponsor, width, height }) => (
    <span style={{ display: "grid", placeItems: "center", width, height, background: "#eef0f6", fontSize: 28 }}>
      {sponsor.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sponsor.logoUrl} alt={sponsor.name} style={{ maxWidth: "90%", maxHeight: "80%" }} />
      ) : (
        <Fit forms={sponsor.name} max={34} min={24} style={{ width: width - 24, textAlign: "center" }} />
      )}
    </span>
  ),
  Line: ({ label, badge, text, place, layout }) => (
    <section
      aria-label={label}
      style={{
        position: "fixed",
        ...(place === "bar" ? { ...scoreBugAnchor(layout === "compact" ? "bottom" : layout), width: SAFE_WIDTH } : { ...thirdAnchor(layout), right: SAFE.x }),
        background: "#fff",
        color: "#11132c",
        padding: "12px 28px",
      }}
    >
      <Fit forms={longest(text).map((t) => [badge, t].filter(Boolean).join(" · "))} max={44} min={26} />
    </section>
  ),
  chart: { side1: SIDE[1], side2: SIDE[2], wicket: "#d4142a", onWicket: "#fff", grid: "#d5d8e4", text: "#11132c", quiet: "#63667e", round: 2, four: "#0a7a3d", six: "#6a1fd0", run: "#63667e", small: 26, large: 36 },
};

/** A look of nothing but plain parts, for the pieces' tests and the studio. */
export const plainLook = (pieces: Partial<PackageElements>): BroadcastPackage => ({
  id: "plain",
  palette: () => STANDARD_PALETTE,
  parts: PLAIN_PARTS,
  elements: pieces as PackageElements,
});
