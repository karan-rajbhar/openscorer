import * as React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { OnDemandPage, OnDemandPanels, OnDemandTabs } from "./on-demand-tabs";
import { TabsContent, TabsList, TabsTrigger } from "./tabs";

/**
 * The router as Next 16 has it (app-router-instance.js, restore-reducer.js):
 * a navigation is on its way until its answer brings URL and page together;
 * `history.replaceState`, Back or another navigation drops one that still is;
 * `replaceState` changes the URL and leaves the page as it is.
 */
const COSTLY = ["stats", "members"];
const pageFor = (search: string) => {
  const tab = new URLSearchParams(search).get("tab");
  return tab && COSTLY.includes(tab) ? tab : null;
};
const replaceState = window.history.replaceState.bind(window.history);
const next = {
  search: "",
  /** The tab `page.tsx` was last rendered for. */
  page: null as string | null,
  history: [] as Array<{ search: string; page: string | null }>,
  coming: null as { search: string; push: boolean } | null,
  show: () => {},
  go(search: string, page: string | null) {
    next.search = search;
    next.page = page;
    replaceState(null, "", `/clubs/c1${search}`);
    act(() => next.show());
  },
};
const replace = vi.fn((href: string, options: object) => {
  expect(options).toEqual({ scroll: false });
  next.coming = { search: new URL(href, "http://x").search, push: false };
});
const arrives = () => {
  const { search, push } = next.coming!;
  next.coming = null;
  if (push) next.history.push({ search: next.search, page: next.page });
  next.go(search, pageFor(search));
};
const link = (search: string) => {
  next.coming = { search, push: true };
  arrives();
};
const back = () => {
  next.coming = null;
  const to = next.history.pop()!;
  next.go(to.search, to.page);
};
/** `router.refresh()`, or a server action that revalidates the page. */
const refresh = () => next.go(next.search, pageFor(next.search));

window.history.replaceState = (_state, _title, url) => {
  next.coming = null;
  replaceState(null, "", url);
  next.search = window.location.search;
  next.show();
};
afterAll(() => {
  window.history.replaceState = replaceState;
});

vi.mock("next/navigation", () => {
  const router = {
    replace: (href: string, options: object) => replace(href, options),
  };
  return {
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(next.search),
  };
});

const TABS = ["teams", "seasons", "stats", "members"];

function Club({ tabs = TABS }: { tabs?: string[] }) {
  const [, again] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    next.show = again;
  }, []);
  return (
    <OnDemandTabs fallback={tabs[0]!} tabs={tabs} onDemand={COSTLY}>
      <TabsList>
        {tabs.map((tab) => (
          <TabsTrigger key={tab} value={tab}>
            {tab}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="teams">the teams</TabsContent>
      <TabsContent value="seasons">the seasons</TabsContent>
      <OnDemandPanels>
        {next.page && (
          <OnDemandPage tab={next.page}>the {next.page}</OnDemandPage>
        )}
      </OnDemandPanels>
    </OnDemandTabs>
  );
}

const begin = (search = "", tabs?: string[]) => {
  Object.assign(next, {
    search,
    page: pageFor(search),
    history: [],
    coming: null,
  });
  replaceState(null, "", `/clubs/c1${search}`);
  render(<Club tabs={tabs} />);
};
const open = (name: string) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
/** The tab that is open, and what is under it. */
const shown = () => {
  const panels = screen.getAllByRole("tabpanel");
  expect(panels).toHaveLength(1);
  return [
    screen.getByRole("tab", { selected: true }).textContent,
    panels[0]!.querySelector('[aria-label="Loading"]')
      ? "loading"
      : panels[0]!.textContent,
  ];
};

beforeEach(() => {
  replace.mockClear();
});

describe("OnDemandTabs", () => {
  it("opens the plain URL on the fallback tab, reading nothing", () => {
    begin();
    expect(shown()).toEqual(["teams", "the teams"]);
    expect(replace).not.toHaveBeenCalled();
  });

  it("fetches a costly fallback once when nothing cheap is offered", () => {
    // A visitor to a club with no teams: the plain URL opens on Stats.
    begin("", COSTLY);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace.mock.calls[0]![0]).toBe("/clubs/c1?tab=stats");
    expect(shown()).toEqual(["stats", "loading"]);
    arrives();
    expect(shown()).toEqual(["stats", "the stats"]);
  });

  it("opens the tab a link names", () => {
    begin("?tab=stats");
    expect(shown()).toEqual(["stats", "the stats"]);
  });

  it("ignores a tab this page does not offer", () => {
    begin("?tab=nonsense");
    expect(shown()).toEqual(["teams", "the teams"]);
  });

  it("fetches a costly tab when it is opened, a skeleton until it is there", () => {
    begin("?matches=100");
    open("stats");
    expect(replace.mock.calls[0]![0]).toBe("/clubs/c1?matches=100&tab=stats");
    expect(shown()).toEqual(["stats", "loading"]);
    arrives();
    expect(shown()).toEqual(["stats", "the stats"]);
  });

  it("shows a skeleton, never another tab's content, until it arrives", () => {
    begin("?tab=stats");
    open("members");
    expect(shown()).toEqual(["members", "loading"]);
    arrives();
    expect(shown()).toEqual(["members", "the members"]);
  });

  it("does not fetch a cheap tab", () => {
    begin("?tab=stats");
    open("teams");
    expect(shown()).toEqual(["teams", "the teams"]);
    expect(replace).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it("does not fetch again on coming back from a cheap tab", () => {
    begin();
    open("stats");
    arrives();
    open("teams");
    open("stats");
    expect(shown()).toEqual(["stats", "the stats"]);
    expect(window.location.search).toBe("?tab=stats");
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("fetches again once another costly tab has replaced it", () => {
    begin();
    for (const tab of ["stats", "members", "stats"]) {
      open(tab);
      arrives();
      expect(shown()).toEqual([tab, `the ${tab}`]);
    }
    expect(replace).toHaveBeenCalledTimes(3);
  });

  it("asks again for one that was left before it arrived", () => {
    begin();
    open("stats");
    open("seasons");
    expect(shown()).toEqual(["seasons", "the seasons"]);
    open("stats");
    expect(shown()).toEqual(["stats", "loading"]);
    arrives();
    expect(shown()).toEqual(["stats", "the stats"]);
  });

  it("stays on the tab chosen last while the URL is behind", () => {
    begin();
    open("stats");
    open("members");
    expect(shown()).toEqual(["members", "loading"]);
    arrives();
    expect(shown()).toEqual(["members", "the members"]);
  });

  it("follows a link on the page itself to one of its tabs, and Back", () => {
    begin();
    link("?tab=members");
    expect(shown()).toEqual(["members", "the members"]);
    back();
    expect(shown()).toEqual(["teams", "the teams"]);
    // The page went back too, so it is asked for the tab again.
    open("members");
    expect(shown()).toEqual(["members", "loading"]);
    arrives();
    expect(shown()).toEqual(["members", "the members"]);
  });

  it("follows a link after a tab that was left before it arrived", () => {
    begin("?tab=seasons");
    open("members");
    open("teams");
    link("?tab=members");
    expect(shown()).toEqual(["members", "the members"]);
  });

  it("asks again for a tab that a refresh elsewhere took from the page", () => {
    begin();
    open("stats");
    arrives();
    open("teams");
    refresh();
    open("stats");
    expect(shown()).toEqual(["stats", "loading"]);
    arrives();
    expect(shown()).toEqual(["stats", "the stats"]);
  });
});
