import { useImperativeHandle, useLayoutEffect, type ReactNode, type Ref } from "react";

/**
 * The parts of a phone, and the app's own, as plain elements: enough to try
 * one of the auction's pages without a phone. Each shows what it holds, and
 * does what a finger on it does.
 */

/** What was felt in the hand, in order. */
export const feels: string[] = [];
const play = (feel: string) => void feels.push(feel);
/** Where a tap led back to. */
export const went: string[] = [];
/** Whether the way back is held. */
export const back = { held: false };
/** Where a list was sent to, in order. */
export const scrolled: number[] = [];

/** Whatever any of them is given, as far as it matters here. */
interface Of {
  children?: ReactNode;
  testID?: string;
  label?: string;
  title?: string;
  note?: string | null;
  end?: ReactNode;
  footer?: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  open?: boolean;
  feel?: string | null;
  look?: string;
  pointerEvents?: string;
  collapsable?: boolean;
  accessibilityState?: { disabled?: boolean; expanded?: boolean };
  onLayout?: (e: { nativeEvent: { layout: { height: number } } }) => void;
  onPressIn?: () => void;
  onPress?: () => void;
  onClose?: () => void;
  action?: string;
  onAction?: () => void;
}

function Box({ children, testID, pointerEvents, collapsable, onLayout }: Of) {
  useLayoutEffect(() => onLayout?.({ nativeEvent: { layout: { height: 690 } } }), [onLayout]);
  return <div data-testid={testID} data-rest={pointerEvents === "none" || undefined} data-there={collapsable === false || undefined}>{children}</div>;
}

function Press({ children, testID, disabled, accessibilityState, feel = "tap", look, onPressIn, onPress }: Of) {
  const press = () => {
    const before = feels.length;
    onPress?.();
    // As `felt` has it: its own, unless what it did has one.
    if (feel && feels.length === before) play(feel);
  };
  return <button type="button" data-testid={testID} data-look={look} data-off={accessibilityState?.disabled || undefined} aria-expanded={accessibilityState?.expanded} disabled={disabled} onPointerDown={onPressIn} onClick={press}>{children}</button>;
}

const Button = ({ label, testID = label, busy, disabled, look = "primary", onPress }: Of) => <Press testID={testID} disabled={disabled || busy} feel="press" look={look} onPress={onPress}>{label}</Press>;

const Row = ({ title, note, end, testID = title, disabled, onPress }: Of) => <Press testID={testID} disabled={disabled} onPress={onPress}>{title} {note} {end}</Press>;

/** "pull-down" stands for every way out of it: back, a tap beside it, the cross. */
const Sheet = ({ open, title, note, children, footer, onClose }: Of) => (open ? <section data-testid="sheet"><button type="button" data-testid="pull-down" onClick={onClose} />{title} {note} {children} {footer}</section> : null);

const Field = ({ testID, label, value, onChangeText, error, hint }: Of & { value: string; onChangeText: (text: string) => void; error?: string; hint?: string }) => (
  <label>{label}<input data-testid={testID} value={value} readOnly onInput={(e) => onChangeText(e.currentTarget.value)} />{error ?? hint}</label>
);

const Choices = ({ items, value, onChange }: { items: [string, string][]; value: string; onChange: (value: string) => void }) =>
  items.map(([v, text]) => <Press key={v} testID={`choice-${v}`} onPress={() => onChange(v === value ? "" : v)}>{text}</Press>);

interface ListOf<Item> {
  ref?: Ref<{ scrollToOffset: (to: { offset: number }) => void }>;
  data: Item[];
  keyExtractor: (item: Item) => string;
  renderItem: (of: { item: Item; index: number }) => ReactNode;
  ListHeaderComponent?: ReactNode;
  ListEmptyComponent?: ReactNode;
  ListFooterComponent?: ReactNode;
}
const FlatList = <Item,>({ ref, data, keyExtractor, renderItem, ...of }: ListOf<Item>) => {
  useImperativeHandle(ref, () => ({ scrollToOffset: ({ offset }) => void scrolled.push(offset) }), []);
  return (
    <>
      {of.ListHeaderComponent}
      {data.length ? data.map((item, index) => <div key={keyExtractor(item)}>{renderItem({ item, index })}</div>) : of.ListEmptyComponent}
      {of.ListFooterComponent}
    </>
  );
};

/** The bar at the top. */
const Screen = ({ options }: { options: { title: string; headerRight?: () => ReactNode } }) => <header>{options.title} {options.headerRight?.()}</header>;

const PARTS: Record<string, unknown> = {
  View: Box, ScrollView: Box, T: Box, P: Box, Card: Box, List: Box, Screen: Box, Swell: Box, PictureView: Box, FlatList,
  Dock: ({ children }: Of) => <Box testID="dock">{children}</Box>,
  Press, Button, IconButton: Button, Row, Sheet, Field, Choices,
  SearchField: ({ value, onChange }: { value: string; onChange: (text: string) => void }) => <Field testID="search" value={value} onChangeText={onChange} />,
  SectionTitle: ({ title, action, onAction }: Of) => <>{title}{action ? <Button label={action} onPress={onAction} /> : null}</>,
  Stack: { Screen },
  Platform: { OS: "android" }, Keyboard: { dismiss: () => undefined },
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }), useWindowDimensions: () => ({ width: 360, height: 800, fontScale: 1 }), useKeyboardRoom: () => ({ room: 0 }),
  useColors: () => ({}), radius: {}, play, playNext: play,
  router: { dismissTo: (to: string) => void went.push(to) },
  usePreventRemove: (held: boolean) => { back.held = held; },
  useLocalSearchParams: () => ({ id: "t1" }), useSend: () => ({ busy: null }), useQuery: () => ({}), useTournamentPage: () => ({}),
  // Whoever looks runs the auction, and their clock is the server's.
  useAuth: () => ({ user: { id: "org" }, loading: false }), useViewerQuery: () => ({ data: { organiser: true } }),
  serverAhead: () => 0, watchServerClock: () => () => undefined,
};
/** Drawn as nothing, where it does not matter: a photo, an icon, a line between two rows. */
const Nothing = () => null;

/** For `vi.mock`, whichever file it is: all of them have names of their own. */
export const parts = new Proxy(PARTS, {
  get: (of, name) => (typeof name !== "string" || name === "then" || name === "__esModule" ? undefined : (of[name] ?? Nothing)),
  has: (_of, name) => typeof name === "string" && name !== "then",
});
