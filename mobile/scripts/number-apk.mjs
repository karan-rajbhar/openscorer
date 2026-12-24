/**
 * Gives a finished APK its version: node number-apk.mjs app.apk 1.0.14 114
 *
 * A new number alone made Android's build shrink the whole app again, three
 * minutes each time. So it is built with a number that never changes, and gets
 * its own here, in AndroidManifest.xml, before it is signed.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const MANIFEST = "AndroidManifest.xml";
/** The parts of the file, and the two attributes of its first tag, by Android's own numbers. */
const STRINGS = 0x0001, NAMES = 0x0180, START_TAG = 0x0102;
const VERSION_CODE = 0x0101021b, VERSION_NAME = 0x0101021c;
const UTF8 = 1 << 8, IS_TEXT = 0x03, IS_NUMBER = 0x10;

/** The manifest as an APK keeps it, with another version. The name may not be longer than the one in it. */
export function renumber(manifest, name, code) {
  if (!/^[\d.]+$/.test(name) || !Number.isInteger(code) || code < 1) throw new Error(`Not a version: ${name} (${code})`);
  const out = Buffer.from(manifest);
  let strings = 0, names = 0;
  for (let at = out.readUInt16LE(2); at < out.length; at += out.readUInt32LE(at + 4)) {
    const type = out.readUInt16LE(at);
    if (type === STRINGS) strings = at;
    if (type === NAMES) names = at + out.readUInt16LE(at + 2);
    if (type !== START_TAG) continue;
    const tag = at + out.readUInt16LE(at + 2);
    const first = tag + out.readUInt16LE(tag + 8), size = out.readUInt16LE(tag + 10), count = out.readUInt16LE(tag + 12);
    const fields = Array.from({ length: count }, (_, i) => first + i * size);
    const field = (id, kind) => {
      const found = fields.find((f) => out.readUInt32LE(names + 4 * out.readUInt32LE(f + 4)) === id);
      if (found === undefined || out.readUInt8(found + 15) !== kind) throw new Error("This manifest has no version");
      return found + 16;
    };
    out.writeUInt32LE(code, field(VERSION_CODE, IS_NUMBER));
    rename(out, strings, out.readUInt32LE(field(VERSION_NAME, IS_TEXT)), name);
    return out;
  }
  throw new Error("This is no Android manifest");
}

/** Writes over one text of the file's list. The others stay where they are. */
function rename(out, strings, index, words) {
  const wide = !(out.readUInt32LE(strings + 16) & UTF8);
  const at = strings + out.readUInt32LE(strings + 20) + out.readUInt32LE(strings + 28 + 4 * index);
  const long = wide ? out.readUInt16LE(at) : out.readUInt8(at);
  if (words.length > long) throw new Error(`No room for ${words}: build with a version of ${words.length} letters or more`);
  out.fill(0, at + 2, at + 2 + long * (wide ? 2 : 1));
  if (wide) out.writeUInt16LE(words.length, at);
  else out.fill(words.length, at, at + 2);
  out.write(words, at + 2, wide ? "utf16le" : "latin1");
}

const [, self, apk, name, code] = process.argv;
if (apk && self.endsWith("number-apk.mjs")) {
  const dir = mkdtempSync(join(tmpdir(), "number-apk-"));
  try {
    execFileSync("unzip", ["-q", apk, MANIFEST, "-d", dir]);
    writeFileSync(join(dir, MANIFEST), renumber(readFileSync(join(dir, MANIFEST)), name, Number(code)));
    execFileSync("zip", ["-q", "-X", resolve(apk), MANIFEST], { cwd: dir });
  } finally {
    rmSync(dir, { recursive: true });
  }
}
