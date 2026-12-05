import type { GuildMember, PartialGuildMember } from "discord.js";
import { Events } from "discord.js";

import { ApplyLeavePreference } from "../features/privacy.js";
import { SafeError } from "../utils/errorText.js";
import { GetProfile } from "../utils/profileManager.js";

export default {
    name: Events.GuildMemberRemove,
    once: false,
    async execute(member: GuildMember | PartialGuildMember) {
        const profile = await GetProfile(member.id, member.guild.id);

        // we never saved anything about them, UpdateProfile would only make an empty profile
        if (!profile) return;

        try {
            await ApplyLeavePreference(member.client, profile);
        } catch (error) {
            // the daily privacy cleanup tries again
            console.error("Could not apply the leave preference of a member that left:", SafeError(error));
        }
    },
};
