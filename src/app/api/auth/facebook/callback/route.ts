import { NextRequest, NextResponse } from "next/server";
import { appUrl } from "@/lib/appPaths";

// Facebook OAuth configuration
const FACEBOOK_CLIENT_ID = process.env.NEXT_PUBLIC_FACEBOOK_CLIENT_ID || "";
const FACEBOOK_CLIENT_SECRET = process.env.FACEBOOK_CLIENT_SECRET || "";
const FACEBOOK_REDIRECT_URI =
  process.env.NEXT_PUBLIC_FACEBOOK_REDIRECT_URI || "";

export async function GET(request: NextRequest) {
  try {
    // Get authorization code from URL
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const error = url.searchParams.get("error");

    if (error) {
      console.error("Facebook auth error:", error);
      return NextResponse.redirect(
        appUrl("/sign-in?error=facebook_auth_error", request.nextUrl.origin)
      );
    }

    if (!code) {
      return NextResponse.redirect(
        appUrl("/sign-in?error=no_code", request.nextUrl.origin)
      );
    }

    // Exchange code for access token. Facebook's token endpoint expects the
    // app credentials, redirect URI and code as query params — without them
    // the exchange always fails and access_token comes back undefined.
    const tokenUrl = new URL(
      "https://graph.facebook.com/v19.0/oauth/access_token"
    );
    tokenUrl.searchParams.set("client_id", FACEBOOK_CLIENT_ID);
    tokenUrl.searchParams.set("client_secret", FACEBOOK_CLIENT_SECRET);
    tokenUrl.searchParams.set(
      "redirect_uri",
      FACEBOOK_REDIRECT_URI ||
        appUrl("/api/auth/facebook/callback", request.nextUrl.origin),
    );
    tokenUrl.searchParams.set("code", code);

    const tokenResponse = await fetch(tokenUrl, {
      method: "GET",
      cache: "no-store",
    });

    if (!tokenResponse.ok) {
      const error = await tokenResponse.text();
      console.error("Token exchange error:", error);
      return NextResponse.redirect(
        appUrl("/sign-in?error=token_exchange", request.nextUrl.origin)
      );
    }

    const tokens = await tokenResponse.json();

    // Get user info with access token
    const userInfoResponse = await fetch(
      `https://graph.facebook.com/v19.0/me?fields=id,name,email,picture&access_token=${tokens.access_token}`,
      {
        cache: "no-store",
      }
    );

    if (!userInfoResponse.ok) {
      const error = await userInfoResponse.text();
      console.error("User info error:", error);
      return NextResponse.redirect(
        appUrl("/sign-in?error=user_info", request.nextUrl.origin)
      );
    }

    const userInfo = await userInfoResponse.json();

    // Create user object
    const user = {
      id: userInfo.id,
      email: userInfo.email,
      name: userInfo.name,
      image: userInfo.picture?.data?.url,
      provider: "facebook",
    };

    // Create a temporary token (in a real app, use a proper JWT)
    const tempToken = Buffer.from(JSON.stringify(user)).toString("base64");

    // Redirect to a handler page that will store the user in localStorage
    return NextResponse.redirect(
      appUrl(`/auth/facebook-handler?token=${encodeURIComponent(tempToken)}`, request.nextUrl.origin)
    );
  } catch (error) {
    console.error("Facebook callback error:", error);
    return NextResponse.redirect(
      appUrl("/sign-in?error=server_error", request.nextUrl.origin)
    );
  }
}
