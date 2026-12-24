/**
 * How the score gets onto a stream: one text for the site and the app. The
 * buttons are called what the streaming tool calls them (the help pages of
 * PRISM Live Studio, OBS and vMix, December 2026).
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
    id: "obs",
    label: "OBS Studio",
    device: "On a laptop",
    steps: [
      "Open OBS and pick the scene with your camera.",
      "Under Sources, click + and choose Browser.",
      "Name it OpenScorer, then paste the link into URL.",
      "Set Width to 1920 and Height to 1080, then click OK.",
      "In the Sources list, drag OpenScorer above your camera.",
    ],
  },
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
    id: "vmix",
    label: "vMix",
    device: "On a Windows PC",
    steps: [
      "Click Add Input and choose Web Browser.",
      "Paste the link into URL.",
      "Set Width to 1920 and Height to 1080, then click OK.",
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
      "It is small, cut off or not sharp",
      "Open the source's properties and set Width 1920, Height 1080.",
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
      "It is small, cut off or not sharp",
      "Remove the input and add it again with Width 1920 and Height 1080.",
    ],
    [
      "The score stands still",
      "Remove the input and add it again. The scorer's phone needs a connection too.",
    ],
  ],
};
