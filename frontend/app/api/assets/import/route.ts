import { NextResponse } from "next/server";
import { trackUserActivity } from "@/lib/activity";
import { importAssets } from "@/lib/assets-store";
import { getCurrentUser } from "@/lib/auth-session";
import { parseHoldingsCsv } from "@/lib/holdings-csv";

// POST /api/assets/import: add holdings from CSV text. One invalid row rejects the whole file.
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let csv: unknown;
  try {
    csv = ((await request.json()) as { csv?: unknown } | null)?.csv;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (typeof csv !== "string") {
    return NextResponse.json({ error: "csv is required." }, { status: 400 });
  }

  const parsed = parseHoldingsCsv(csv);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: "The CSV file has errors.", details: parsed.errors },
      { status: 400 }
    );
  }

  try {
    const result = await importAssets(parsed.rows, user.id);
    if (result.imported.length > 0) {
      await trackUserActivity(user.id, "ASSET_CREATE");
    }
    return NextResponse.json({ data: result });
  } catch (error) {
    console.error("[import] failed", error);
    return NextResponse.json(
      { error: "Failed to import holdings." },
      { status: 500 }
    );
  }
}
