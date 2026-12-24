import { RefreshRadioCatalog } from "../../features/radio/catalog.js";
import { RefreshNetworkStations } from "../../features/radio/stations.js";
import { HOUR_MS } from "../../utils/duration.js";

const repeating: Repeating = {
	data: { time: HOUR_MS, immediate: true },
	async execute() {
		await RefreshRadioCatalog();
		await RefreshNetworkStations();
	},
};

export default repeating;
