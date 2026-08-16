import { NextRequest, NextResponse } from "next/server";
import { getCompanyDashboardTrend } from "@/lib/dashboard-trend-data";
import { parseDashboardTrendFromSearchParams } from "@/lib/dashboard-trend";
import { requireCompanyAccess } from "@/lib/api-auth";
import { getCachedCompanyView } from "@/lib/cache/company-view-cache";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;

    const trendPreset = parseDashboardTrendFromSearchParams(
      request.nextUrl.searchParams,
    );
    const data = await getCachedCompanyView(
      {
        companyId: authResult.auth.companyId,
        resource: "dashboard",
        params: { view: "trend", preset: trendPreset },
        dependencies: ["company-data"],
      },
      () => getCompanyDashboardTrend(authResult.auth.companyId, trendPreset),
    );

    return NextResponse.json(data);
  } catch (error) {
    console.error("Dashboard trend API Error:", error);
    const message =
      error instanceof Error ? error.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
