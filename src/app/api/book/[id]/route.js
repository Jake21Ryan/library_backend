import { requireAuth, requireRole } from "@/lib/auth";
import corsHeaders from "@/lib/cors";
import { COLLECTIONS, DB_NAME } from "@/lib/mongodb";
import { getClientPromise } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

function invalidIdResponse() {
  return NextResponse.json(
    { message: "Invalid book id" },
    { status: 400, headers: corsHeaders },
  );
}

export async function OPTIONS() {
  return new Response(null, {
    status: 200,
    headers: corsHeaders,
  });
}

export async function GET(req, { params }) {
  const authResult = await requireAuth(req);
  if (authResult.error) {
    return authResult.error;
  }

  const { id } = params;
  if (!ObjectId.isValid(id)) {
    return invalidIdResponse();
  }

  try {
    const client = await getClientPromise();
    const db = client.db(DB_NAME);
    const role = (authResult.user.role || "USER").toUpperCase();
    const book = await db
      .collection(COLLECTIONS.books)
      .findOne({ _id: new ObjectId(id) });

    if (!book) {
      return NextResponse.json(
        { message: "Book not found" },
        { status: 404, headers: corsHeaders },
      );
    }
    if (role !== "ADMIN" && book.status === "DELETED") {
      return NextResponse.json(
        { message: "Book not found" },
        { status: 404, headers: corsHeaders },
      );
    }

    return NextResponse.json(book, { headers: corsHeaders });
  } catch (error) {
    return NextResponse.json(
      { message: error.toString() },
      { status: 500, headers: corsHeaders },
    );
  }
}

export async function PATCH(req, { params }) {
  const authResult = await requireRole(req, ["ADMIN"]);
  if (authResult.error) {
    return authResult.error;
  }

  const { id } = params;
  if (!ObjectId.isValid(id)) {
    return invalidIdResponse();
  }

  const data = await req.json();
  const updateDoc = {};

  if (data.title !== undefined) {
    updateDoc.title = String(data.title).trim();
  }
  if (data.author !== undefined) {
    updateDoc.author = String(data.author).trim();
  }
  if (data.quantity !== undefined) {
    const qty = Number(data.quantity);
    if (Number.isNaN(qty) || qty < 0) {
      return NextResponse.json(
        { message: "Invalid quantity" },
        { status: 400, headers: corsHeaders },
      );
    }
    updateDoc.quantity = qty;
  }
  if (data.location !== undefined) {
    updateDoc.location = String(data.location).trim();
  }
  if (data.status !== undefined) {
    const status = String(data.status).trim().toUpperCase();
    if (!["ACTIVE", "DELETED"].includes(status)) {
      return NextResponse.json(
        { message: "Invalid status" },
        { status: 400, headers: corsHeaders },
      );
    }
    updateDoc.status = status;
  }
  updateDoc.updatedAt = new Date();

  if (!Object.keys(updateDoc).length) {
    return NextResponse.json(
      { message: "No update data provided" },
      { status: 400, headers: corsHeaders },
    );
  }

  try {
    const client = await getClientPromise();
    const db = client.db(DB_NAME);
    const result = await db
      .collection(COLLECTIONS.books)
      .findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updateDoc },
        { returnDocument: "after", includeResultMetadata: false },
      );

    if (!result) {
      return NextResponse.json(
        { message: "Book not found" },
        { status: 404, headers: corsHeaders },
      );
    }

    return NextResponse.json(result, { headers: corsHeaders });
  } catch (error) {
    return NextResponse.json(
      { message: error.toString() },
      { status: 500, headers: corsHeaders },
    );
  }
}

export async function DELETE(req, { params }) {
  const authResult = await requireRole(req, ["ADMIN"]);
  if (authResult.error) {
    return authResult.error;
  }

  const { id } = params;
  if (!ObjectId.isValid(id)) {
    return invalidIdResponse();
  }

  try {
    const client = await getClientPromise();
    const db = client.db(DB_NAME);
    const result = await db
      .collection(COLLECTIONS.books)
      .updateOne(
        { _id: new ObjectId(id) },
        { $set: { status: "DELETED", updatedAt: new Date() } },
      );

    if (!result.matchedCount) {
      return NextResponse.json(
        { message: "Book not found" },
        { status: 404, headers: corsHeaders },
      );
    }

    return NextResponse.json(
      { message: "Book soft deleted" },
      { headers: corsHeaders },
    );
  } catch (error) {
    return NextResponse.json(
      { message: error.toString() },
      { status: 500, headers: corsHeaders },
    );
  }
}
