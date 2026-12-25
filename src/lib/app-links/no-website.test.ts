import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

/**
 * Nobody should ever have to open the website to get something done in the
 * app. What leads out of it, or speaks of the website, is in this list with
 * why it may. Anything else belongs in the app: build it there.
 */
const MAY: Record<string, string> = {
  "app/settings.tsx: openSitePage(SITE_URL)": "For whoever likes to see it there: nothing needs it",
  "app/settings.tsx: OpenScorer on the web": "The same row",
  "app/+native-intent.ts: openSitePageWhenReady(landing.site)": "A tapped link the app has no page for. `messages.test.ts` sees to it that we send none",
  "links/site-page.ts: openSitePage(url)": "The way out itself",
  "links/site-page.ts: openSitePage(waiting)": "The way out itself",
  "links/site-page.ts: openBrowserAsync(url, browser)": "The way out itself",
  "clubs/contact-row.tsx: Linking.openURL(link.url)": "A club's phone, mail, map and its own pages, in the phone's apps for them",
  "clubs/club.ts: Website": "The club's own",
  "clubs/club-form.tsx: Website": "The club's own",
  "data/newest-app.ts: Linking.openURL(url)": "The file of a newer app, or the store",
  "legal/with-links.tsx: Linking.openURL(to)": "The police's page and the numbers to call, after a report about a child",
  "legal/write-to-us.ts: Linking.openURL(`mailto:${SUPPORT_EMAIL}`)": "A mail to us, in the phone's own app for it",
  'links/calendar.ts: Linking.openURL(`${SITE_URL}/api/calendar/${of}/${id}.ics`.replace(/^https?:/, "webcal:"))': "The iPhone's own calendar opens",
};

const DOORS = ["openSitePage", "openSitePageWhenReady", "openBrowserAsync", "openAuthSessionAsync", "openURL"];

const isText = (node: ts.Node): node is ts.LiteralLikeNode =>
  ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node);

/** What somebody reads about the website. A key such as "website" is nothing to read: no space, no capital. */
const saidAt = (node: ts.Node): string | null =>
  isText(node) && /\bweb ?site\b|\bon the web\b/i.test(node.text) && /[\sA-Z]/.test(node.text) ? node.text : null;

/** A way out that is used: neither where it is made, nor where it is only brought in. */
function doorAt(node: ts.Node): string | null {
  const up = node.parent;
  if (!ts.isIdentifier(node) || !DOORS.includes(node.text) || ts.isFunctionDeclaration(up) || (ts.isImportSpecifier(up) && !up.propertyName)) return null;
  const named = ts.isPropertyAccessExpression(up) ? up : node;
  const call = named.parent;
  return (ts.isCallExpression(call) && call.expression === named ? call : named).getText();
}

/** All of both in a file. A comment is neither. */
function doorsIn(source: string): string[] {
  const found: string[] = [];
  const look = (node: ts.Node) => {
    const door = saidAt(node) ?? doorAt(node);
    if (door) found.push(door.replace(/\s+/g, " ").trim());
    ts.forEachChild(node, look);
  };
  look(ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true));
  return found;
}

it("no page of the app sends anybody to the website", () => {
  const app = join(process.cwd(), "mobile/src");
  const doors = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file))
    .flatMap((file) => doorsIn(readFileSync(join(app, file), "utf8")).map((door) => `${file}: ${door}`));
  expect(doors.sort()).toEqual(Object.keys(MAY).sort());
});

it("finds a new door, however it is written, and none in a comment", () => {
  const page = `
    import { openSitePage } from "@/links/site-page";
    import { openSitePage as leave } from "@/links/site-page";
    // openSitePage(RULES): only the website could change them.
    /** On the website: {@link openBrowserAsync}(url) */
    const KIND = "website";
    export const Rules = ({ n }) => (
      <List>
        {/* Linking.openURL(RULES), on the web */}
        <Row title="Change the rules" note={\`\${n} rules, on the website\`} onPress={() => void openSitePage(RULES)} />
        <Row title="Teams" onPress={openSitePage} />
        <Row title="Players" onPress={() => Linking.openURL(PLAYERS)} />
        <T>
          Do this on the web
        </T>
      </List>
    );`;
  expect(doorsIn(page)).toEqual([
    "openSitePage",
    "rules, on the website",
    "openSitePage(RULES)",
    "openSitePage",
    "Linking.openURL(PLAYERS)",
    "Do this on the web",
  ]);
});
