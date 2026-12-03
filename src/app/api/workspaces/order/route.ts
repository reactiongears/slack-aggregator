import { NextResponse } from "next/server";
import * as fs from "fs";
import * as path from "path";

export async function PUT(request: Request) {
  try {
    const { ids } = (await request.json()) as { ids?: unknown };
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== "string")) {
      return NextResponse.json({ error: "ids must be string[]" }, { status: 400 });
    }

    const envPath = path.join(process.cwd(), ".env.local");
    if (!fs.existsSync(envPath)) {
      return NextResponse.json({ error: "No configuration found" }, { status: 404 });
    }

    const content = fs.readFileSync(envPath, "utf-8");
    const wsMatch = content.match(/^SLACK_WORKSPACES=(.*)$/m);
    if (!wsMatch) {
      return NextResponse.json({ error: "SLACK_WORKSPACES not set" }, { status: 400 });
    }

    const existing = wsMatch[1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const existingLower = new Set(existing.map((s) => s.toLowerCase()));

    // Validate: every requested id must exist
    const requested = (ids as string[]).map((s) => s.trim()).filter(Boolean);
    const seen = new Set<string>();
    const sanitized: string[] = [];
    for (const id of requested) {
      const lower = id.toLowerCase();
      if (!existingLower.has(lower)) {
        return NextResponse.json(
          { error: `Unknown workspace id: ${id}` },
          { status: 400 }
        );
      }
      if (seen.has(lower)) continue;
      seen.add(lower);
      // Use the original casing from existing
      const original = existing.find((e) => e.toLowerCase() === lower);
      if (original) sanitized.push(original);
    }

    // Append any existing IDs missing from the request to the end (don't drop them)
    for (const id of existing) {
      if (!seen.has(id.toLowerCase())) sanitized.push(id);
    }

    const newLine = `SLACK_WORKSPACES=${sanitized.join(",")}`;
    const updated = content.replace(wsMatch[0], newLine);
    fs.writeFileSync(envPath, updated);

    process.env.SLACK_WORKSPACES = sanitized.join(",");

    return NextResponse.json({ ok: true, order: sanitized });
  } catch (error) {
    console.error("Reorder workspaces error:", error);
    return NextResponse.json(
      { error: "Failed to reorder workspaces" },
      { status: 500 }
    );
  }
}
