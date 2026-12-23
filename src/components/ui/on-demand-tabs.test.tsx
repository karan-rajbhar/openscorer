import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OnDemandPanels, OnDemandTabs } from "./on-demand-tabs";
import { TabsContent, TabsList, TabsTrigger } from "./tabs";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

function Page() {
  return (
    <OnDemandTabs
      fallback="teams"
      tabs={["teams", "stats", "members"]}
      onDemand={["stats", "members"]}
    >
      <TabsList>
        <TabsTrigger value="teams">Teams</TabsTrigger>
        <TabsTrigger value="stats">Stats</TabsTrigger>
        <TabsTrigger value="members">Members</TabsTrigger>
      </TabsList>
      <TabsContent value="teams">the teams</TabsContent>
      <OnDemandPanels>the page</OnDemandPanels>
    </OnDemandTabs>
  );
}

const renderTabs = () => render(<Page />);

const open = (name: string) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });

beforeEach(() => {
  replace.mockClear();
  window.history.replaceState(null, "", "/clubs/c1");
});

describe("OnDemandTabs", () => {
  it("opens the plain URL on the fallback tab, reading nothing", () => {
    renderTabs();
    expect(screen.getByText("the teams")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("fetches a costly fallback once when nothing cheap is offered", () => {
    // A visitor to a club with no teams: the plain URL opens on Stats.
    render(
      <OnDemandTabs fallback="stats" tabs={["stats", "members"]} onDemand={["stats", "members"]}>
        <TabsList>
          <TabsTrigger value="stats">Stats</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
        </TabsList>
        <OnDemandPanels>the page</OnDemandPanels>
      </OnDemandTabs>,
    );
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/clubs/c1?tab=stats", { scroll: false });
  });

  it("opens the tab a link names", () => {
    window.history.replaceState(null, "", "/clubs/c1?tab=stats");
    renderTabs();
    expect(screen.getByText("the page")).toBeInTheDocument();
  });

  it("ignores a tab this page does not offer", () => {
    window.history.replaceState(null, "", "/clubs/c1?tab=nonsense");
    renderTabs();
    expect(screen.getByText("the teams")).toBeInTheDocument();
  });

  it("fetches a costly tab when it is opened", () => {
    renderTabs();
    open("Stats");
    expect(replace).toHaveBeenCalledWith("/clubs/c1?tab=stats", {
      scroll: false,
    });
  });

  it("shows a skeleton, never another tab's content, until it arrives", () => {
    window.history.replaceState(null, "", "/clubs/c1?tab=stats");
    renderTabs();
    open("Members");
    expect(screen.queryByText("the page")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Loading")).toBeInTheDocument();
  });

  it("does not fetch a cheap tab", () => {
    window.history.replaceState(null, "", "/clubs/c1?tab=stats");
    renderTabs();
    open("Teams");
    expect(replace).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it("does not fetch again on coming back from a cheap tab", () => {
    renderTabs();
    open("Stats");
    open("Teams");
    open("Stats");
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("does not fetch the tab the page opened on", () => {
    window.history.replaceState(null, "", "/clubs/c1?tab=stats");
    renderTabs();
    open("Stats");
    expect(replace).not.toHaveBeenCalled();
  });

  it("fetches again once another costly tab has replaced it", () => {
    renderTabs();
    open("Stats");
    open("Members");
    open("Stats");
    expect(replace).toHaveBeenCalledTimes(3);
  });

  it("follows a link on the page itself to one of its tabs, and back", () => {
    const { rerender } = renderTabs();
    window.history.pushState(null, "", "/clubs/c1?tab=members");
    rerender(<Page />);
    expect(screen.getByRole("tab", { name: "Members" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("the page")).toBeInTheDocument();
    // The link brought the page along: it is not asked for a second time.
    open("Teams");
    open("Members");
    expect(replace).not.toHaveBeenCalled();
    window.history.replaceState(null, "", "/clubs/c1");
    rerender(<Page />);
    expect(screen.getByText("the teams")).toBeInTheDocument();
  });

  it("stays on the tab chosen last when an earlier one arrives", () => {
    const { rerender } = renderTabs();
    open("Stats");
    open("Teams");
    window.history.replaceState(null, "", "/clubs/c1?tab=stats");
    rerender(<Page />);
    expect(screen.getByText("the teams")).toBeInTheDocument();
  });

  it("keeps the other parameters in the URL", () => {
    window.history.replaceState(null, "", "/clubs/c1?matches=100");
    renderTabs();
    open("Members");
    expect(replace).toHaveBeenCalledWith("/clubs/c1?matches=100&tab=members", {
      scroll: false,
    });
  });
});
