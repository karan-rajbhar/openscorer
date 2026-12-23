# Auction: who uses it, and what each must be able to do

The auction is used by a handful of different people at once, most of them
on phones, some for the first time that day. Each persona below has a
goal, the path they take, and what must hold for them. The paths are
walked in a real browser by `node scripts/auction-walk.mjs` (after
`npm run seed`, against the emulators), each persona in a browser of their
own; the step numbers are that script's.

## Ravi, the organiser

Runs a colony league of four to ten teams. He set the tournament up and
is the one person who knows everyone. Not technical; does this once a
season, on his phone, the evening before.

- Finds the auction on the tournament he already made: "Run a player
  auction" among the tournament's own actions (the phone's actions sheet),
  and its Auction tab once there is one (most tournaments hold none, and
  have no such tab). The tab is in parts (Rules, Categories, Teams,
  Players, Registration, Results), one at a time instead of one long
  page. Before the start it lists what is still to do (teams, players,
  owners where they bid) and says when there are fewer players than the
  squads need, each row opening its part, and its first button takes him
  to the first thing still to do.
- Sets the auction up from the tournament's Auction tab in a few minutes:
  purse, base price, squad sizes, how bids go up (the same step every
  time, or bigger steps at higher prices, with the bids that follow shown
  as he types), whether owners bid from their phones (steps 1, 2).
- Adds a category or two on the Auction tab's own Categories section, and
  puts players in each from there, finding them by name (steps 3, 5). He sees what the purse means before he
  saves: the most a team can bid for its first player.
- Fills the pool fast: a whole team's squad or the club's members in one
  go, others by search, and someone who is not on CricScore by name
  (step 4). A name that is already someone's takes a second tap, so a
  regular is not made twice.
- Places captains or retained players in their teams before the start,
  and sets a player's category or own base price (step 5).
- Opens registration and shares the link; decides on each name that comes
  in (steps 6, 8).
- Finds that someone who registered, or whom he added by name, is on
  CricScore already, and merges the two: one player in the auction, with
  the place, price and anything the auction did (step 9). Can update
  every player's figures before the evening (step 10); the start does it
  too, and so does bringing a player up, for that player.
- Names each team's owner by email; for someone not on CricScore he gets
  a message to pass on (step 11).
- Afterwards: records a trade and has it read back first, copies the
  squads to the teams he runs and is told which teams he does not run,
  shares the result (steps 26, 27). The Share menu also downloads the
  squads, and every player with where they stand, as spreadsheets that
  open in Excel.
- Must never be able to leave the auction in a state the rules forbid: a
  purse or squad size below what a team already holds, or a change of
  rules while a bid stands on the block, is refused in words.

## Ravi again, as the auctioneer

On the day he runs the bidding in a hall, phone in one hand, or from a
laptop beside the projector.

- Reads the player out to the room from his screen: photo, role, the four
  figures their role is picked for and the rest of their card under it.
  On a laptop the player and the figures sit beside the team buttons, so
  he never scrolls between them. On a phone the card is short, so the
  teams to tap (six of them on a usual phone) sit above the docked
  buttons without scrolling. The purse a sale now would leave is under the
  team holding the bid, and each team's tile carries its colour and its
  photo, one added during the auction too. On a
  phone the screen is his alone (no tab bar), and what ends
  the player stays docked at the bottom, only what can be done: Sold and
  Undo with a bid standing, Unsold and Undo with none (a tap within 0.7 s
  of the change is ignored). Undo says what it takes back
  ("Undo LIO 300 pts"). A tap slow to get through on a weak signal, or
  refused, is said right above those buttons.
- Chooses on the Ready card how players come up: he picks each, at
  random, or category by category. Picking, he taps a player's row; a
  long pool shows eight, with a search and "Show all".
- Always knows whom the button will bring up before he taps it: the card
  names the category the next player comes from ("Bring up a player from
  Bowler", at random from 4 players), with players in no category and
  unsold players coming back named as such.
- Chooses another category at any time between players: a chip for each,
  with how many are left, under "Next player from". Picking himself, the
  same chips narrow the list he taps in.
- What he needs now and then is behind the ⋯ button: pause, the big
  screen, placing a player in a team, the rules, finishing. The last
  three wait while a player is on the block, and it says so.
- Each team is listed once: a tap on its row opens its squad, with "Put
  back" beside a player between lots.
- Shares each sale to the league's group as a picture: SOLD in the team's
  colour, the player, the team, the price and the board's QR code.
- One tap on a team is its bid at the next step; the button says what
  Sold will do ("Sold to Thunder for 400 pts") before he taps it
  (step 20). From a keyboard: 1 to 9 for a team's bid, S sold, X unsold,
  U undo and N the next player (step 22).
- A team that cannot bid is greyed out with the reason, the same reason
  the server would give.
- Undo takes back the last thing: a bid, a player brought up by mistake,
  a sale (step 22).
- Changes the rules on the day from his own screen, between players and
  without a pause (points to money, say): he taps the one rule he wants in
  a list that says each as it stands, and saves that one alone. Pauses and
  resumes (step 24).
- A weak signal must not double anything: a tap sent twice is applied
  once, and a tap that arrives after the auction moved on is refused, not
  applied to the wrong state. The screen says when it is reconnecting.

## Sarah, a team owner on CricScore

Captain of one team and admin of her own club. Signed in already.

- Cannot run the auction; is pointed to the board (step 12).
- Stars the players she wants in Still to come, before the start or
  between players (step 13; a long list has a search). Her shortlist is a
  card of its own on the board: who is still to come and from what price,
  who went unsold, who went where and for how much. An Android phone
  buzzes as one of them comes up, and the player's card says "On your
  shortlist". It is kept on her phone alone: no other owner sees it, and
  signing out clears it.
- Sees the player on the block as on their profile: photo, role, how
  they bat and bowl, and the four figures their role is picked for, the
  rest a tap away inside the same card; the name or photo opens their
  whole profile in a tab of its own, so the board stays open.
- On the Auction tab her button reads "Bid for" her team. With owners
  bidding on, the board docks one large Bid button for her own team flush
  with the bottom of her phone's screen (the tab bar steps aside while she
  may bid; on a laptop it sits beside the player), with who is up, the
  price and whose it is, the clock, what is left, the most she may bid and
  what a win would leave, so she can read down the teams and still bid
  knowing the price; Other beside it is for another amount, with quick
  jumps. When another team goes past her the price's line says who and at
  what, and an Android phone buzzes. The screen stays
  awake while the bidding runs. Between players she sees her team at a
  glance. Above the bar, a table of where the team stands now and where a win at
  this price would leave it: left to spend, the squad, players still
  needed, the most it could bid next, and a category's limit. She is told
  whether any other team could still go past the price, and how far, and
  what her squad is made of so far (step 17). Another amount says what
  it would leave as she types it. A bid cannot be taken back, and the
  screen says so.
- Sees the clock by the server's time, and is told when it ran out.
- Runs teams the organiser does not: copies their auction squads herself
  (step 28).
- Signed in with the wrong Google account, she is told which account she
  is using and can switch.

## Farhan, an owner who is not on CricScore yet

Gets a WhatsApp message from Ravi on auction morning.

- Opens the link, signs in with Google using the invited email, lands on
  the board and is an owner from that moment (step 14).
- Bids like Sarah (step 18).

## Aman, a player without an account

Wants to be picked. Has a cheap Android and the link from a group chat.

- Registers without signing in: name, role, how he bats and bowls, a note.
  Nothing else is asked or kept (step 7).
- Is told his name went to the organisers, and can follow the auction
  from there. Nothing of his exists as a player until one of them
  approves it.

## Priya, a spectator

Follows from home or from the back of the hall, signed out.

- Opens the board link and sees the player on the block, the bid and
  every purse change without reloading (steps 15, 19).
- Afterwards reads the squads, the report and, in the hall, the big
  screen (step 29).

## Dev, who runs the projector or the stream

- Opens the big screen link (the auctioneer's Tools give it) on a
  projector or as an OBS browser source. It follows the auction by
  itself: the player, the bids, "Sold to", the purses between players,
  the squads at the end. The auctioneer can hold it on one view.
- The room reads from it what the owners read on their phones: the
  player's photo, role, base price and their batting, bowling and fielding
  figures side by side, the clock running down, the
  bidding panel in the colour of the team holding the bid, and what that
  team would have left if the hammer fell now; after a sale, the team's
  purse and squad with the player in it.
- Before the start the holding card carries a QR code of the board: the
  room follows on its phones, owners scan, sign in and bid. A sale is
  stamped SOLD in the buying team's colour.
- A reload does not replay an old sale, and a hall whose network is slow
  gets a holding card, never a black screen.

## Long names and large amounts

A second script, `node scripts/auction-layout.mjs`, runs an auction with
the longest names a league would type (a 56-letter name, a 35-letter name
with no space, a 64-letter email, a 200-letter note) and amounts in
crores, and measures every screen and dialog at phone, tablet and desktop
widths. It reports any text that leaves its card or button, runs off the
screen, or is cut with no ellipsis.

## What the walk does not cover

- Real phones: Web Share of the squads image, printing the report, the
  installed app, a real weak signal.
- Two organisers running the auctioneer's screen at once (covered by the
  engine's tests: one of two taps entered at the same moment wins).
- A hall with dozens of owners bidding at once.
