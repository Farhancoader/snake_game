import { NextResponse } from "next/server";
import { getDb } from "../../lib/mongodb";

function cleanName(name) {
  return String(name || "").trim().slice(0, 20).replace(/[<>]/g, "");
}

export async function GET() {
  try {
    const db = await getDb();
    const col = db.collection("scores");
    const scores = await col
      .find({}, { projection: { _id: 0, name: 1, score: 1, createdAt: 1 } })
      .sort({ score: -1, createdAt: 1 })
      .limit(10)
      .toArray();
    const total = await col.countDocuments();
    return NextResponse.json({ scores, total });
  } catch (err) {
    const msg = err && err.message ? err.message : "Database error";
    const status = msg.includes("MONGODB_URI") ? 503 : 500;
    return NextResponse.json({ error: msg, scores: [], total: 0 }, { status });
  }
}

export async function POST(req) {
  try {
    const body = await req.json();
    const name = cleanName(body.name);
    const score = Number(body.score);
    if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
    if (!Number.isInteger(score) || score < 0 || score > 9999) {
      return NextResponse.json({ error: "Invalid score" }, { status: 400 });
    }
    const db = await getDb();
    const col = db.collection("scores");
    await col.insertOne({ name, score, createdAt: new Date() });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err && err.message ? err.message : "Database error";
    const status = msg.includes("MONGODB_URI") ? 503 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
