import type { Client } from "discord.js";
import { AnnounceBirthdays, IsBirthdayOn, TodayInSweden, UpdateBirthdayRoles } from "../../features/birthdays.js";
import { FindAllNonNullKeysConfig } from "../../utils/configManager.js";
import { FindAllNonNullKeys } from "../../utils/profileManager.js";

const repeating: Repeating = {
	data: {
		// also when the bot starts, for a midnight it missed while it was off (nobody gets it twice)
		immediate: true,
		repeating: true,
		time: null,
		clockTime: "00:00",
	},
	async execute(client: Client) {
		const today = TodayInSweden();
		// the servers with a birthday channel, a birthday role or both
		const serverIds = new Set([...(await FindAllNonNullKeysConfig("birthdayChannel")), ...(await FindAllNonNullKeysConfig("birthdayRoleId"))].map((server) => server.id));

		for (const serverId of serverIds) {
			const guild = client.guilds.cache.get(serverId);
			if (!guild) continue;

			// one server failing must not stop the others from getting their messages
			try {
				const birthdayMembers = await FindAllNonNullKeys("birthday", serverId);

				const todaysBirthdays: UserProfile[] = [];
				for (const member of birthdayMembers) {
					const birthday = member.birthday as UserProfile["birthday"] | null;
					if (birthday == null) continue;

					const date = new Date(birthday * 1000);
					if (!IsBirthdayOn({ month: date.getUTCMonth() + 1, day: date.getUTCDate() }, today)) continue;

					// the member isn't always in the cache, and the name is taken from it
					const inServer = await guild.members.fetch(member.discordId).catch(() => null);
					if (inServer) todaysBirthdays.push(member);
				}

				await AnnounceBirthdays(client, guild, todaysBirthdays);
				await UpdateBirthdayRoles(guild, todaysBirthdays.map((member) => member.discordId));
			} catch (error) {
				console.error(`Could not do the birthdays in ${guild.id}:`, error);
			}
		}
	},
};

export default repeating;
