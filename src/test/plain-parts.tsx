import type { ReactNode } from "react";
import { STANDARD_PALETTE } from "~/components/overlay/overlay-themes";
import type { Forms, LookParts, SideNo } from "~/components/overlay/packages/parts";
import { AvatarSlot, CrestSlot, Fit, FULL_FRAME, lowerThirdAnchor, SAFE_WIDTH, scoreBugAnchor } from "~/components/overlay/packages/shared";
import type { BroadcastPackage, PackageElements } from "~/components/overlay/packages/types";

/**
 * The plainest look there can be: every part draws all it is given, in black
 * on white, at the sizes a look keeps to. The pieces are made and tested with
 * it, so that they need no real look, and none of them hides a fault.
 */
const SIDE = { 1: "#1d4ed8", 2: "#c8102e" } as const;
const lead = (side?: SideNo | null) => (side ? SIDE[side] : "#11132c");
const longest = (forms: Forms) => (typeof forms === "string" ? [forms] : forms);

function Panel({ side, width, children }: { side: SideNo | null; width: number; children: ReactNode }) {
  return (
    <div style={{ width, background: "#fff", color: "#11132c", borderTop: `10px solid ${lead(side)}`, padding: "28px 36px", fontSize: 30 }}>
      {children}
    </div>
  );
}

const WIDTH = { wide: 1720, mid: 1400, slim: 1000 } as const;

export const PLAIN_PARTS: LookParts = {
  Card: ({ label, side, eyebrow, title, sub, crest, figure, size = "mid", foot, sponsor, children }) => (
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
            {sponsor && <PLAIN_PARTS.Sponsor sponsor={sponsor} width={260} height={90} />}
          </header>
          {children}
          {foot && <footer style={{ marginTop: 20 }}>{foot}</footer>}
        </Panel>
      </section>
    </div>
  ),
  Table: ({ label, columns, rows, dense }) => (
    <table aria-label={label} style={{ width: "100%", fontSize: dense ? 28 : 34, borderCollapse: "collapse" }}>
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c.id} scope="col" aria-label={c.says} style={{ width: c.width, textAlign: c.align ?? "left", fontSize: 24 }}>
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-tone={r.tone} style={{ background: r.tone === "now" ? "#e7e8fd" : undefined, color: r.tone === "quiet" ? "#63667e" : undefined }}>
            {columns.map((c) => (
              <td key={c.id} style={{ textAlign: c.align ?? "left", padding: "4px 8px" }}>
                {c.kind === "name" || c.kind === "text" ? (
                  <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    {c.kind === "name" && r.crest && <PLAIN_PARTS.Crest team={r.crest} size={40} />}
                    {c.kind === "name" && r.person && <PLAIN_PARTS.Portrait person={r.person} width={44} height={44} />}
                    <Fit forms={longest(String(r.cells[c.id] ?? "") && (r.cells[c.id] as Forms))} max={dense ? 28 : 34} min={24} style={{ flex: "1 1 0" }} />
                    {c.kind === "name" && r.mark && "*"}
                  </span>
                ) : (
                  r.cells[c.id]
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  ),
  Third: ({ label, side, tone = "plain", eyebrow, title, figure, person, crest, children }) => (
    <section aria-label={label} data-tone={tone} style={{ position: "fixed", ...lowerThirdAnchor() }}>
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
  Facts: ({ items, layout = "row" }) => (
    <dl style={{ display: layout === "row" ? "flex" : "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 28 }}>
      {items.map((f) => (
        <div key={f.label}>
          <dt style={{ fontSize: 24 }}>{f.label}</dt>
          <dd style={{ fontWeight: f.strong ? 800 : 500 }}>{f.value}</dd>
        </div>
      ))}
    </dl>
  ),
  Versus: ({ left, right, middle = "v" }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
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
        <span key={i} style={{ width: `${i ? 100 - part : part}%`, minWidth: 260, background: lead(s.side), padding: 8, whiteSpace: "nowrap" }}>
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
  Banner: ({ side, text }) => (
    <div style={{ background: lead(side), color: "#fff", padding: "10px 20px" }}>
      <Fit forms={longest(text)} max={38} min={26} />
    </div>
  ),
  Note: ({ text }) => <Fit forms={longest(text)} max={26} min={24} />,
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
        ...(place === "bar" ? scoreBugAnchor(layout === "compact" ? "bottom" : layout) : lowerThirdAnchor()),
        width: SAFE_WIDTH,
        background: "#fff",
        color: "#11132c",
        padding: "12px 28px",
      }}
    >
      <Fit forms={[badge, text].filter(Boolean).join(" · ")} max={44} min={26} />
    </section>
  ),
  chart: { side1: SIDE[1], side2: SIDE[2], wicket: "#d4142a", onWicket: "#fff", grid: "#d5d8e4", text: "#11132c", quiet: "#63667e", round: 2, four: "#0a7a3d", six: "#6a1fd0", run: "#63667e" },
};

/** A look of nothing but plain parts, for the pieces' tests and the studio. */
export const plainLook = (pieces: Partial<PackageElements>): BroadcastPackage => ({
  id: "plain",
  palette: () => STANDARD_PALETTE,
  parts: PLAIN_PARTS,
  elements: pieces as PackageElements,
});
