"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "~/lib/auth";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "~/components/ui/card";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { AlertCircle } from "lucide-react";
import { BrandMark, BrandWordmark } from "~/components/brand";
import { GoogleMark } from "~/components/google-mark";
import { ByContinuing } from "~/components/legal/with-links";
import { afterSignIn } from "~/lib/after-sign-in";
import { invitedEmail } from "~/lib/invited";
import { placeName } from "~/lib/sign-in";

function LoginPageInner() {
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { signInWithGoogle, redirectError, signingIn, user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  // Errors come from the sign-in itself, never from the URL: any text put
  // in a link used to show as the page's own message (N8).
  const displayError = error ?? redirectError?.message ?? null;
  // Popup in progress, or back from Google's page and finishing (N3).
  const busy = googleLoading || signingIn;

  // Where signing in leads back to, named when it has a short name (N31).
  const returnTo = placeName(
    searchParams.get("redirect") ?? searchParams.get("next") ?? "",
  );

  // Invite links carry the invited email so Google suggests that account.
  const inviteEmail = invitedEmail(searchParams.get("invite")) ?? undefined;

  // Redirect authenticated users to destination or dashboard (side effects belong in effects,
  // never in render).
  useEffect(() => {
    if (user) {
      router.push(afterSignIn(searchParams, window.location.origin));
      router.refresh();
    }
  }, [user, router, searchParams]);

  if (user) {
    return null;
  }

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setError(null);

    const { error } = await signInWithGoogle(inviteEmail);

    if (error) {
      setError(error.message);
      setGoogleLoading(false);
    }
    // Don't set loading to false here as the redirect will happen
  };

  return (
    <div className="flex min-h-[65vh] w-full items-center justify-center py-4 sm:py-8">
      <div className="w-full max-w-sm space-y-6">
        {/* Header */}
        <div className="space-y-2 text-center">
          {/* Phones have no header: the brand opens the page. */}
          <Link
            href="/"
            aria-label="OpenScorer home"
            className="mb-4 inline-flex items-center gap-2 md:hidden"
          >
            <BrandMark className="h-10 w-10" />
            <BrandWordmark />
          </Link>
          <h1 className="text-balance text-2xl font-semibold tracking-tight">
            {returnTo ? `Sign in to continue to ${returnTo}` : "Sign in to OpenScorer"}
          </h1>
          <p className="text-sm text-muted-foreground">
            New here? Signing in makes your account. You can follow matches
            without one.
          </p>
        </div>

        {/* Login Form */}
        <Card>
          <CardHeader className="pb-4">
            <CardDescription className="text-center text-sm">
              {inviteEmail ? (
                <>
                  Sign in with Google using
                  {/* Its own line, broken anywhere: a long address stays
                      in the card (N30). */}
                  <span className="block font-semibold text-foreground wrap-anywhere">
                    {inviteEmail}
                  </span>
                </>
              ) : (
                "Use your Google account"
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Error Display */}
            {displayError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <AlertDescription>{displayError}</AlertDescription>
              </Alert>
            )}

            {/* Google Sign In */}
            <Button
              onClick={handleGoogleSignIn}
              disabled={busy}
              variant="outline"
              className="h-11 w-full"
            >
              {busy ? (
                <>
                  <div className="mr-2 h-4 w-4 animate-spin rounded-full border-b-2 border-current"></div>
                  {signingIn ? "Signing you in…" : "Signing in with Google…"}
                </>
              ) : (
                <>
                  <GoogleMark className="mr-2 h-5 w-5 shrink-0" />
                  Continue with Google
                </>
              )}
            </Button>
            <ByContinuing />
          </CardContent>
        </Card>

      </div>
    </div>
  );
}
export default function LoginPage() {
  return (
    <Suspense>
      <LoginPageInner />
    </Suspense>
  );
}
