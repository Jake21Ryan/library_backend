import { getClientPromise } from "@/lib/mongodb";
import { COLLECTIONS, DB_NAME } from "@/lib/mongodb";

export async function ensureIndexes() {
  const client = await getClientPromise();
  const db = client.db(DB_NAME);
  const userCollection = db.collection(COLLECTIONS.users);
  const bookCollection = db.collection(COLLECTIONS.books);
  const borrowCollection = db.collection(COLLECTIONS.borrows);

  await userCollection.createIndex({ username: 1 }, { unique: true });
  await userCollection.createIndex({ email: 1 }, { unique: true });
  await bookCollection.createIndex({ isbn: 1 }, { unique: true, sparse: true });
  await borrowCollection.createIndex({ bookId: 1, userId: 1, status: 1 });
}
