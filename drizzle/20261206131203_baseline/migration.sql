CREATE TABLE "server_config" (
	"id" varchar(255) PRIMARY KEY,
	"is_dev_server" boolean DEFAULT false NOT NULL,
	"verification_channel_id" varchar(255),
	"verified_role_id" varchar(255),
	"teacher_role_id" varchar(255),
	"tempvc_category" varchar(255),
	"tempvc_main_channel" varchar(255),
	"log_channel" varchar(255),
	"police_channel" varchar(255),
	"honeypot_channel" varchar(255),
	"birthday_channel" varchar(255),
	"birthday_role_id" varchar(255),
	"welcome_channel" varchar(255),
	"support_channel" varchar(255),
	"ticket_category" varchar(255),
	"mod_role_id" varchar(255),
	"admin_role_id" varchar(255)
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"id" varchar(255) PRIMARY KEY,
	"discord_id" varchar(255) NOT NULL,
	"server_id" varchar(255) NOT NULL,
	"verifycode" varchar(5) UNIQUE,
	"email" varchar(255) UNIQUE,
	"moderation" jsonb DEFAULT '[]' NOT NULL,
	"birthday" bigint,
	"privacyOption" bigint DEFAULT 2 NOT NULL,
	CONSTRAINT "user_profiles_discord_id_server_id_unique" UNIQUE("discord_id","server_id")
);
