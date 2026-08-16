import { NextResponse } from "next/server";
import { requireMarketplaceAccess } from "@/lib/marketplace/access";
import { createMarketplaceOAuthState } from "@/lib/marketplace/oauth";
import {
  marketplaceProvider,
  parseMarketplacePlatform,
} from "@/lib/marketplace/providers";
import { getAppBaseUrl } from "@/lib/app-url";

/**
 * Native clients cannot preserve an Authorization header through an external
 * OAuth redirect. This authenticated mutation creates a short-lived state and
 * returns the provider URL for the app to open in the system browser.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ platform: string }> },
) {
  const authResult = await requireMarketplaceAccess({
    write: true,
    roles: ["OWNER", "ADMIN"],
  });
  if (!authResult.ok) return authResult.response;

  const platform = parseMarketplacePlatform((await params).platform);
  if (!platform) {
    return NextResponse.json(
      { error: "Platform tidak didukung" },
      { status: 404 },
    );
  }
  if (platform === "SHOPEE") {
    return NextResponse.json(
      {
        error: "Integrasi Shopee sedang menunggu onboarding Open Shopee.",
        code: "COMING_SOON",
      },
      { status: 409 },
    );
  }

  try {
    const origin = getAppBaseUrl(new URL(request.url).origin);
    const redirectUri = new URL(
      `/api/marketplace/callback/${platform.toLowerCase()}`,
      origin,
    ).toString();
    const state = await createMarketplaceOAuthState({
      companyId: authResult.auth.companyId,
      userId: authResult.auth.userId,
      platform,
      redirectUri,
    });
    const authorizationUrl = marketplaceProvider(
      platform,
    ).buildAuthorizationUrl({ redirectUri, state });

    return NextResponse.json({ authorizationUrl });
  } catch (error) {
    console.error("POST /api/mobile/marketplace/connect/[platform]", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memulai koneksi marketplace",
      },
      { status: 503 },
    );
  }
}
