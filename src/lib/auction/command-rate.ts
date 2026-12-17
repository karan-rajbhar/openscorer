import { RateLimiter } from "~/lib/overlay/rate-limit";

/**
 * Commands one person may send the auction a second, counted before
 * anything is read. Far above what tapping produces; it stops a stuck
 * button or a script from costing a transaction each time. Per server
 * instance, like the app's other limiters.
 */
export const commandRate = new RateLimiter(20, 1_000);
