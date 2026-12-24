import { SkipPronouns } from "../../features/verify/questions.js";

const button: Button = {
	data: { customId: "verifyskip" },
	execute: (interaction: GuildButtonInteraction) => SkipPronouns(interaction, "verify"),
};

export default button;
