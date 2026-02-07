import { NextResponse } from "next/server";

import { analyzeWebsite } from "@/lib/detector";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as { url?: string };
    const candidate = typeof payload.url === "string" ? payload.url.trim() : "";

    if (!candidate) {
      return NextResponse.json(
        {
          status: "error",
          error: "URL is required."
        },
        { status: 400 }
      );
    }

    const result = await analyzeWebsite(candidate);

    return NextResponse.json({
      status: "success",
      data: result
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The analysis failed unexpectedly.";

    const lowered = message.toLowerCase();
    const status =
      lowered.includes("valid") ||
      lowered.includes("supported") ||
      lowered.includes("required")
        ? 400
        : lowered.includes("responded") || lowered.includes("abort")
          ? 502
          : 500;

    return NextResponse.json(
      {
        status: "error",
        error: message
      },
      { status }
    );
  }
}
