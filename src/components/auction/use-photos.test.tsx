import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLoadedPhoto, usePhotosAhead } from "./use-photos";

/** Every photo asked for, in order, to answer by hand. */
let asked: { src: string; onload: () => void; onerror: () => void }[];

beforeEach(() => {
  asked = [];
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      onload = () => undefined;
      onerror = () => undefined;
      constructor() {
        asked.push(this);
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const answer = (src: string, how: "onload" | "onerror" = "onload") =>
  act(async () => asked.find((x) => x.src === src)![how]());

function Photo({ url }: { url: string | null }) {
  return <p>{useLoadedPhoto(url) ?? "initials"}</p>;
}
function Ahead({ urls }: { urls: string[] }) {
  usePhotosAhead(urls);
  return null;
}

describe("an auction's photos", () => {
  it("show once they are here, the initials until then", async () => {
    const view = render(<Photo url="https://x/one.jpg" />);
    expect(screen.getByText("initials")).toBeInTheDocument();
    await answer("https://x/one.jpg");
    expect(screen.getByText("https://x/one.jpg")).toBeInTheDocument();
    // The next player's, which cannot be loaded.
    view.rerender(<Photo url="https://x/gone.jpg" />);
    await answer("https://x/gone.jpg", "onerror");
    expect(screen.getByText("initials")).toBeInTheDocument();
  });

  it("are fetched ahead a few at a time, and are there at once when needed", async () => {
    const urls = ["a", "b", "c", "d"].map((x) => `https://x/${x}.jpg`);
    const view = render(<Ahead urls={urls} />);
    expect(asked.map((x) => x.src)).toEqual(urls.slice(0, 3));
    // A bid came in: the same photos again.
    view.rerender(<Ahead urls={[...urls]} />);
    expect(asked).toHaveLength(3);
    await answer(urls[1]!);
    expect(asked.map((x) => x.src)).toEqual(urls);
    render(<Photo url={urls[1]!} />);
    expect(screen.getByText(urls[1]!)).toBeInTheDocument();
    expect(asked).toHaveLength(4);
  });
});
