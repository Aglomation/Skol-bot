import type { GuildMember, PartialGuildMember } from "discord.js";
import { Events } from "discord.js";

import { ApplyLeavePreference } from "../features/privacy.js";
import { LogLeave } from "../features/serverLog.js";
import { SafeError } from "../utils/errorText.js";
import { GetProfile } from "../utils/profileManager.js";

export default {
    name: Events.GuildMemberRemove,
    once: false,
    async execute(member: GuildMember | PartialGuildMember) {
        await LogLeave(member);

        try {
            const profile = await GetProfile(member.id, member.guild.id);
            await ApplyLeavePreference(member.client, member.guild.id, member.id, profile);
        } catch (error) {
            // the daily privacy cleanup tries again
            console.error("Could not apply the leave preference of a member that left:", SafeError(error));
        }
    },
};
