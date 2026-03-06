import corsHeaders from "@/lib/cors";
import jwt from "jsonwebtoken";
import { NextResponse } from "next/server";

const JWT_SECRET = process.env.JWT_SECRET || "myjwtsecret";

export function getTokenFromRequest(req) {
  const cookieToken = req.cookies?.get("token")?.value;
  if (cookieToken) {
    return cookieToken;
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader) {
    return null;
  }

  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return null;
  }

  return authHeader.slice(7).trim();
}

export function unauthorized(message = "Unauthorized") {
  return NextResponse.json({ message }, { status: 401, headers: corsHeaders });
}

export function forbidden(message = "Forbidden") {
  return NextResponse.json({ message }, { status: 403, headers: corsHeaders });
}

export async function requireAuth(req) {
  const token = getTokenFromRequest(req);
  if (!token) {
    return { error: unauthorized("Missing auth token") };
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return { user: payload };
  } catch {
    return { error: unauthorized("Invalid or expired token") };
  }
}

export async function requireRole(req, roles = []) {
  const authResult = await requireAuth(req);
  if (authResult.error) {
    return authResult;
  }

  const role = (authResult.user.role || "USER").toUpperCase();
  const allowed = roles.map((r) => r.toUpperCase());

  if (!allowed.includes(role)) {
    return { error: forbidden("Insufficient role") };
  }

  return authResult;
}
