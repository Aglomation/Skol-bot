import { AnswerQuestion } from "../../features/verify/questions.js";

const selectMenu: SelectMenu = {
	data: { customId: "verifyselect" },
	execute: (interaction: GuildSelectInteraction) => AnswerQuestion(interaction, "verify"),
};

export default selectMenu;
