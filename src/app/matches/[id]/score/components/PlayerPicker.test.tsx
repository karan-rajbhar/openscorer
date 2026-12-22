import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { recentPlayers, rememberPlayer } from "~/lib/recent-players";
import { PlayerDescribeContext } from "~/components/players/recent-players";
import { MyPlayersContext } from "~/components/players/your-players";
import type { MyPlayer } from "~/lib/my-players";
import type { PlayerSearchResult } from "~/lib/player-search";
import { PlayerPicker, PlayerSearchContext } from "./PlayerPicker";
import type { PickerRow } from "./player-rows";

// Players a device added lately are offered as a name is typed: each test
// starts on a device that has added nobody.
beforeEach(() => localStorage.clear());

const rows: PickerRow[] = [
  { id: "a", name: "Anil Kumble", role: "(c)", detail: "2-0-14-1" },
  { id: "b", name: "Bhuvi Kumar", tag: "Bowling" },
  { id: "c", name: "Chahal", disabledReason: "Bowled last over" },
  { id: "d", name: "Deepak Chahar", note: "Quota used" },
];

const many: PickerRow[] = Array.from({ length: 10 }, (_, i) => ({
  id: `p${i}`,
  name: `Player ${i}`,
}));

describe("PlayerPicker", () => {
  it("renders rows in the given order with role, figures, tags and reasons", () => {
    render(
      <PlayerPicker
        label="Choose"
        rows={rows}
        selectedId="a"
        onSelect={vi.fn()}
      />,
    );
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("data-player-id"))).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(radios[0]).toHaveTextContent("(c)");
    expect(radios[0]).toHaveTextContent("2-0-14-1");
    expect(radios[0]).toHaveAttribute("aria-checked", "true");
    expect(radios[1]).toHaveTextContent("Bowling");
    expect(radios[2]).toBeDisabled();
    expect(radios[2]).toHaveTextContent("Bowled last over");
    expect(radios[3]).toBeEnabled();
    expect(radios[3]).toHaveTextContent("Quota used");
  });

  it("selects on tap and ignores disabled rows", () => {
    const onSelect = vi.fn();
    render(
      <PlayerPicker
        label="Choose"
        rows={rows}
        selectedId={null}
        onSelect={onSelect}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: /Bhuvi/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Chahal, Bowled/ }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("b");
  });

  it("never changes the keyboard's Enter label while a name is typed", () => {
    // Chrome on Android restarts the keyboard when it changes, and Samsung's
    // then types the next letter over the ones before it.
    render(
      <PlayerPicker
        label="Choose"
        rows={many}
        selectedId={null}
        onSelect={vi.fn()}
        addPlayer={{ teamName: "Reds", onAdd: vi.fn() }}
      />,
    );
    const box = screen.getByRole("searchbox");
    const keyboard = () =>
      ["enterkeyhint", "inputmode", "type", "autocapitalize"].map((a) =>
        box.getAttribute(a),
      );
    const before = keyboard();
    // "Pl" is in the squad, "Pla" + "n" is nobody, and back again.
    for (const typed of ["P", "Pl", "Plan", "Plant", "Pl", ""]) {
      fireEvent.change(box, { target: { value: typed } });
      expect(keyboard()).toEqual(before);
      expect(screen.getByRole("searchbox")).toBe(box);
    }
  });

  it("picks nobody when Enter is pressed with nothing typed", () => {
    const onSelect = vi.fn();
    render(
      <PlayerPicker
        label="Choose"
        rows={many}
        selectedId={null}
        onSelect={onSelect}
      />,
    );
    const box = screen.getByRole("searchbox");
    box.focus();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();
    expect(box).not.toHaveFocus();
  });

  it("hides search for short lists and shows it for long ones", () => {
    const { rerender } = render(
      <PlayerPicker
        label="Choose"
        rows={rows}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();

    rerender(
      <PlayerPicker
        label="Choose"
        rows={many}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "player 7" },
    });
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByRole("radio", { name: "Player 7" })).toBeInTheDocument();
  });

  it("supports keyboard: Enter in search picks the first match, arrows move, Enter on a row submits", () => {
    const onSelect = vi.fn();
    const onSubmit = vi.fn();
    render(
      <PlayerPicker
        label="Choose"
        rows={many}
        selectedId={null}
        onSelect={onSelect}
        onSubmit={onSubmit}
      />,
    );
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "player" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onSelect).toHaveBeenLastCalledWith("p0");
    expect(screen.getByRole("radio", { name: "Player 0" })).toHaveFocus();

    fireEvent.keyDown(screen.getByRole("radio", { name: "Player 0" }), {
      key: "ArrowDown",
    });
    const second = screen.getByRole("radio", { name: "Player 1" });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: "Enter" });
    expect(onSelect).toHaveBeenLastCalledWith("p1");
    expect(onSubmit).toHaveBeenCalledWith("p1");

    fireEvent.keyDown(screen.getByRole("radio", { name: "Player 0" }), {
      key: "ArrowUp",
    });
    expect(search).toHaveFocus();
  });

  it("offers to add a typed name that is not in the squad and selects the new player", async () => {
    const onSelect = vi.fn();
    const onAdd = vi.fn().mockResolvedValue("new-id");
    render(
      <PlayerPicker
        label="Choose"
        rows={rows}
        selectedId={null}
        onSelect={onSelect}
        addPlayer={{ teamName: "Team A", onAdd }}
      />,
    );
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "  Rahul   Dravid " } });
    expect(screen.getByText(/No player matches/)).toBeInTheDocument();
    // Enter with no match adds.
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Rahul Dravid"));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("new-id"));
    await waitFor(() => expect(search).toHaveValue(""));
  });

  it("asks before a second player of a name in the squad, and offers the one there", () => {
    const onSelect = vi.fn();
    const onAdd = vi.fn();
    render(
      <PlayerPicker
        label="Choose"
        rows={rows}
        selectedId={null}
        onSelect={onSelect}
        addPlayer={{ teamName: "Team A", onAdd }}
      />,
    );
    const type = () =>
      fireEvent.change(screen.getByRole("searchbox"), {
        target: { value: "anil kumble" },
      });
    const addNew = () =>
      fireEvent.click(
        screen.getByRole("button", { name: /Add .anil kumble. as a new player/ }),
      );
    type();
    addNew();
    expect(onAdd).not.toHaveBeenCalled();
    const question = screen.getByRole("group", { name: "Is this Anil Kumble?" });
    expect(question).toHaveFocus();
    expect(question).toHaveTextContent("Anil Kumble is already in Team A.");
    fireEvent.click(screen.getByRole("button", { name: "Yes, pick Anil Kumble" }));
    expect(onSelect).toHaveBeenCalledWith("a");

    type();
    addNew();
    fireEvent.click(
      screen.getByRole("button", { name: /No, add a second .anil kumble./ }),
    );
    expect(onAdd).toHaveBeenCalledWith("anil kumble");
  });

  it("keeps the typed name when adding fails", async () => {
    const onAdd = vi.fn().mockResolvedValue(null);
    const onSelect = vi.fn();
    render(
      <PlayerPicker
        label="Choose"
        rows={rows}
        selectedId={null}
        onSelect={onSelect}
        addPlayer={{ teamName: "Team A", onAdd }}
      />,
    );
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "Zaheer" } });
    fireEvent.click(screen.getByRole("button", { name: /Add .Zaheer. as a new player/ }));
    await waitFor(() => expect(onAdd).toHaveBeenCalled());
    expect(onSelect).not.toHaveBeenCalled();
    expect(search).toHaveValue("Zaheer");
  });

  it("explains an empty squad", () => {
    render(
      <PlayerPicker
        label="Choose"
        rows={[]}
        selectedId={null}
        onSelect={vi.fn()}
        addPlayer={{ teamName: "Team A", onAdd: vi.fn() }}
      />,
    );
    expect(
      screen.getByText("No players in Team A yet. Type a name to add one."),
    ).toBeInTheDocument();
  });
});

describe("PlayerPicker add while typing", () => {
  it("lists the squad, then people on OpenScorer, then a new player", async () => {
    render(
      <PlayerSearchContext.Provider
        value={async () => ({ players: [{ id: "x", name: "Anil More" }], more: false })}
      >
        <PlayerPicker
          label="Choose batter"
          rows={[
            { id: "a", name: "Anil Kumble" },
            { id: "b", name: "Bhuvi Kumar" },
          ]}
          selectedId={null}
          onSelect={vi.fn()}
          addPlayer={{ teamName: "Mumbai", onAdd: vi.fn() }}
          noun="batter"
        />
      </PlayerSearchContext.Provider>,
    );
    const box = screen.getByRole("searchbox", { name: "Search or add a batter" });
    // The box says that it adds, too.
    expect(box).toHaveAttribute("placeholder", "Find or add a batter");
    fireEvent.change(box, { target: { value: "Anil" } });
    const order = [
      box,
      screen.getByRole("radio", { name: /Anil Kumble/ }),
      await screen.findByRole("button", { name: /Add Anil More to Mumbai/ }),
      screen.getByRole("button", { name: /Add .Anil. as a new player to Mumbai/ }),
    ];
    for (const [i, el] of order.slice(1).entries()) {
      expect(
        order[i]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("shows a squad player spelt another way at once, and Enter does not pick them", () => {
    const onSelect = vi.fn();
    render(
      <PlayerPicker
        label="Choose batter"
        rows={[
          { id: "s", name: "Naveen Sir" },
          { id: "b", name: "Bhuvi Kumar" },
        ]}
        selectedId={null}
        onSelect={onSelect}
        addPlayer={{ teamName: "Mumbai", onAdd: vi.fn() }}
      />,
    );
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "Navin" } });
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    const row = screen.getByRole("radio", { name: "Naveen Sir" });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();
    expect(row).toHaveFocus();
  });

  it("a pick ends the search: the whole squad is back", () => {
    const onSelect = vi.fn();
    render(
      <PlayerPicker
        label="Choose batter"
        rows={rows}
        selectedId={null}
        onSelect={onSelect}
        addPlayer={{ teamName: "Mumbai", onAdd: vi.fn() }}
      />,
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "bhu" } });
    fireEvent.click(screen.getByRole("radio", { name: /Bhuvi/ }));
    expect(onSelect).toHaveBeenCalledWith("b");
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getAllByRole("radio")).toHaveLength(rows.length);
  });

  it("suggests registered players and adds the one picked instead of a new one", async () => {
    const onSelect = vi.fn();
    const onAdd = vi.fn().mockResolvedValue("u-rahul");
    const find = vi.fn().mockResolvedValue({
      players: [
        { id: "u-rahul", name: "Rahul Dravid", username: "rahul", matches: 42 },
      ],
      more: false,
    });
    render(
      <PlayerSearchContext.Provider value={find}>
        <PlayerPicker
          label="Choose"
          rows={rows}
          selectedId={null}
          onSelect={onSelect}
          addPlayer={{ teamName: "Team A", onAdd }}
        />
      </PlayerSearchContext.Provider>,
    );
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "rahul" } });
    const pick = await screen.findByRole("button", {
      name: /Add Rahul Dravid to Team A/,
    });
    expect(find).toHaveBeenCalledWith("rahul");
    // Told apart from another Rahul by the matches played.
    expect(pick).toHaveTextContent("@rahul · 42 matches");
    expect(
      screen.getByRole("button", { name: /Add .rahul. as a new player to Team A/ }),
    ).toBeInTheDocument();

    // Enter does not guess between them.
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();

    fireEvent.click(pick);
    await waitFor(() =>
      expect(onAdd).toHaveBeenCalledWith("Rahul Dravid", "u-rahul"),
    );
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("u-rahul"));
  });

  it("does not look up registered players while adding is unavailable", () => {
    const find = vi.fn().mockResolvedValue([]);
    render(
      <PlayerSearchContext.Provider value={find}>
        <PlayerPicker
          label="Choose"
          rows={rows}
          selectedId={null}
          onSelect={vi.fn()}
          addPlayer={{
            teamName: "Team A",
            onAdd: vi.fn(),
            disabledReason: "Offline",
          }}
        />
      </PlayerSearchContext.Provider>,
    );
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "rahul" },
    });
    expect(find).not.toHaveBeenCalled();
  });
});

describe("PlayerPicker never suggests a duplicate by accident", () => {
  const none = { players: [], more: false };

  function renderPicker(
    find: (q: string) => Promise<unknown>,
    props: Partial<Parameters<typeof PlayerPicker>[0]> = {},
    onAdd = vi.fn().mockResolvedValue("new-id"),
  ) {
    render(
      <PlayerSearchContext.Provider value={find as never}>
        <PlayerPicker
          label="Choose"
          rows={rows}
          selectedId={null}
          onSelect={vi.fn()}
          addPlayer={{ teamName: "Lions", onAdd }}
          {...props}
        />
      </PlayerSearchContext.Provider>,
    );
    return onAdd;
  }
  const type = (value: string) =>
    fireEvent.change(screen.getByRole("searchbox"), { target: { value } });

  it("adds nobody while the search has not answered", () => {
    const onAdd = renderPicker(() => new Promise(() => {}));
    type("Virat Kohli");
    expect(
      screen.getByText("Looking for “Virat Kohli” on OpenScorer"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add .Virat Kohli. as a new player/ })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("times the wait for each name, and Enter adds nobody unchecked", () => {
    vi.useFakeTimers();
    try {
      const onAdd = renderPicker(() => new Promise(() => {}));
      const addNew = (name: string) =>
        screen.getByRole("button", {
          name: `Add “${name}” as a new player to Lions`,
        });
      // Typed slowly on a weak signal: no answer in all that time.
      for (const typed of ["Vi", "Vira", "Virat", "Virat K"]) {
        type(typed);
        act(() => void vi.advanceTimersByTime(800));
      }
      expect(addNew("Virat K")).toBeDisabled();
      fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
      expect(onAdd).not.toHaveBeenCalled();
      // Waited for long enough: a tap may add them, Enter still does not.
      act(() => void vi.advanceTimersByTime(800));
      expect(addNew("Virat K")).toBeEnabled();
      fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
      expect(onAdd).not.toHaveBeenCalled();
      fireEvent.click(addNew("Virat K"));
      expect(onAdd).toHaveBeenCalledWith("Virat K");
    } finally {
      vi.useRealTimers();
    }
  });

  it("adds a new player on Enter once the search has found nobody", async () => {
    const onAdd = renderPicker(async () => none);
    type("Virat Kohli");
    await screen.findByText("Nobody on OpenScorer matches “Virat Kohli”.");
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Virat Kohli"));
  });

  it("says a failed search failed, offers another try, and Enter adds nobody", async () => {
    const find = vi
      .fn()
      .mockRejectedValueOnce(new Error("Failed to find Server Action"))
      .mockResolvedValueOnce({
        players: [{ id: "v", name: "Virat Kohli", matches: 12 }],
        more: false,
      });
    const onAdd = renderPicker(find);
    type("Virat");
    await screen.findByText(/Could not check whether “Virat”/);
    expect(screen.queryByText(/No player matches/)).toBeNull();
    expect(screen.queryByText(/Nobody on OpenScorer/)).toBeNull();
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("button", { name: /Add Virat Kohli to Lions/ }),
    ).toBeInTheDocument();
  });

  it("still lets the scorer add a new player after a failed search", async () => {
    const onAdd = renderPicker(() => Promise.reject(new Error("offline")));
    type("Virat");
    await screen.findByText(/Could not check/);
    fireEvent.click(screen.getByRole("button", { name: /Add .Virat. as a new player/ }));
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Virat"));
  });

  it("finds a squad player by @username, and a username is never a new name", async () => {
    const onAdd = renderPicker(async () => none, {
      rows: [{ id: "r", name: "Rahul Sharma", username: "rahul_sharma" }],
    });
    type("@rahul_sh");
    const row = screen.getByRole("radio", { name: /Rahul Sharma/ });
    expect(row).toHaveTextContent("@rahul_sharma");
    await waitFor(() => expect(screen.queryByText(/Looking for/)).toBeNull());
    expect(screen.queryByRole("button", { name: /Add .@/ })).toBeNull();
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("says nobody has a username rather than offering to create it", async () => {
    const onAdd = renderPicker(async () => none);
    type("@nobody");
    await screen.findByText("Nobody has the username @nobody.");
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("shows a squad row the search found, even if its own text does not match", async () => {
    renderPicker(async () => ({
      players: [{ id: "a", name: "Anil Kumble", username: "jumbo" }],
      more: false,
    }));
    type("@jumbo");
    expect(
      await screen.findByRole("radio", { name: /Anil Kumble/ }),
    ).toBeInTheDocument();
    // Listed once: as the row, not again as someone to add.
    expect(screen.queryByRole("button", { name: /Anil Kumble/ })).toBeNull();
  });

  it("finds squad rows with words apart or out of order", () => {
    renderPicker(async () => none, {
      rows: [{ id: "r", name: "Rahul Kumar Sharma" }],
    });
    type("sharma rahul");
    expect(screen.getByRole("radio", { name: /Rahul Kumar Sharma/ })).toBeInTheDocument();
  });

  it("offers someone in the other side's squad instead of hiding them", async () => {
    const onAdd = renderPicker(async () => ({
      players: [{ id: "x", name: "Rohit Sharma", teams: ["Tigers"] }],
      more: false,
    }));
    type("Rohit");
    const pick = await screen.findByRole("button", {
      name: /Add Rohit Sharma to Lions/,
    });
    expect(pick).toHaveTextContent("Plays for Tigers");
    fireEvent.click(pick);
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Rohit Sharma", "x"));
  });

  it("says why someone cannot be added, and does not add them", async () => {
    const onAdd = renderPicker(async () => ({
      players: [
        {
          id: "x",
          name: "Rohit Sharma",
          teams: ["Tigers"],
          playedFor: "Tigers",
        },
      ],
      more: false,
    }));
    type("Rohit");
    const row = await screen.findByRole("button", { name: /Rohit Sharma/ });
    expect(row).toBeDisabled();
    expect(row).toHaveTextContent("Played for Tigers");
    fireEvent.click(row);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("says when more match than it lists", async () => {
    renderPicker(async () => ({
      players: Array.from({ length: 8 }, (_, i) => ({
        id: `r${i}`,
        name: `Rahul ${i}`,
      })),
      more: false,
    }));
    type("Rahul");
    await screen.findByText(/More players match/);
    expect(screen.getAllByRole("button", { name: /Add Rahul \d/ })).toHaveLength(5);
  });

  it("tells two rows of one name apart by username, and no others", () => {
    renderPicker(async () => none, {
      rows: [
        { id: "a", name: "Rahul Sharma", username: "rahul_sharma" },
        { id: "b", name: "Rahul Sharma", username: "rahul_sharma_1" },
        { id: "c", name: "Anil Kumble", username: "jumbo" },
      ],
    });
    expect(screen.getByRole("radio", { name: /rahul_sharma_1/ })).toBeInTheDocument();
    expect(screen.queryByText("@jumbo")).toBeNull();
  });

  /** The new-player row, once the search has answered. */
  const newRow = async (name: RegExp) => {
    const row = await screen.findByRole("button", { name });
    await waitFor(() => expect(row).toBeEnabled());
    return row;
  };

  it("asks before a second person of exactly that name", async () => {
    const onAdd = renderPicker(async () => ({
      players: [{ id: "x", name: "Rohit Sharma", username: "rohit", matches: 42 }],
      more: false,
    }));
    type("Rohit Sharma");
    await screen.findByRole("button", { name: /Add Rohit Sharma to Lions/ });
    fireEvent.click(await newRow(/Add .Rohit Sharma. as a new player/));
    expect(onAdd).not.toHaveBeenCalled();
    expect(
      screen.getByRole("group", { name: "Is this Rohit Sharma?" }),
    ).toHaveTextContent(
      "Rohit Sharma is already on OpenScorer (@rohit · 42 matches)",
    );
    fireEvent.click(
      screen.getByRole("button", { name: /No, add a second .Rohit Sharma./ }),
    );
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Rohit Sharma"));
  });

  it("lists a squad player who cannot be picked with why, and points to the fix", async () => {
    const onAdd = renderPicker(async () => none, {
      alsoNamed: [
        { id: "s", name: "Naveen sir", unavailable: "Has batted in this innings" },
      ],
    });
    // Nobody disappears without a reason, but only once asked for.
    expect(screen.queryByText("Naveen sir")).toBeNull();
    type("Navin Sir");
    expect(screen.getByRole("radio", { name: /Naveen sir/ })).toBeDisabled();
    fireEvent.click(await newRow(/Add .Navin Sir. as a new player/));
    expect(onAdd).not.toHaveBeenCalled();
    expect(
      screen.getByRole("group", { name: "Is this Naveen sir?" }),
    ).toHaveTextContent(
      "Naveen sir is in this squad (has batted in this innings). If the names were mixed up, use Fix a mistake",
    );
    expect(screen.queryByRole("button", { name: /Yes, pick/ })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: /add .Navin Sir. as a different person/ }),
    );
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Navin Sir"));
  });

  it("asks about a found player whose name sounds the same, and Yes adds them", async () => {
    const onAdd = renderPicker(async () => ({
      players: [{ id: "x", name: "Naveen Patil", username: "naveen", matches: 7 }],
      more: false,
    }));
    type("Navin Patil");
    await screen.findByRole("button", { name: /Add Naveen Patil to Lions/ });
    fireEvent.click(await newRow(/Add .Navin Patil. as a new player/));
    expect(onAdd).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Yes, pick Naveen Patil" }));
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Naveen Patil", "x"));
  });

  it("asks about the one in the squad before a stranger of the same name", async () => {
    renderPicker(
      async () => ({ players: [{ id: "x", name: "Naveen Sir" }], more: false }),
      { rows: [{ id: "s", name: "Naveen Sir" }] },
    );
    type("Navin");
    await screen.findByRole("button", { name: /Add Naveen Sir to Lions/ });
    fireEvent.click(await newRow(/Add .Navin. as a new player/));
    expect(
      screen.getByRole("group", { name: "Is this Naveen Sir?" }),
    ).toHaveTextContent("Naveen Sir is already in Lions.");
  });

  it("says who was added", async () => {
    renderPicker(async () => none);
    type("Virat Kohli");
    fireEvent.click(await newRow(/Add .Virat Kohli. as a new player/));
    expect(await screen.findByText("Virat Kohli added to Lions")).toBeInTheDocument();
    type("R");
    expect(screen.queryByText("Virat Kohli added to Lions")).toBeNull();
  });

  it("asks about the same first name only among the people on the screen", async () => {
    const onAdd = renderPicker(async () => none, {
      rows: [{ id: "aj", name: "Amit Jaiswal" }],
    });
    type("Amit");
    fireEvent.click(await newRow(/Add .Amit. as a new player/));
    expect(onAdd).not.toHaveBeenCalled();
    expect(
      screen.getByRole("group", { name: "Is this Amit Jaiswal?" }),
    ).toBeInTheDocument();
  });

  it("adds a name nobody has with one tap", async () => {
    const onAdd = renderPicker(async () => ({
      players: [{ id: "x", name: "Rohit Sharma" }],
      more: false,
    }));
    type("Rohit Verma");
    fireEvent.click(await newRow(/Add .Rohit Verma. as a new player/));
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Rohit Verma"));
  });

  describe("recently added", () => {
    beforeEach(() => localStorage.clear());

    it("shows once the box is used, and is one tap away", async () => {
      rememberPlayer({ id: "r", name: "Rahul Dravid", username: "rahul" });
      const onAdd = renderPicker(async () => none);
      expect(screen.queryByRole("group", { name: "Your players" })).toBeNull();
      fireEvent.focus(screen.getByRole("searchbox"));
      fireEvent.click(
        screen.getByRole("button", { name: /Add Rahul Dravid to Lions/ }),
      );
      await waitFor(() =>
        expect(onAdd).toHaveBeenCalledWith("Rahul Dravid", "r"),
      );
    });

    it("leaves out who is listed already", () => {
      rememberPlayer({ id: "a", name: "Anil Kumble" });
      renderPicker(async () => none);
      fireEvent.focus(screen.getByRole("searchbox"));
      expect(screen.queryByRole("group", { name: "Your players" })).toBeNull();
    });

    it("remembers a player once added", async () => {
      renderPicker(async () => ({
        players: [{ id: "x", name: "Rohit Sharma", username: "rohit" }],
        more: false,
      }));
      type("Rohit");
      fireEvent.click(
        await screen.findByRole("button", { name: /Add Rohit Sharma to Lions/ }),
      );
      await waitFor(() =>
        expect(recentPlayers().map((p) => p.id)).toEqual(["new-id"]),
      );
    });

    it("gives way to what is typed, unless it is them", () => {
      rememberPlayer({ id: "r", name: "Rahul Dravid" });
      renderPicker(async () => none);
      fireEvent.focus(screen.getByRole("searchbox"));
      type("Xy");
      expect(screen.queryByRole("button", { name: /Rahul Dravid/ })).toBeNull();
      type("Rah");
      expect(
        screen.getByRole("button", { name: /Add Rahul Dravid to Lions/ }),
      ).toBeInTheDocument();
    });
  });

  describe("the scorer's own players", () => {
    const mine = (id: string, name: string, teams: number): MyPlayer => ({
      id,
      name,
      username: null,
      teams,
      latest: ["Sunday A", "Lions 11"].slice(0, Math.min(teams, 2)),
    });
    const REGULARS = [
      mine("a", "Anil Kumble", 9), // in this squad already
      mine("s", "Sagar More", 8),
      mine("o", "Omkar Patil", 6), // in the other side's squad
      mine("n", "Nilesh Jadhav", 1),
    ];
    function renderWithRegulars(
      find: Parameters<typeof renderPicker>[0] = async () => none,
    ) {
      const onAdd = vi.fn().mockResolvedValue("new-id");
      const search = vi.fn(find as (q: string) => Promise<PlayerSearchResult>);
      render(
        <MyPlayersContext.Provider value={REGULARS}>
          <PlayerDescribeContext.Provider
            value={(p) => ({ ...p, teams: p.id === "o" ? ["Tigers"] : [] })}
          >
            <PlayerSearchContext.Provider value={search}>
              <PlayerPicker
                label="Choose"
                rows={[{ id: "a", name: "Anil Kumble" }]}
                selectedId={null}
                onSelect={() => {}}
                addPlayer={{ teamName: "Lions", onAdd }}
              />
            </PlayerSearchContext.Provider>
          </PlayerDescribeContext.Provider>
        </MyPlayersContext.Provider>,
      );
      return { onAdd, search };
    }

    it("are one tap away before anything is typed: those in neither squad, regulars first", async () => {
      const { onAdd, search } = renderWithRegulars();
      fireEvent.focus(screen.getByRole("searchbox"));
      const group = screen.getByRole("group", { name: "Your players" });
      expect(
        Array.from(group.querySelectorAll("button")).map((b) =>
          b.getAttribute("aria-label"),
        ),
      ).toEqual([
        "Add Sagar More to Lions, In 8 of your teams",
        "Add Nilesh Jadhav to Lions, Plays for Sunday A",
      ]);
      fireEvent.click(screen.getByRole("button", { name: /Add Sagar More to Lions/ }));
      await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Sagar More", "s"));
      expect(search).not.toHaveBeenCalled();
    });

    it("are a tap away from the end of the list too: \"Not in the list?\" opens the box with them", () => {
      renderWithRegulars();
      expect(screen.queryByRole("group", { name: "Your players" })).toBeNull();
      fireEvent.click(
        screen.getByRole("button", { name: "Not in the list? Add a player" }),
      );
      expect(screen.getByRole("searchbox")).toHaveFocus();
      expect(screen.getByRole("group", { name: "Your players" })).toBeInTheDocument();
      // The tap visibly leads somewhere: what to do in the box.
      expect(screen.getByText(/Type the player's name/)).toBeInTheDocument();
      // Said once: with the box in use it has done its work.
      expect(
        screen.queryByRole("button", { name: "Not in the list? Add a player" }),
      ).toBeNull();
    });

    it("are found from the first letter, with no search to wait for", () => {
      const { search } = renderWithRegulars();
      type("s");
      expect(
        screen.getByRole("button", { name: /Add Sagar More to Lions/ }),
      ).toBeInTheDocument();
      // Someone on the other side shows when asked for, with where they are.
      type("omk");
      expect(
        screen.getByRole("button", { name: /Add Omkar Patil to Lions/ }),
      ).toHaveTextContent("Plays for Tigers");
      expect(search).not.toHaveBeenCalled();
    });

    it("are not listed a second time when the search finds them too", async () => {
      renderWithRegulars(async () => ({
        players: [
          { id: "s", name: "Sagar More" },
          { id: "z", name: "Sagar Zende" },
        ],
        more: false,
      }));
      type("Sagar");
      await screen.findByRole("button", { name: /Add Sagar Zende to Lions/ });
      expect(screen.getAllByRole("button", { name: /Sagar More/ })).toHaveLength(1);
    });

    it("take a second tap to add a new player named like one of them", async () => {
      const { onAdd } = renderWithRegulars();
      type("Sagar More");
      const addNew = await screen.findByRole("button", {
        name: /Add .Sagar More. as a new player to Lions/,
      });
      await waitFor(() => expect(addNew).toBeEnabled());
      fireEvent.click(addNew);
      expect(onAdd).not.toHaveBeenCalled();
      fireEvent.click(
        screen.getByRole("button", { name: /No, add a second .Sagar More./ }),
      );
      await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Sagar More"));
    });
  });

  it("shows the list's own reason when it is empty, not that the squad is", () => {
    renderPicker(async () => none, {
      rows: [],
      emptyMessage: "Everyone in the squad has a part in this match.",
    });
    expect(
      screen.getByText("Everyone in the squad has a part in this match."),
    ).toBeInTheDocument();
  });
});
