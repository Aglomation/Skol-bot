import type { GuildMember, PartialGuildMember } from "discord.js";
import { Events } from "discord.js";

import { ApplyLeavePreference } from "../features/privacy.js";
import { SafeError } from "../utils/errorText.js";
import { GetProfile } from "../utils/profileManager.js";

export default {
    name: Events.GuildMemberRemove,
    once: false,
    async execute(member: GuildMember | PartialGuildMember) {
        try {
            // without a profile they can still have votes, sign-ups and so on, the default choice is used then
            const profile = await GetProfile(member.id, member.guild.id);
            await ApplyLeavePreference(member.client, member.guild.id, member.id, profile);
        } catch (error) {
            // the daily privacy cleanup tries again
            console.error("Could not apply the leave preference of a member that left:", SafeError(error));
        }
    },
};
