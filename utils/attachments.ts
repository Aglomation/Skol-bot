import type { Attachment } from "discord.js";
import { AttachmentBuilder, AttachmentFlags } from "discord.js";

// discord marks spoilers with a flag, discord.js only knows the older SPOILER_ in the file name
export const IsSpoiler = (file: Attachment): boolean => file.spoiler || file.flags.has(AttachmentFlags.IsSpoiler);

export const CopyOf = (file: Attachment): AttachmentBuilder => new AttachmentBuilder(file.url, { name: file.name }).setSpoiler(IsSpoiler(file));
