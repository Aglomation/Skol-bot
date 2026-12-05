import type { SlashCommandSubcommandGroupBuilder } from "discord.js";
import { builder as removeStickyBuilder } from "./sticky/remove.js";
import { builder as setStickyBuilder } from "./sticky/set.js";

export const builder = (group: SlashCommandSubcommandGroupBuilder) =>
    group
        .setName("sticky")
        .setDescription("A message that stays at the bottom of a channel")
        .addSubcommand(setStickyBuilder)
        .addSubcommand(removeStickyBuilder);
