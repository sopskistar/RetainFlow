import { NextResponse } from "next/server";
import {
  AppError,
  body,
  checkOrigin,
  contracts,
  download,
  identity,
  ledger,
  login,
  logout,
  submitAction,
  upload,
} from "@/lib/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(
  request: Request,
  { params }: { params: Promise<{ parts: string[] }> },
) {
  try {
    const { parts } = await params,
      route = parts.join("/");
    if (request.method === "POST") checkOrigin(request);
    if (route === "login" && request.method === "POST") {
      const b = await body(request);
      return NextResponse.json(await login(b.role, b.password));
    }
    if (route === "logout" && request.method === "POST") {
      await logout();
      return NextResponse.json({ ok: true });
    }
    if (route === "me") {
      const { role, profile, c } = await identity();
      return NextResponse.json({
        role,
        alias: profile.alias,
        party: profile.party,
        network: c.network,
      });
    }
    if (route === "health") {
      const { profile, c } = await identity();
      const ready = await fetch(c.baseUrl + "/readyz", {
        headers: { Authorization: `Bearer ${profile.token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      const version = await ledger(c, profile, "/v2/version");
      return NextResponse.json({
        connected: ready.ok,
        version: version.version,
        network: c.network,
        checkedAt: new Date().toISOString(),
        funding: "No funding claimed",
      });
    }
    if (route === "contracts" && request.method === "GET") {
      const { profile, c } = await identity();
      return NextResponse.json({ contracts: await contracts(c, profile) });
    }
    if (route === "actions" && request.method === "POST")
      return NextResponse.json(await submitAction(await body(request)));
    if (route === "evidence" && request.method === "POST")
      return NextResponse.json(await upload(request));
    if (
      parts[0] === "evidence" &&
      parts.length === 2 &&
      request.method === "GET"
    )
      return await download(parts[1]);
    throw new AppError(404, "This action was not found.");
  } catch (error) {
    const known = error instanceof AppError;
    return NextResponse.json(
      {
        error: known
          ? error.message
          : "The request could not be completed. Refresh and try again.",
        code: known ? error.code : "REQUEST_FAILED",
      },
      { status: known ? error.status : 500 },
    );
  }
}
async function privateResponse(...args: Parameters<typeof handle>) {
  const response = await handle(...args);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
export const GET = privateResponse;
export const POST = privateResponse;
