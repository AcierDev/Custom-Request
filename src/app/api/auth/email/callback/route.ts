import { NextRequest, NextResponse } from "next/server";
import { consumeEmailVerification } from "@/lib/token";
import { sendEmail } from "@/lib/email";
import { appUrl } from "@/lib/appPaths";
import { startEmailSession } from "@/lib/emailIdentity";

export async function GET(request: NextRequest) {
  const redirect = (path: string) => NextResponse.redirect(appUrl(path, request.nextUrl.origin), {
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
  const token = request.nextUrl.searchParams.get("token");
  const email = request.nextUrl.searchParams.get("email");
  if (!token || !email) return redirect("/sign-in?error=no_token");

  try {
    const verified = await consumeEmailVerification(token, email);
    if (!verified) return redirect("/sign-in?error=invalid_token");

    const response = redirect("/auth/email/complete");
    const identity = await startEmailSession(request, response, verified.email);
    if (identity.created) {
      try {
        await sendEmail({
          to: identity.email,
          subject: "Welcome to Everwood",
          template: "welcome",
          templateData: { name: identity.name },
        });
      } catch {
        // A welcome message is optional. The sign-in already succeeded.
      }
    }
    return response;
  } catch {
    return redirect("/sign-in?error=processing");
  }
}
