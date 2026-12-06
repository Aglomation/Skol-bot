import type { Client } from "discord.js";
import { RefreshRadioCatalog } from "../../features/radio/catalog.js";
import { RefreshNetworkStations } from "../../features/radio/stations.js";

// the channels and documentaries of Sveriges Radio and the stations of the networks for /radio, read again once a day
const repeating: Repeating = {
	data: {
		immediate: true,
		repeating: true,
		time: 60 * 60 * 1000,
		clockTime: null,
	},
	async execute(_client: Client) {
		await RefreshRadioCatalog();
		await RefreshNetworkStations();
	},
};

export default repeating;
