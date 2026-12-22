/** `next/navigation` for the site's hooks, by the app's own router. */
import { router, useLocalSearchParams, usePathname as useExpoPathname, type Href } from "expo-router";

const to = (path: string) => path as Href;

const appRouter = {
  push: (path: string) => router.push(to(path)),
  replace: (path: string) => router.replace(to(path)),
  back: () => router.back(),
  refresh: () => undefined,
  prefetch: () => undefined,
};

export const useRouter = () => appRouter;
export const useParams = () => useLocalSearchParams();
export const usePathname = () => useExpoPathname();
export const useSearchParams = () => {
  const params = useLocalSearchParams();
  return new URLSearchParams(
    Object.entries(params).map(([k, v]) => [k, String(v)] as [string, string]),
  );
};
