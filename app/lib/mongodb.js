import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || "snake_game";
const options = {};

let client;
let clientPromise;

function getClientPromise() {
  if (!uri) throw new Error("Missing MONGODB_URI environment variable");
  if (process.env.NODE_ENV === "development") {
    if (!global._mongoClientPromise) {
      client = new MongoClient(uri, options);
      global._mongoClientPromise = client.connect();
    }
    clientPromise = global._mongoClientPromise;
  } else {
    if (!clientPromise) {
      client = new MongoClient(uri, options);
      clientPromise = client.connect();
    }
  }
  return clientPromise;
}

export async function getDb() {
  const c = await getClientPromise();
  return c.db(dbName);
}
