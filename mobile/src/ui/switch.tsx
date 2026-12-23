import { Switch } from "react-native";

/** A switch that only shows (Android has its own: `.android`): its row is what is tapped. */
export const Toggle = ({ on }: { on: boolean }) => <Switch value={on} />;
