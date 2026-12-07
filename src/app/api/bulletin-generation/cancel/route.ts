import { NextResponse } from "next/server";
import { cancelBulletinPart } from "@/app/sermons/actions";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ ok: false }, { status: 403 });
  try {
    const body = await request.json();
    const result = await cancelBulletinPart(body.id);
    return NextResponse.json(result, { status: result.ok ? 200 : 409 });
  } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
}
