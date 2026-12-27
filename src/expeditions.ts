// The expeditions on the Exploration theme. Colors go by who sent them: Spain red to gold, France blue,
// Britain and Canada green, the United States and its fur traders purple.
// Their routes are in scripts/expeditions.mjs.
import type { Route } from "./trails";

const SPAIN = "Spain", FRANCE = "France", BRITAIN = "Britain and Canada", US = "United States";
export const EXPEDITIONS: Route[] = [
  { id: "cabeza-de-vaca", group: SPAIN, name: "Cabeza de Vaca", years: "1528–1536", color: "#8c1c13", about: "Four shipwreck survivors, among them Estevanico, walked from the Texas coast to Mexico. The route is much debated." },
  { id: "de-soto", group: SPAIN, name: "De Soto", years: "1539–1543", color: "#c1440e", about: "Hernando de Soto's army marched from Florida across the Mississippi. He died there, and Moscoso led the survivors out by river." },
  { id: "coronado", group: SPAIN, name: "Coronado", years: "1540–1542", color: "#d62828", about: "The search for the Seven Cities of Cíbola and Quivira, from Mexico to Kansas. A side party reached the Grand Canyon." },
  { id: "espejo", group: SPAIN, name: "Espejo", years: "1582–1583", color: "#b5651d", about: "Antonio de Espejo went up the Rio Grande to the pueblos and prospected in Arizona, then returned by the Pecos River." },
  { id: "onate", group: SPAIN, name: "Oñate", years: "1598–1605", color: "#a61e4d", about: "Juan de Oñate founded New Mexico, then explored east to the plains and west to the Gulf of California." },
  { id: "kino", group: SPAIN, name: "Father Kino", years: "1691–1706", color: "#d17a00", about: "Jesuit journeys through Sonora and Arizona, which showed that Baja California could be reached by land." },
  { id: "villasur", group: SPAIN, name: "Villasur", years: "1720", color: "#7a2e2e", about: "A military party from Santa Fe, defeated by the Pawnee and Otoe in Nebraska." },
  { id: "portola", group: SPAIN, name: "Portolá", years: "1769–1770", color: "#b8860b", about: "The first Spanish land expedition up the California coast. It came upon San Francisco Bay." },
  { id: "anza", group: SPAIN, name: "Anza", years: "1775–1776", color: "#97700b", about: "Juan Bautista de Anza led colonists from Sonora to San Francisco Bay." },
  { id: "garces", group: SPAIN, name: "Father Garcés", years: "1775–1776", color: "#e0561b", about: "Francisco Garcés crossed the Mojave Desert with Native guides, then went east to the Hopi town of Oraibi." },
  { id: "dominguez-escalante", group: SPAIN, name: "Domínguez–Escalante", years: "1776", color: "#bf3030", about: "Two friars looked for a way from Santa Fe to Monterey. They looped through Colorado, Utah and Arizona instead." },
  { id: "vial", group: SPAIN, name: "Pedro Vial", years: "1786–1793", color: "#9c5221", about: "A Frenchman working for Spain who linked San Antonio, Santa Fe and St. Louis." },
  { id: "la-salle", group: FRANCE, name: "La Salle", years: "1682–1687", color: "#1d4e89", about: "Went down the Mississippi to the Gulf, and later founded a doomed colony in Texas, where his own men killed him." },
  { id: "bourgmont", group: FRANCE, name: "Bourgmont", years: "1724", color: "#2f7fc1", about: "Traveled from Fort Orleans on the Missouri to make peace with the Plains Apache in Kansas." },
  { id: "mallet", group: FRANCE, name: "Mallet brothers", years: "1739", color: "#3a5fcd", about: "Pierre and Paul Mallet led French traders across the plains to Santa Fe." },
  { id: "verendrye", group: FRANCE, name: "La Vérendrye brothers", years: "1742–1743", color: "#0f6e9c", about: "Went west from the Mandan villages in search of the western sea, and saw mountains, perhaps the Bighorns." },
  { id: "mackenzie", group: BRITAIN, name: "Alexander Mackenzie", years: "1793", color: "#1b7f4b", about: "Reached the Pacific by land across British Columbia, twelve years before Lewis and Clark." },
  { id: "thompson", group: BRITAIN, name: "David Thompson", years: "1807–1811", color: "#4b8b1d", about: "Surveyor and fur trader who mapped the Columbia River from its source to the sea." },
  { id: "ogden", group: BRITAIN, name: "Peter Skene Ogden", years: "1828–1829", color: "#0d8074", about: "A Hudson's Bay Company trapping brigade that explored the Humboldt River in Nevada." },
  { id: "lewis-clark", group: US, name: "Lewis and Clark", years: "1803–1806", color: "#5a2ca0", about: "The Corps of Discovery's route up the Missouri to the Pacific and back." },
  { id: "pike", group: US, name: "Zebulon Pike", years: "1806–1807", color: "#8e3fb0", about: "An Army expedition to the southern Rockies. Spanish troops arrested Pike and sent the party home through Mexico." },
  { id: "colter", group: US, name: "John Colter", years: "1807–1808", color: "#c02f9a", about: "A lone winter journey through the Yellowstone and Teton country. The route is a guess from later accounts." },
  { id: "astorians", group: US, name: "The Astorians", years: "1811–1813", color: "#6a4c93", about: "Wilson Price Hunt's fur traders went west to Astoria. Robert Stuart's return party found South Pass." },
  { id: "long", group: US, name: "Stephen Long", years: "1820", color: "#7b5ea7", about: "An Army survey of the Platte and the Front Range. Its map labeled the plains the \"Great American Desert\"." },
  { id: "jedediah-smith", group: US, name: "Jedediah Smith", years: "1826–1828", color: "#9b1fa1", about: "A trapper who reached California across the Mojave, crossed the Sierra Nevada and the Great Basin, then went up the coast to Oregon." },
  { id: "walker", group: US, name: "Joseph Walker", years: "1833–1834", color: "#4338a8", about: "Trappers who crossed Nevada and the Sierra Nevada, probably seeing Yosemite Valley from its rim." },
  { id: "fremont", group: US, name: "John C. Frémont", years: "1842–1844", color: "#a03c78", about: "Two Army mapping expeditions, guided by Kit Carson. Their reports guided later emigrants." },
];
