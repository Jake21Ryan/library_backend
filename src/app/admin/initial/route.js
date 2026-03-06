import { ensureIndexes } from "@/lib/ensureIndexes";
import { COLLECTIONS, DB_NAME } from "@/lib/mongodb";
import { getClientPromise } from "@/lib/mongodb";
import bcrypt from "bcrypt";
import { NextResponse } from "next/server";

async function ensureTestUsers() {
  const client = await getClientPromise();
  const db = client.db(DB_NAME);
  const users = db.collection(COLLECTIONS.users);

  const testUsers = [
    {
      email: "admin@test.com",
      password: "admin123",
      role: "ADMIN",
      username: "admin",
      firstname: "Admin",
      lastname: "User",
    },
    {
      email: "user@test.com",
      password: "user123",
      role: "USER",
      username: "user",
      firstname: "Normal",
      lastname: "User",
    },
  ];

  for (const user of testUsers) {
    const hashedPassword = await bcrypt.hash(user.password, 10);
    await users.updateOne(
      { email: user.email },
      {
        $set: {
          username: user.username,
          firstname: user.firstname,
          lastname: user.lastname,
          role: user.role,
          status: "ACTIVE",
          password: hashedPassword,
          updatedAt: new Date(),
        },
        $setOnInsert: {
          email: user.email,
          createdAt: new Date(),
        },
      },
      { upsert: true },
    );
  }
}

export async function GET(request) {

  const { searchParams } = new URL(request.url);
  const challenge = searchParams.get("pass") ?? false;

  if (!challenge) {
    return NextResponse.json({
      message: "Invalid usage"
    }, {
      status: 400
    })
  }

  const pass = process.env.ADMIN_SETUP_PASS;

  if (challenge != pass) {
    return NextResponse.json({
      message: "Admin password incorrect"
    }, {
      status: 400
    })
  }

  await ensureIndexes();
  await ensureTestUsers();

  return NextResponse.json({
    message: "Indexes and required test users ensured",
    users: [
      { role: "ADMIN", email: "admin@test.com", password: "admin123" },
      { role: "USER", email: "user@test.com", password: "user123" },
    ],
  });
}
