import type { GuildMember, PartialGuildMember } from "discord.js";
import { Events } from "discord.js";

import { ApplyLeavePreference } from "../features/privacy.js";
import { LogLeave } from "../features/serverLog.js";
import { GetProfileStrict } from "../utils/profileManager.js";

export default {
    name: Events.GuildMemberRemove,
    async execute(member: GuildMember | PartialGuildMember) {
        await LogLeave(member);

        // strict, a database that is down mustn't look like someone on the default setting
        const profile = await GetProfileStrict(member.id, member.guild.id);
        await ApplyLeavePreference(member.client, member.guild.id, member.id, profile);
    },
};
