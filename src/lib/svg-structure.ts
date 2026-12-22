/**
 * Reads an uploaded SVG tag by tag, as a browser would, and refuses what is
 * not a plain drawing. The searches in `image-upload.ts` look for known bad
 * words in the text; a file can spell those in other ways (another
 * namespace prefix, character codes, CSS codes), so here only elements that
 * draw are accepted, whatever else there is.
 */

const SVG = "http://www.w3.org/2000/svg";

/** What a drawing is made of (lower case). */
const DRAWING = new Set(
  `svg g defs symbol use switch view a title desc metadata style
  path rect circle ellipse line polyline polygon image
  text tspan tref textpath altglyph font font-face font-face-src
  font-face-name font-face-uri font-face-format glyph missing-glyph hkern vkern
  lineargradient radialgradient stop pattern clippath mask marker color-profile
  filter feblend fecolormatrix fecomponenttransfer fecomposite
  feconvolvematrix fediffuselighting fedisplacementmap fedistantlight
  fedropshadow feflood fefunca fefuncb fefuncg fefuncr fegaussianblur feimage
  femerge femergenode femorphology feoffset fepointlight fespecularlighting
  fespotlight fetile feturbulence
  flowroot flowregion flowregionexclude flowpara flowspan flowdiv flowline
  meshgradient meshrow meshpatch hatch hatchpath solidcolor`.split(/\s+/),
);

/**
 * W3C namespaces a drawing may use besides SVG's own: links, and the
 * author and licence. Elements of its others (HTML, MathML, style sheets)
 * can do more; Visio and others name them without using them. Anyone else's
 * (Inkscape, Adobe) mean nothing to a browser.
 */
const HARMLESS_W3C = new Set([
  "http://www.w3.org/1999/xlink",
  "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  "http://www.w3.org/2000/01/rdf-schema#",
  "http://www.w3.org/XML/1998/namespace",
]);

/** Encodings in which these characters are what they look like. */
const PLAIN_ENCODING = /^(?:utf-?8|us-ascii|iso-8859-1|windows-1252)$/i;

/** Far deeper than drawing programs nest groups. */
const MAX_DEPTH = 200;

const UNREADABLE = "That SVG could not be read. Save it again as a plain SVG";
const NOT_PLAIN = "SVGs may only hold a drawing. Save it again as a plain SVG";
const LOADS = "SVGs must not load other files";

const ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
]);

/**
 * Text with its character codes (`&#117;`, `&amp;`) as characters. A code
 * may begin with any number of zeros.
 */
function decoded(text: string): string {
  return text.replace(
    /&(?:#x0*([0-9a-f]{1,8})|#0*(\d{1,8})|(\w{1,8}));/gi,
    (all, hex?: string, dec?: string, name?: string) => {
      if (name) return ENTITIES.get(name) ?? all;
      const code = hex ? parseInt(hex, 16) : parseInt(dec!, 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : "";
    },
  );
}

/**
 * CSS with its own codes (`\75 rl`) as characters. Comments stay: they
 * cannot split a word, and what looks like one may stand in a text.
 */
function plainCss(css: string): string {
  return css.replace(
    /\\(?:([0-9a-f]{1,6})(?:\r\n|\s)?|([^\n]))/gi,
    (_, hex?: string, c?: string) => {
      const code = hex ? parseInt(hex, 16) : 0;
      return hex ? (code <= 0x10ffff ? String.fromCodePoint(code) : "") : c!;
    },
  );
}

/**
 * url(...) other than url(#fragment). Everything optional is inside the
 * look-ahead, and spaces are tried once: a file full of them took minutes.
 */
export const CSS_URL = /url\((?!\s*(?:["']\s*)?#)/i;

/** Whether CSS (a style sheet, or an attribute's value) loads anything. */
function cssLoads(css: string): boolean {
  const plain = plainCss(css);
  return (
    CSS_URL.test(plain) ||
    /@import/i.test(plain) ||
    /(?:image-set|cross-fade|\bimage|\bsrc)\(/i.test(plain)
  );
}

/** Attributes that are never CSS: "image(1)" may be a layer's name. */
const NAMES = /^(?:id|class|(?:data|aria)-.*)$/;

const INLINE_PICTURE = /^data:image\/(?:png|jpeg|gif|webp);base64,/i;

interface Name {
  /** As written: "A" and "a" are two prefixes. */
  prefix: string;
  /** In lower case. */
  name: string;
  /** As written: what an `xmlns:` attribute declares. */
  local: string;
}

interface Tag extends Name {
  attributes: Array<Name & { value: string }>;
}

/** "svg:rect" as its prefix and its name. */
function split(qname: string): Name {
  const at = qname.lastIndexOf(":");
  const local = qname.slice(at + 1);
  return {
    prefix: at < 0 ? "" : qname.slice(0, at),
    name: local.toLowerCase(),
    local,
  };
}

/** One attribute: a space before it, and its value in quotes. */
const ATTRIBUTE = /\s+([^\s"'<>/=]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
const TAG_NAME = /<([^\s"'<>/=!?]+)/y;
const TAG_END = /\s*(\/?)>/y;

/** The namespaces in force: by prefix, "" for the default. */
type Scope = Map<string, string | undefined>;
/** What some prefixes meant before an element declared them. */
type Before = Array<[prefix: string, space: string | undefined]>;

/** Why an attribute is refused, or null. */
function attributeProblem(
  tag: Tag,
  { prefix, name, value }: Tag["attributes"][number],
): string | null {
  if (prefix === "xmlns" || (!prefix && name === "xmlns")) return null;
  if (name.startsWith("on")) return NOT_PLAIN;
  // Where its links start from: "#a" would then be another site's.
  if (name === "base" && prefix === "xml") return LOADS;
  if (name === "href" || name === "src") {
    const link = value.trim();
    return link.startsWith("#") || INLINE_PICTURE.test(link) ? null : LOADS;
  }
  return !prefix && !NAMES.test(name) && cssLoads(value) ? LOADS : null;
}

/**
 * Adds the namespaces `tag` declares to `scope`. One list for the whole
 * file, put back (`restore`) as elements close: a copy for each element took
 * minutes for a file with thousands of both.
 */
function declare(scope: Scope, tag: Tag): Before {
  const before: Before = [];
  for (const { prefix, name, local, value } of tag.attributes) {
    const isDefault = !prefix && name === "xmlns";
    if (!isDefault && prefix !== "xmlns") continue;
    const key = isDefault ? "" : local;
    before.push([key, scope.get(key)]);
    scope.set(key, value);
  }
  return before;
}

function restore(scope: Scope, before: Before): void {
  for (const [prefix, space] of before.reverse()) scope.set(prefix, space);
}

/** Why an element is refused, or null. */
function tagProblem(tag: Tag, scope: Scope): string | null {
  const space = scope.get(tag.prefix);
  // A prefix nobody declared is an error to a browser; "svg" is let pass.
  const isSvg =
    space === SVG || space === "" || (!space && /^(?:svg)?$/.test(tag.prefix));
  if (!space && !isSvg) return UNREADABLE;
  if (isSvg && !DRAWING.has(tag.name)) return NOT_PLAIN;
  if (!isSvg) {
    // Somebody else's element draws nothing, and its links lead nowhere.
    const w3c = /^\s*https?:\/\/www\.w3\.org\//i.test(space!);
    return w3c && !HARMLESS_W3C.has(space!) ? NOT_PLAIN : null;
  }
  for (const attribute of tag.attributes) {
    const problem = attributeProblem(tag, attribute);
    if (problem) return problem;
  }
  return null;
}

/** Steps through the text; every read starts where the last one ended. */
class Reader {
  at = 0;
  constructor(readonly text: string) {}

  match(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.at;
    const found = pattern.exec(this.text);
    if (found) this.at = pattern.lastIndex;
    return found;
  }

  /** What stands before `end`, past which it goes; null without one. */
  until(end: string): string | null {
    const to = this.text.indexOf(end, this.at);
    if (to < 0) return null;
    const passed = this.text.slice(this.at, to);
    this.at = to + end.length;
    return passed;
  }

  has(start: string): boolean {
    return this.text.startsWith(start, this.at);
  }

  /** The opening tag here, and whether it closes itself. */
  tag(): { tag: Tag; closed: boolean } | null {
    const name = this.match(TAG_NAME);
    if (!name) return null;
    const tag: Tag = { ...split(name[1]!), attributes: [] };
    for (let a = this.match(ATTRIBUTE); a; a = this.match(ATTRIBUTE)) {
      const value = decoded(a[2] ?? a[3] ?? "");
      tag.attributes.push({ ...split(a[1]!), value });
    }
    const end = this.match(TAG_END);
    return end && { tag, closed: end[1] === "/" };
  }
}

/** Passes a comment, CDATA or instruction. Undefined: it is none of them. */
function skipAside(
  reader: Reader,
  css: string[] | null,
): string | null | undefined {
  if (reader.has("<!--")) {
    // "<!-->" is still open: its end is looked for after its start.
    reader.at += "<!--".length;
    return reader.until("-->") === null ? UNREADABLE : null;
  }
  if (reader.has("<![CDATA[")) {
    const text = reader.until("]]>");
    if (text === null) return UNREADABLE;
    css?.push(text.slice("<![CDATA[".length));
    return null;
  }
  if (reader.has("<?")) {
    const text = reader.until("?>");
    if (text === null) return UNREADABLE;
    // Adobe wraps its notes in "xpacket"; a style sheet's could run script.
    if (!/^<\?(?:xml|xpacket)(?:\s|$)/.test(text)) return NOT_PLAIN;
    const encoding = /\sencoding\s*=\s*["']([^"']*)/i.exec(text)?.[1];
    return encoding && !PLAIN_ENCODING.test(encoding) ? UNREADABLE : null;
  }
  return reader.has("<!") ? NOT_PLAIN : undefined;
}

/** An element that is open. */
interface Open {
  /** How its closing tag begins. */
  close: string;
  before: Before;
  /** The CSS inside, for a `<style>`. */
  css: string[] | null;
}

/** Closes the element here, checking a style sheet once it is whole. */
function closeProblem(
  reader: Reader,
  open: Open[],
  scope: Scope,
): string | null {
  const top = open.pop();
  if (!top || !reader.has(top.close)) return UNREADABLE;
  restore(scope, top.before);
  reader.at += top.close.length;
  if (!reader.match(/\s*>/y)) return UNREADABLE;
  return top.css && cssLoads(top.css.join("")) ? LOADS : null;
}

/** Opens the element here. */
function openProblem(
  reader: Reader,
  open: Open[],
  scope: Scope,
): string | null {
  const start = reader.at;
  const read = reader.tag();
  if (!read || open.length >= MAX_DEPTH) return UNREADABLE;
  const before = declare(scope, read.tag);
  const problem = tagProblem(read.tag, scope);
  if (problem) return problem;
  if (read.closed) {
    restore(scope, before);
    return null;
  }
  const name = TAG_NAME;
  name.lastIndex = start;
  open.push({
    close: `</${name.exec(reader.text)![1]!}`,
    before,
    css: read.tag.name === "style" ? [] : null,
  });
  return null;
}

/**
 * Whether the first thing in `text`, past comments, is an `<svg>`. Read step
 * by step: the pattern this was took twice as long for each comment more,
 * so a file of a few hundred bytes could hold up a server for hours.
 */
export function opensWithSvg(text: string): boolean {
  const reader = new Reader(text.replace(/^\ufeff/, ""));
  for (;;) {
    reader.match(/\s*/y);
    if (!reader.has("<!--") && !reader.has("<?xml")) break;
    if (reader.until(reader.has("<?") ? "?>" : "-->") === null) return false;
  }
  return reader.match(/<svg[\s>/]/iy) !== null;
}

/** Null when `text` is one well-formed SVG that only draws. */
export function svgStructureProblem(text: string): string | null {
  const reader = new Reader(text.replace(/^\ufeff/, ""));
  const open: Open[] = [];
  const scope: Scope = new Map();
  let begun = false;
  while (reader.at < reader.text.length) {
    const top = open.at(-1);
    // Text up to the next tag.
    const next = reader.text.indexOf("<", reader.at);
    const words = reader.text.slice(reader.at, next < 0 ? undefined : next);
    if (!top && words.trim()) return UNREADABLE;
    top?.css?.push(decoded(words));
    if (next < 0) break;
    reader.at = next;

    let problem = skipAside(reader, top?.css ?? null);
    if (problem === undefined) {
      if (reader.has("</")) problem = closeProblem(reader, open, scope);
      else if (begun && !top) problem = UNREADABLE;
      else problem = openProblem(reader, open, scope);
      begun = true;
    }
    if (problem) return problem;
  }
  return begun && open.length === 0 ? null : UNREADABLE;
}
