import { describe, expect, it } from "vitest";
import { svgProblem } from "./image-upload";

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const svg = (inside: string, attrs = "") => `<svg ${NS} ${attrs}>${inside}</svg>`;

describe("SVGs a drawing program saves", () => {
  it.each([
    ["Inkscape", `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!-- Created with Inkscape (http://www.inkscape.org/) -->
<svg width="100mm" viewBox="0 0 100 100" id="svg5"
   inkscape:version="1.2" sodipodi:docname="crest.svg"
   xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
   xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"
   xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
   xmlns:cc="http://creativecommons.org/ns#" xmlns:dc="http://purl.org/dc/elements/1.1/"
   xmlns="http://www.w3.org/2000/svg" xmlns:svg="http://www.w3.org/2000/svg">
  <sodipodi:namedview id="base" pagecolor="#ffffff" inkscape:zoom="0.7"/>
  <metadata><rdf:RDF><cc:Work rdf:about=""><dc:format>image/svg+xml</dc:format><dc:type rdf:resource="http://purl.org/dc/dcmitype/StillImage"/></cc:Work></rdf:RDF></metadata>
  <defs id="defs2"><inkscape:path-effect effect="spiro" id="p"/></defs>
  <svg:g inkscape:label="Layer 1"><path style="fill:#c00;stroke:none" d="M0 0h10v10z"/></svg:g>
</svg>`],
    ["Illustrator", `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 26.0.1, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<svg version="1.1" id="Layer_1" ${NS} xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px" viewBox="0 0 100 100" style="enable-background:new 0 0 100 100;" xml:space="preserve">
<style type="text/css">
	.st0{clip-path:url(#SVGID_2_);fill:#FFCC00;}
	.st1{font-family:'Myriad-Bold';}
</style>
<g><defs><rect id="SVGID_1_" width="100" height="100"/></defs><clipPath id="SVGID_2_"><use xlink:href="#SVGID_1_" style="overflow:visible;"/></clipPath><text transform="matrix(1 0 0 1 8 70)" class="st1">R &amp; C &lt;XI&gt;</text></g></svg>`],
    ["Figma", `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" ${NS}>
<g filter="url(#filter0_d)"><path fill-rule="evenodd" d="M1 1L2 2Z" fill="url(#paint0)"/></g>
<defs><filter id="filter0_d" color-interpolation-filters="sRGB"><feFlood flood-opacity="0" result="b"/><feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0"/><feOffset dy="4"/><feGaussianBlur stdDeviation="2"/><feBlend in2="b"/></filter>
<linearGradient id="paint0" x1="0"><stop stop-color="#fff"/><stop offset="1"/></linearGradient></defs></svg>`],
    ["an older clip art site", svg(`<metadata><rdf:RDF xmlns="http://web.resource.org/cc/" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><Work rdf:about=""><license rdf:resource="http://web.resource.org/cc/PublicDomain"/></Work></rdf:RDF></metadata><path d="M0 0"/>`)],
    ["CSS in CDATA", svg(`<style><![CDATA[ .a > .b { fill: #fff } ]]></style><path class="a" d="M0 0"/>`)],
    ["Inkscape, from a browser download with a number in its name", svg(`<g inkscape:label="Image (2)" inkscape:groupmode="layer"><path d="M0 0"/></g>`, `sodipodi:docname="image (1).svg" inkscape:export-filename="C:\\Users\\R\\image (3).png" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"`)],
    ["Inkscape's older text and its mesh colours", svg(`<defs><meshgradient id="m"><meshrow><meshpatch><stop offset="0"/></meshpatch></meshrow></meshgradient></defs><flowRoot xml:space="preserve"><flowRegion><rect width="9" height="9"/></flowRegion><flowPara>Tigers <flowSpan>XI</flowSpan></flowPara></flowRoot>`)],
    ["Illustrator, with a layer's name", svg(`<g id="Image__1_" data-name="Image (1)"/>`, 'data-name="image(1)"')],
    ["Visio, which names what it does not use", svg(`<v:documentProperties v:langID="1033"/><rect width="1" height="1"/>`, 'xmlns:ev="http://www.w3.org/2001/xml-events" xmlns:v="http://schemas.microsoft.com/visio/2003/SVGExtensions/"')],
    ["others that name HTML and formulas", svg(`<rect width="1" height="1"/>`, 'xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:m="http://www.w3.org/1998/Math/MathML"')],
    ["colours with spaces inside url()", svg(`<rect fill="url( '#a' )" stroke='url( "#b")'/>`)],
    ["an inline picture", svg(`<image width="1" height="1" xlink:href="data:image/png;base64,iVBORw0KGgo="/>`, 'xmlns:xlink="http://www.w3.org/1999/xlink"')],
  ])("are accepted: %s", (_name, text) => {
    expect(svgProblem(text)).toBeNull();
  });
});

describe("SVGs that hide what they do", () => {
  it.each([
    ["a script under another prefix", svg(`<a.b:script>alert(1)</a.b:script>`, 'xmlns:a.b="http://www.w3.org/2000/svg"')],
    ["a script under a prefix in another alphabet", svg(`<\u00e9:script>alert(1)</\u00e9:script>`, 'xmlns:\u00e9="http://www.w3.org/2000/svg"')],
    ["a script whose prefix differs in case only", svg(`<A:script>alert(1)</A:script>`, 'xmlns:A="http://www.w3.org/2000/svg" xmlns:a="http://harmless.example/"')],
    ["a prefix named like a part of the language", svg(`<constructor:script/>`)],
    ["an HTML element", svg(`<h:body><h:img src="#"/></h:body>`, 'xmlns:h="http://www.w3.org/1999/xhtml"')],
    ["HTML as the default further in", svg(`<g><img xmlns="http://www.w3.org/1999/xhtml" src="#"/></g>`)],
    ["a namespace spelt with character codes", svg(`<x:p/>`, 'xmlns:x="http://www.w3.org/1999/xhtm&#108;"')],
    ["an element SVG does not have", svg(`<portal/>`)],
    ["a style sheet instruction", `<?xml version="1.0"?><?xml-stylesheet type="text/xsl" href="#x"?>${svg("")}`],
    ["a style sheet of another kind", svg(`<xsl:stylesheet id="x"/>`, 'xmlns:xsl="http://www.w3.org/1999/XSL/Transform"')],
    ["a base for its links", svg(`<use href="#a"/>`, 'xml:base="https://evil.example/x.svg"')],
    ["url() spelt with character codes", svg(`<rect style="fill:&#117;rl(https://evil.example/a)"/>`)],
    ["url() spelt with CSS codes", svg(`<style>rect{fill:\\75 rl(https://evil.example/a)}</style>`)],
    ["@import spelt with CSS codes", svg(`<style>\\40 import "https://evil.example/a.css";</style>`)],
    ["url() in CDATA", svg(`<style><![CDATA[rect{fill:u\\rl("https://evil.example/a")}]]></style>`)],
    ["a picture without url()", svg(`<style>g{background:image-set("https://evil.example/a" 1x)}</style>`)],
    ["a script after a comment that only looks closed", svg(`<!--><![CDATA[--><a.b:script xmlns:a.b="http://www.w3.org/2000/svg">alert(1)</a.b:script><!--]]>-->`)],
    ["the same with one more dash", svg(`<!---><![CDATA[--><a.b:script xmlns:a.b="http://www.w3.org/2000/svg">alert(1)</a.b:script><!--]]>-->`)],
    ["a script in a namespace spelt with long character codes", svg(`<a.b:script xmlns:a.b="&#x0000000068;ttp://www.w3.org/2000/svg">alert(1)</a.b:script>`)],
    ["an HTML script spelt so", svg(`<a.b:script xmlns:a.b="&#0000000104;ttp://www.w3.org/1999/xhtml">alert(1)</a.b:script>`)],
    ["a picture from elsewhere spelt so", svg(`<a.b:image xmlns:a.b="&#x0000000068;ttp://www.w3.org/2000/svg" href="https://evil.example/it's.png"/>`)],
    ["url() spelt with long character codes", svg(`<style>svg{fill:&#x0000000075;rl(https://evil.example/a)}</style>`)],
    ["url() between texts that look like a comment", svg(`<style>g{font-family:"/*"} svg{fill:\\75rl(https://evil.example/a)} g{font-family:"*/"}</style>`)],
    ["url() between codes that look like a comment", svg(`<style>g{--a:\\2f *} svg{fill:\\75rl(https://evil.example/a)} g{--b:*/}</style>`)],
    ["image-set() between such texts", svg(`<style>g{font-family:"/*"} svg{background:image-set("https://evil.example/a" 1x)} g{font-family:"*/"}</style>`)],
    ["url() with a line end after a CSS code", svg(`<style>svg{fill:\\75\r\nrl(https://evil.example/a)}</style>`)],
    ["the same line end as character codes", svg(`<style>svg{fill:\\75&#13;&#10;rl(https://evil.example/a)}</style>`)],
    ["an HTML element whose name was declared further out", svg(`<g><g><h:p/></g></g>`, 'xmlns:h="http://www.w3.org/1999/xhtml"')],
    ["a prefix that means SVG again once its element is closed", svg(`<g xmlns:x="http://harmless.example/"/><x:script/>`, 'xmlns:x="http://www.w3.org/2000/svg"')],
    ["another encoding", `<?xml version="1.0" encoding="UTF-7"?>${svg("")}`],
    ["a tag that never closes", svg(`<g>`)],
    ["a tag inside a tag", svg(`<rect <script/>`)],
    ["more after the picture", `${svg("")}<script/>`],
    ["thousands of tags inside each other", svg("<g>".repeat(5000) + "</g>".repeat(5000))],
  ])("are refused: %s", (_name, text) => {
    expect(svgProblem(text)).toBeTruthy();
  });

  it("are read quickly, however they are made", () => {
    const started = performance.now();
    for (const text of [
      svg("<".repeat(300_000)),
      `<svg ${" ".repeat(300_000)}`,
      `<svg ${"a ".repeat(150_000)}>`,
      `<svg a="${"\\6".repeat(100_000)}">`,
      svg(`<style>${"@".repeat(300_000)}</style>`),
      `<!--${"-".repeat(300_000)}`,
      // 26 of these took half a second, and each one more twice as long.
      `${"<!---->".repeat(40_000)}<g/>`,
      `<svg ${NS}>${"<!---->".repeat(40_000)}<p`,
      `<?xml ${"?".repeat(300_000)}`,
      `<svg ${"a='".repeat(100_000)}`,
      svg(`<g fill="url(${" ".repeat(300_000)}#a)"/>`),
      svg(`<g fill="url(${" ".repeat(300_000)}x"/>`),
      svg(`<g fill="url(${" ".repeat(300_000)}'${" ".repeat(300_000)}x"/>`),
      svg(`<style>${"url( ".repeat(60_000)}</style>`),
      svg(`<style>${"/*a".repeat(100_000)}</style>`),
      svg("<g/>".repeat(75_000), Array.from({ length: 20_000 }, (_, i) => `xmlns:p${i}="b"`).join(" ")),
      svg('<g xmlns:p="b"/>'.repeat(20_000), Array.from({ length: 20_000 }, (_, i) => `xmlns:p${i}="b"`).join(" ")),
      svg(`${'<g xmlns:p="b">'.repeat(190)}${"<g/>".repeat(75_000)}${"</g>".repeat(190)}`),
      svg(`<g a="&#${"0".repeat(300_000)}"/>`),
    ]) {
      svgProblem(text);
    }
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
