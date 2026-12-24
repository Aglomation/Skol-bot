import type { PartialUser, User } from "discord.js";
import { Events } from "discord.js";
import { LogUserChanges } from "../features/serverLog.js";

export default {
	name: Events.UserUpdate,
	async execute(before: User | PartialUser, after: User) {
		await LogUserChanges(before, after);
	},
};
