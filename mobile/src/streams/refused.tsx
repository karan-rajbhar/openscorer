import { Lock } from "lucide-react-native";
import { go } from "@/ui/go";
import { Empty } from "@/ui/states";
import { useAuth } from "~/lib/auth";

/** A page for who runs it, opened by somebody else, or before signing in. */
export function Refused({ title }: { title: string }) {
  const { user } = useAuth();
  return user ? <Empty icon={Lock} title={title} /> : <Empty icon={Lock} title="Sign in to change this" action="Sign in" onAction={() => go("/sign-in")} />;
}
