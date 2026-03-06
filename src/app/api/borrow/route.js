import { requireAuth } from "@/lib/auth";
import corsHeaders from "@/lib/cors";
import { COLLECTIONS, DB_NAME } from "@/lib/mongodb";
import { getClientPromise } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

const ALL_STATUSES = new Set([
  "INIT",
  "CLOSE-NO-AVAILABLE-BOOK",
  "ACCEPTED",
  "CANCEL-ADMIN",
  "CANCEL-USER",
]);

const ADMIN_ALLOWED_FROM_INIT = new Set([
  "ACCEPTED",
  "CLOSE-NO-AVAILABLE-BOOK",
  "CANCEL-ADMIN",
]);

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

  const role = (authResult.user.role || "USER").toUpperCase();

  try {
    const client = await getClientPromise();
    const db = client.db(DB_NAME);
    const query = role === "ADMIN" ? {} : { userId: authResult.user.id };

    const requests = await db
      .collection(COLLECTIONS.borrows)
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();

    return NextResponse.json(requests, { headers: corsHeaders });
  } catch (error) {
    return NextResponse.json(
      { message: error.toString() },
      { status: 500, headers: corsHeaders },
    );
  }
}

export async function POST(req) {
  const authResult = await requireAuth(req);
  if (authResult.error) {
    return authResult.error;
  }
  const role = (authResult.user.role || "USER").toUpperCase();
  if (role !== "USER") {
    return NextResponse.json(
      { message: "Only USER can submit borrow requests" },
      { status: 403, headers: corsHeaders },
    );
  }

  const data = await req.json();
  const bookId = String(data.bookId || "").trim();
  const targetDateRaw = String(data.targetDate || "").trim();

  if (!ObjectId.isValid(bookId)) {
    return NextResponse.json(
      { message: "Invalid book id" },
      { status: 400, headers: corsHeaders },
    );
  }
  if (!targetDateRaw) {
    return NextResponse.json(
      { message: "Missing targetDate" },
      { status: 400, headers: corsHeaders },
    );
  }

  const targetDate = new Date(targetDateRaw);
  if (Number.isNaN(targetDate.getTime())) {
    return NextResponse.json(
      { message: "Invalid targetDate" },
      { status: 400, headers: corsHeaders },
    );
  }

  try {
    const client = await getClientPromise();
    const db = client.db(DB_NAME);

    const book = await db
      .collection(COLLECTIONS.books)
      .findOne({ _id: new ObjectId(bookId) });
    if (!book) {
      return NextResponse.json(
        { message: "Book not found" },
        { status: 404, headers: corsHeaders },
      );
    }
    if (book.status === "DELETED") {
      return NextResponse.json(
        { message: "Book is deleted" },
        { status: 400, headers: corsHeaders },
      );
    }

    const existing = await db.collection(COLLECTIONS.borrows).findOne({
      bookId,
      userId: authResult.user.id,
      requestStatus: "INIT",
    });

    if (existing) {
      return NextResponse.json(
        { message: "You already requested this book" },
        { status: 400, headers: corsHeaders },
      );
    }

    const requestDoc = {
      bookId,
      bookTitle: book.title,
      userId: authResult.user.id,
      userEmail: authResult.user.email,
      targetDate,
      requestStatus: "INIT",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection(COLLECTIONS.borrows).insertOne(requestDoc);
    return NextResponse.json(
      { id: result.insertedId, ...requestDoc },
      { status: 201, headers: corsHeaders },
    );
  } catch (error) {
    return NextResponse.json(
      { message: error.toString() },
      { status: 500, headers: corsHeaders },
    );
  }
}

export async function PATCH(req) {
  const authResult = await requireAuth(req);
  if (authResult.error) {
    return authResult.error;
  }

  const data = await req.json();
  const requestId = String(data.requestId || "").trim();
  if (!ObjectId.isValid(requestId)) {
    return NextResponse.json(
      { message: "Invalid request id" },
      { status: 400, headers: corsHeaders },
    );
  }

  const nextStatus = String(data.requestStatus || "").trim().toUpperCase();
  if (!ALL_STATUSES.has(nextStatus)) {
    return NextResponse.json(
      { message: "Invalid request status" },
      { status: 400, headers: corsHeaders },
    );
  }

  const role = (authResult.user.role || "USER").toUpperCase();

  try {
    const client = await getClientPromise();
    const db = client.db(DB_NAME);
    const requests = db.collection(COLLECTIONS.borrows);
    const books = db.collection(COLLECTIONS.books);

    const existing = await requests.findOne({ _id: new ObjectId(requestId) });
    if (!existing) {
      return NextResponse.json(
        { message: "Request not found" },
        { status: 404, headers: corsHeaders },
      );
    }

    if (existing.requestStatus !== "INIT") {
      return NextResponse.json(
        { message: "Only INIT requests can be changed" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (role === "USER") {
      if (existing.userId !== authResult.user.id) {
        return NextResponse.json(
          { message: "Cannot modify other user's request" },
          { status: 403, headers: corsHeaders },
        );
      }
      if (nextStatus !== "CANCEL-USER") {
        return NextResponse.json(
          { message: "USER can only transition to CANCEL-USER" },
          { status: 403, headers: corsHeaders },
        );
      }
    } else if (role === "ADMIN") {
      if (!ADMIN_ALLOWED_FROM_INIT.has(nextStatus)) {
        return NextResponse.json(
          { message: "ADMIN transition is not allowed" },
          { status: 403, headers: corsHeaders },
        );
      }
    } else {
      return NextResponse.json(
        { message: "Role not allowed" },
        { status: 403, headers: corsHeaders },
      );
    }

    if (role === "ADMIN" && nextStatus === "ACCEPTED") {
      const book = await books.findOne({ _id: new ObjectId(existing.bookId) });
      if (!book || book.status === "DELETED" || Number(book.quantity || 0) <= 0) {
        return NextResponse.json(
          { message: "Book not available" },
          { status: 400, headers: corsHeaders },
        );
      }

      await books.updateOne(
        { _id: new ObjectId(existing.bookId) },
        { $inc: { quantity: -1 }, $set: { updatedAt: new Date() } },
      );
    }

    const updated = await requests.findOneAndUpdate(
      { _id: new ObjectId(requestId) },
      { $set: { requestStatus: nextStatus, updatedAt: new Date() } },
      { returnDocument: "after" },
    );

    return NextResponse.json(updated, { headers: corsHeaders });
  } catch (error) {
    return NextResponse.json(
      { message: error.toString() },
      { status: 500, headers: corsHeaders },
    );
  }
}
