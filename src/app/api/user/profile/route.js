import { requireAuth } from "@/lib/auth";
import corsHeaders from "@/lib/cors";
import { COLLECTIONS, DB_NAME } from "@/lib/mongodb";
import { getClientPromise } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

export async function OPTIONS() {
  return new Response(null, {
    status: 200,
    headers: corsHeaders,
  });
}

export async function GET(req) {
  const authResult = await requireAuth(req);
  if (authResult.error) {
    return authResult.error;
  }

  try {
    const client = await getClientPromise();
    const db = client.db(DB_NAME);
    const query = ObjectId.isValid(authResult.user.id)
      ? { _id: new ObjectId(authResult.user.id) }
      : { email: authResult.user.email };

    const profile = await db.collection(COLLECTIONS.users).findOne(query, {
      projection: { password: 0 },
    });

    if (!profile) {
      return NextResponse.json(
        { message: "User not found" },
        { status: 404, headers: corsHeaders },
      );
    }

    return NextResponse.json(profile, { headers: corsHeaders });
  } catch (error) {
    return NextResponse.json(
      { message: error.toString() },
      { status: 500, headers: corsHeaders },
    );
  }
}
