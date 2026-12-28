import { NextResponse } from "next/server";
import { getDb } from "../../lib/mongodb";

function cleanName(name) {
  return String(name || "").trim().replace(/\s+/g, " ").slice(0, 20);
}

let migratePromise;

async function migrateLegacy(col) {
  if (!migratePromise) {
    migratePromise = (async () => {
      const legacy = await col.find({ _id: { $type: "objectId" } }).toArray();
      for (const d of legacy) {
        const key = cleanName(d.name).toLowerCase();
        if (!key) continue;
        try {
          const cur = await col.findOne({ _id: key });
          if (!cur) {
            await col.insertOne({
              _id: key,
              name: cleanName(d.name),
              score: d.score || 0,
              createdAt: d.createdAt || new Date(),
              updatedAt: d.updatedAt || d.createdAt || new Date(),
            });
          } else if ((d.score || 0) > cur.score) {
            await col.updateOne({ _id: key }, { $set: { score: d.score } });
          }
          await col.deleteOne({ _id: d._id });
        } catch {}
      }
    })().catch(e => { migratePromise = null; throw e; });
  }
  await migratePromise;
}

export async function GET() {
  try {
    const db = await getDb();
    const col = db.collection("scores");
    await migrateLegacy(col);
    const scores = await col
      .find({}, { projection: { _id: 0, name: 1, score: 1, updatedAt: 1 } })
      .sort({ score: -1, updatedAt: 1 })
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
    if (name.length < 2 || !/^[a-zA-Z0-9 _-]+$/.test(name)) {
      return NextResponse.json({ error: "Username must be 2-20 letters, numbers, spaces, _ or -" }, { status: 400 });
    }
    if (!Number.isInteger(score) || score < 0 || score > 9999) {
      return NextResponse.json({ error: "Invalid score" }, { status: 400 });
    }
    const db = await getDb();
    const col = db.collection("scores");
    await migrateLegacy(col);
    const key = name.toLowerCase();
    const existing = await col.findOne({ _id: key });
    if (!existing) {
      try {
        await col.insertOne({ _id: key, name, score, createdAt: new Date(), updatedAt: new Date() });
      } catch (e) {
        if (e.code === 11000) return NextResponse.json({ error: "Username already taken" }, { status: 409 });
        throw e;
      }
      return NextResponse.json({ ok: true, best: score, newBest: score > 0 });
    }
    const newBest = score > existing.score;
    if (newBest) {
      await col.updateOne({ _id: key }, { $set: { name, score, updatedAt: new Date() } });
    }
    return NextResponse.json({ ok: true, best: Math.max(existing.score, score), newBest });
  } catch (err) {
    const msg = err && err.message ? err.message : "Database error";
    const status = msg.includes("MONGODB_URI") ? 503 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
