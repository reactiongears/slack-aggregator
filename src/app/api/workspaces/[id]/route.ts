import { NextResponse } from "next/server";
import * as fs from "fs";
import * as path from "path";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const key = id.toUpperCase();
    const envPath = path.join(process.cwd(), ".env.local");

    if (!fs.existsSync(envPath)) {
      return NextResponse.json({ error: "No configuration found" }, { status: 404 });
    }

    let content = fs.readFileSync(envPath, "utf-8");

    // Remove from SLACK_WORKSPACES list
    const wsMatch = content.match(/^SLACK_WORKSPACES=(.*)$/m);
    if (wsMatch) {
      const ids = wsMatch[1].split(",").filter(Boolean);
      const filtered = ids.filter((w) => w.trim().toLowerCase() !== id.toLowerCase());
      content = content.replace(wsMatch[0], `SLACK_WORKSPACES=${filtered.join(",")}`);
    }

    // Remove all env vars for this workspace
    const patterns = [
      `SLACK_TOKEN_${key}`,
      `SLACK_TEAM_ID_${key}`,
      `SLACK_TEAM_NAME_${key}`,
      `SLACK_TEAM_DOMAIN_${key}`,
      `SLACK_COOKIE_D_${key}`,
    ];

    for (const pat of patterns) {
      content = content.replace(new RegExp(`^${pat}=.*\n?`, "m"), "");
    }

    // Remove comment line (# WorkspaceName) if it precedes the removed block
    // Clean up double blank lines
    content = content.replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";

    fs.writeFileSync(envPath, content);

    // Update process.env
    const wsIds = (process.env.SLACK_WORKSPACES ?? "").split(",").filter(Boolean);
    process.env.SLACK_WORKSPACES = wsIds
      .filter((w) => w.trim().toLowerCase() !== id.toLowerCase())
      .join(",");
    for (const pat of patterns) {
      delete process.env[pat];
    }

    return NextResponse.json({ ok: true, removed: id });
  } catch (error) {
    console.error("Remove workspace error:", error);
    return NextResponse.json(
      { error: "Failed to remove workspace" },
      { status: 500 },
    );
  }
}
