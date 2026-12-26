"use client";

/** One line of names under a table: who is yet to bat. */
import { namesInLine } from "../../shared";
import type { LookParts } from "../../parts";
import { Name } from "../letters";
import p from "./parts.module.css";

/** Only room between two names, as between columns. */
const APART = "\u2003\u2002";

export const Names: LookParts["Names"] = ({ label, names }) => (
  <p className={p.names}>
    <span>{label}</span>
    <Name forms={namesInLine(names).map((line) => line.join(APART))} max={28} min={24} className={p.whole} />
  </p>
);
