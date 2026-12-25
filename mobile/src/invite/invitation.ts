/** What stands above a page that was opened by an invitation. No phone code: tested with the site. */

const TO = {
  match: { title: "You are invited to score this match", then: "." },
  club: { title: "You are invited to join this club", then: "." },
  team: { title: "You were added to this team", then: ", and your matches here become yours." },
  auction: { title: "You are invited to bid in this auction", then: "." },
  tournament: { title: "You are invited to score this tournament", then: "." },
  stream: { title: "You are invited to run this stream's graphics", then: "." },
} as const;

export type InvitedTo = keyof typeof TO;

/** `email`: whom it is for. `me`: who is signed in, null for nobody. */
export const invitationSaid = (to: InvitedTo, email: string, me: string | null) =>
  me === null
    ? { title: TO[to].title, note: `Sign in with ${email}${TO[to].then}`, action: "Sign in" }
    : { title: `This invitation is for ${email}`, note: `You are signed in as ${me}.`, action: "Use another account" };
