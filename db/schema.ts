import { bigint, boolean, integer, jsonb, pgTable, unique, varchar } from "drizzle-orm/pg-core";

export type ModActionType = "warn" | "mute" | "unmute" | "kick" | "softban" | "unban" | "note";

export type ModAction = {
	type: ModActionType;
	at: number;
	by: string | null; // null if it was the system or nobody knows
	reason: string;
	until?: number | null; // only mute and softban, null is forever
	dm?: boolean; // only saved if it failed (false)
	voided?: { by: string; at: number; reason: string };
};

// what happens to a member's data when they leave
export const PRIVACY_PREFERENCE = {
	KEEP_ALL: 1,
	DELETE_OPTIONAL: 2,
	DELETE_ALL: 3,
} as const;

export const serverConfigTable = pgTable("server_config", {
	id: varchar("id", { length: 255 }).primaryKey().notNull(),
	isDevServer: boolean("is_dev_server").notNull().default(false),
	verificationChannelId: varchar("verification_channel_id", {
		length: 255,
	}),
	verifiedRoleId: varchar("verified_role_id", { length: 255 }),
	teacherRoleId: varchar("teacher_role_id", { length: 255 }),
	tempvcCategory: varchar("tempvc_category", { length: 255 }),
	tempVcMainChannel: varchar("tempvc_main_channel", { length: 255 }),
	logChannel: varchar("log_channel", { length: 255 }),
	serverLogChannel: varchar("server_log_channel", { length: 255 }),
	policeChannel: varchar("police_channel", { length: 255 }),
	honeypotChannel: varchar("honeypot_channel", { length: 255 }),
	birthdayChannel: varchar("birthday_channel", { length: 255 }),
	birthdayRoleId: varchar("birthday_role_id", { length: 255 }),
	welcomeChannel: varchar("welcome_channel", { length: 255 }),
	supportChannel: varchar("support_channel", { length: 255 }),
	ticketCategory: varchar("ticket_category", { length: 255 }),
	modRoleId: varchar("mod_role_id", { length: 255 }),
	adminRoleId: varchar("admin_role_id", { length: 255 }),
	starboardChannel: varchar("starboard_channel", { length: 255 }),
	starboardThreshold: integer("starboard_threshold"),
	automod: boolean("automod"), // null is on
});

export const userProfileTable = pgTable("user_profiles", {
	id: varchar("id", { length: 255 })
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	discordId: varchar("discord_id", { length: 255 }).notNull(),
	serverId: varchar("server_id", { length: 255 }).notNull(),
	verifycode: varchar("verifycode", { length: 5 }).unique(),
	email: varchar("email", { length: 255 }).unique(),
	// the case number is the position in the list, so entries are never deleted
	moderation: jsonb("moderation").$type<ModAction[]>().notNull().default([]),
	birthday: bigint({ mode: "number" }),
	privacyOption: bigint({ mode: "number" }).notNull().default(PRIVACY_PREFERENCE.DELETE_OPTIONAL),
}, (t) => [
	unique().on(t.discordId, t.serverId)
]);