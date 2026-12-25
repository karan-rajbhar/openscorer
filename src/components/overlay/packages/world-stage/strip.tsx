"use client";

/** The words on the vivid strip under the score: one thing at a time, and for a moment a wicket. The strip itself is part of what carries it. */
import { cn } from "~/lib/utils";
import { LineFacts, nameForms, type BarLine } from "../shared";
import { Name, Snug } from "./letters";
import { useLast } from "./live";
import s from "./stage.module.css";

/** Letters, px. */
const MAX = 22;
const MIN = 19;

/** `out`: who is out, in place of the line; `hide`: a fact that stands elsewhere already. */
export function Strip({ line, out, hide = null, className }: { line: BarLine | null; out: string[] | null; hide?: string | null; className?: string }) {
  const said = out ? { id: "out", out } : { id: line?.id ?? "none", line };
  const last = useLast(said.id, said);
  return (
    <span className={cn(s.strip, className)}>
      {last && (
        <span key={`after-${last.id}`} className={s.goes} aria-hidden="true">
          <Said {...last} hide={hide} />
        </span>
      )}
      <span key={said.id} className={last ? s.comes : undefined}>
        <Said {...said} hide={hide} />
      </span>
    </span>
  );
}

function Said({ line, out, hide }: { line?: BarLine | null; out?: string[]; hide: string | null }) {
  if (out) return <Name forms={out.map((text) => `Out ${text}`)} max={MAX} min={MIN} counts className={s.outText} />;
  if (!line) return null;
  if (line.text) return <Name forms={line.text} max={MAX} min={MIN} counts />;
  // Somebody's name, which has shorter forms.
  if (line.id === "best") {
    return (
      <span className={s.best}>
        <span className={s.factLabel}>{line.facts[0]!.label}</span>
        <Snug forms={nameForms(line.facts[0]!.value)} max={MAX} min={MIN} className={s.factValue} />
      </span>
    );
  }
  const facts = line.facts.filter((f) => f.label !== hide);
  return <LineFacts facts={facts.length ? facts : line.facts} height={32} gap={22} max={MAX} min={MIN} labelClass={s.factLabel} valueClass={s.factValue} />;
}
