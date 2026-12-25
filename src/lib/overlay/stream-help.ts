/**
 * How the score gets onto a stream: one text for the site and the app. The
 * buttons are called what the streaming tool calls them (the help pages of
 * PRISM Live Studio, OBS and vMix, December 2026). The picture fits whatever
 * window a tool gives it: 1920 by 1080 only makes it sharper.
 */

export type StreamToolId = "obs" | "prism" | "vmix";

/** Plain steps per streaming tool; "the link" is the overlay's. */
export const STREAM_TOOLS: Array<{
  id: StreamToolId;
  label: string;
  device: string;
  steps: string[];
}> = [
  {
    id: "prism",
    label: "PRISM Live Studio",
    device: "On a phone",
    steps: [
      "Copy the link. Does another phone stream? Scan the code with it, or send it the link.",
      "Open PRISM Live Studio and turn the phone sideways. Once you are live, the picture cannot be turned.",
      "Open My Studio, then Widget, then Web.",
      "Paste the link under URL, give it a title and tap Save.",
      "Tap it in My Studio, and it is on the picture. Drag its edges until it fills the picture.",
    ],
  },
  {
    id: "obs",
    label: "OBS Studio",
    device: "On a laptop",
    steps: [
      "Open OBS and pick the scene with your camera.",
      "Under Sources, click + and choose Browser.",
      "Name it OpenScorer, then paste the link into URL.",
      "Set Width to 1920 and Height to 1080, for the sharpest letters. Leave the rest as it is and click OK.",
      "In the Sources list, drag OpenScorer above your camera.",
    ],
  },
  {
    id: "vmix",
    label: "vMix",
    device: "On a Windows PC",
    steps: [
      "Click Add Input and choose Web Browser.",
      "Paste the link into URL.",
      "Set Width to 1920 and Height to 1080, for the sharpest letters. Then click OK.",
      "Turn the new input on as Overlay 1 (the 1 under its preview).",
    ],
  },
];

/** What may look wrong with each tool, and what helps. */
export const TROUBLESHOOTING: Record<
  StreamToolId,
  Array<[problem: string, fix: string]>
> = {
  obs: [
    [
      "Nothing of it is on the picture",
      "It has to be above the camera in the Sources list. Is all of the link in URL? Paste it again.",
    ],
    [
      "It is small or not sharp",
      "Set Width 1920 and Height 1080 in its properties. Then right-click it on the picture: Transform, Fit to Screen.",
    ],
    [
      "The score stands still",
      "Open its properties and click Refresh cache of current page. The scorer's phone needs a connection too.",
    ],
    [
      "A white or black box over the camera",
      "Set Custom CSS back to what OBS had there. It keeps the rest see-through.",
    ],
  ],
  prism: [
    [
      "Nothing of it is on the picture",
      "Tap it in My Studio. Still nothing? Copy the link again and add it anew: a part of it may be missing.",
    ],
    [
      "It is small, or in the wrong place",
      "Drag its edges until it fills the picture, then lock it: a touch cannot move it any more.",
    ],
    [
      "The score stands still",
      "The phone that streams needs a connection, and the scorer's too. Then delete the widget and add it again.",
    ],
  ],
  vmix: [
    [
      "Nothing of it is on the picture",
      "Click the 1 under its preview. Is all of the link in URL? Remove the input and add it again.",
    ],
    [
      "It is small or not sharp",
      "Remove the input and add it again with Width 1920 and Height 1080.",
    ],
    [
      "The score stands still",
      "Remove the input and add it again. The scorer's phone needs a connection too.",
    ],
  ],
};

/** What only few need, and who does knows it: behind "More" on both pages. */
export const MORE = {
  late: {
    title: "The score is ahead of the picture",
    note: "Some cameras send their picture a few seconds late. Choose how many, and the score waits as long. Then use this link in place of the first one.",
  },
  edges: {
    title: "Lines at the edges",
    note: "They show what some televisions cut off. Only while you set it up: everybody who watches sees them.",
  },
  sound: {
    title: "Sound",
    note: "With a four, a six and a wicket. In OBS, tick Control audio via OBS in its properties as well.",
  },
  replays: {
    title: "Replays",
    note: "OBS can save a clip after a wicket, a six or a four, show it, and go back to the camera. Set it up once.",
  },
};
/** So many seconds a score can wait. */
export const LATE_SECONDS = [0, 1, 2, 3, 5, 8, 10, 15, 20, 30];
