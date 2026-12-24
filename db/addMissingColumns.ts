import { sql } from "drizzle-orm";
import { db } from "./client.js";

// whoever updates the bot can't always reach the database, so columns added after a release are created at startup
export async function AddMissingColumns(): Promise<void> {
	await db.execute(sql`
		ALTER TABLE server_config
			ADD COLUMN IF NOT EXISTS server_log_channel varchar(255),
			ADD COLUMN IF NOT EXISTS automod boolean
	`);
}
