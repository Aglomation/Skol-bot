import dotenv from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";

dotenv.config({ quiet: true });

if (!process.env.DATABASE_URL) {
	throw new Error("DATABASE_URL is not set in environment variables.");
}

export const db = drizzle({
	connection: process.env.DATABASE_URL,
});
// without a listener the whole bot stops when the database restarts
db.$client.on("error", (error) => console.error("Lost a database connection:", error.message));
