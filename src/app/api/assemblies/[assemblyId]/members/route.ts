import { NextResponse } from "next/server";
import * as assemblyService from "@/features/assembly/service";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _: Request,
  { params }: { params: Promise<{ assemblyId: string }> },
) {
  const { assemblyId } = await params;
  if (!UUID_PATTERN.test(assemblyId))
    return NextResponse.json({ error: "Assembly not found." }, { status: 404 });

  try {
    const result = await assemblyService.findMembers(assemblyId);
    if (!result)
      return NextResponse.json(
        { error: "Assembly not found." },
        { status: 404 },
      );
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Assembly members are unavailable." },
      { status: 503 },
    );
  }
}
