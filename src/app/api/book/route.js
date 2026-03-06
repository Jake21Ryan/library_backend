import { requireAuth, requireRole } from "@/lib/auth";
import corsHeaders from "@/lib/cors";
import { COLLECTIONS, DB_NAME } from "@/lib/mongodb";
import { getClientPromise } from "@/lib/mongodb";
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
    const { searchParams } = new URL(req.url);
    const title = String(searchParams.get("title") || "").trim();
    const author = String(searchParams.get("author") || "").trim();

    const client = await getClientPromise();
    const db = client.db(DB_NAME);
    const role = (authResult.user.role || "USER").toUpperCase();
    const query = role === "ADMIN" ? {} : { status: { $ne: "DELETED" } };

    if (title) {
      query.title = { $regex: title, $options: "i" };
    }
    if (author) {
      query.author = { $regex: author, $options: "i" };
    }

    const books = await db
      .collection(COLLECTIONS.books)
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();

    return NextResponse.json(books, { headers: corsHeaders });
  } catch (error) {
    return NextResponse.json(
      { message: error.toString() },
      { status: 500, headers: corsHeaders },
    );
  }
}

export async function POST(req) {
  const authResult = await requireRole(req, ["ADMIN"]);
  if (authResult.error) {
    return authResult.error;
  }

  const data = await req.json();
  const title = String(data.title || "").trim();
  const author = String(data.author || "").trim();
  const location = String(data.location || "").trim();
  const quantity = Number(data.quantity);

  if (!title || !author || !location || Number.isNaN(quantity) || quantity < 0) {
    return NextResponse.json(
      { message: "Missing mandatory data: title, author, quantity, location" },
      { status: 400, headers: corsHeaders },
    );
  }

  const newBook = {
    title,
    author,
    quantity,
    location,
    status: "ACTIVE",
    createdBy: authResult.user.email,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  try {
    const client = await getClientPromise();
    const db = client.db(DB_NAME);
    const result = await db.collection(COLLECTIONS.books).insertOne(newBook);
    return NextResponse.json(
      { id: result.insertedId, ...newBook },
      { status: 201, headers: corsHeaders },
    );
  } catch (error) {
    return NextResponse.json(
      { message: error.toString() },
      { status: 500, headers: corsHeaders },
    );
  }
}
