// Expeditions with no openly licensed route, drawn through documented stops. All of them are approximate:
// journals name rivers, villages and campsites, and historians still argue about the ground between.
// Each stop is a P entry (name, longitude, latitude). An expedition is one or more journeys of stop names.
const P = Object.fromEntries(`
Compostela|-104.90|21.24
Culiacan|-107.39|24.81
Sinaloa|-108.22|25.82
Corazones|-110.20|29.40
Mexico City|-99.13|19.43
Valle de Allende|-105.40|26.94
Santa Barbara Chihuahua|-105.82|26.80
Chihuahua|-106.09|28.63
San Pedro at the border|-110.15|31.34
San Pedro at Benson|-110.30|31.97
Gila at San Carlos|-110.45|33.20
White Mountains|-109.60|33.95
Hawikuh|-108.98|34.93
Zuni|-108.85|35.07
Acoma|-107.58|34.90
Tiguex at Bernalillo|-106.55|35.32
Pecos Pueblo|-105.68|35.55
Puerto de Luna|-104.62|34.83
Blanco Canyon|-101.25|33.95
Palo Duro Canyon|-101.65|34.95
Arkansas at Dodge City|-100.02|37.74
Great Bend|-98.77|38.36
Lyons|-98.20|38.35
Awatovi|-110.28|35.72
Oraibi|-110.64|35.88
Grand Canyon rim|-111.83|36.04
Galveston Island|-94.90|29.23
Guadalupe River mouth|-96.88|28.50
Falfurrias|-98.14|27.22
Lower Rio Grande|-99.15|26.55
Monclova|-101.42|26.91
La Junta at Presidio|-104.37|29.56
El Paso|-106.49|31.76
Casas Grandes|-107.95|30.38
Tampa Bay|-82.60|27.70
Tallahassee|-84.28|30.44
Macon|-83.63|32.84
Camden|-80.61|34.25
Morganton|-81.68|35.75
Chiaha|-83.42|36.01
Coosa|-84.70|34.62
Selma|-87.02|32.41
Chicaza|-88.70|33.50
Mississippi below Memphis|-90.35|34.75
Parkin|-90.55|35.26
Little Rock|-92.29|34.75
Fort Smith|-94.40|35.39
Mississippi in south Arkansas|-91.17|33.45
East Texas|-95.15|31.45
Trinity River|-95.75|30.95
Mississippi mouth|-89.30|29.10
Jerome|-112.11|34.75
Lower Pecos|-103.49|31.42
San Juan Pueblo|-106.07|36.05
Canadian in the Panhandle|-101.40|35.65
Canadian in west Oklahoma|-99.30|35.95
Arkansas City|-97.04|37.06
Bill Williams River|-113.60|34.30
Colorado at Yuma|-114.62|32.73
Colorado River mouth|-114.80|31.80
Mission Dolores Sonora|-110.72|30.66
Tumacacori|-111.05|31.57
San Xavier|-111.01|32.11
Casa Grande|-111.54|33.00
Gila Bend|-112.72|32.95
Sonoyta|-112.85|31.86
San Diego|-117.16|32.72
Los Angeles|-118.24|34.05
Ventura|-119.29|34.28
Santa Barbara|-119.70|34.42
Point Conception|-120.45|34.50
San Luis Obispo|-120.66|35.28
San Simeon|-121.19|35.64
Salinas Valley|-121.13|36.21
Monterey|-121.89|36.60
Santa Cruz|-122.03|36.97
Sweeney Ridge|-122.46|37.61
Mojave villages|-114.60|34.95
Soda Lake|-116.10|35.14
Mojave River|-117.02|34.90
San Gabriel|-118.11|34.10
Bakersfield|-119.02|35.37
Havasupai|-112.70|36.22
Santa Fe|-105.94|35.69
Abiquiu|-106.32|36.21
Pagosa|-107.01|37.00
Durango|-107.88|37.28
Dolores|-108.50|37.47
Dove Creek|-108.91|37.77
Montrose|-107.88|38.48
Paonia|-107.59|38.87
De Beque|-108.21|39.33
Rangely|-108.80|40.09
Jensen|-109.35|40.37
Duchesne|-110.40|40.16
Spanish Fork|-111.65|40.11
Nephi|-111.84|39.71
Sevier at Delta|-112.58|39.35
Milford|-113.01|38.40
Cedar City|-113.06|37.68
Toquerville|-113.28|37.25
Pipe Spring|-112.74|36.86
Lees Ferry|-111.59|36.87
Crossing of the Fathers|-111.30|37.04
San Antonio|-98.49|29.42
Waco|-97.15|31.55
Red River Taovaya villages|-97.62|33.95
Kansas River at Topeka|-95.68|39.06
Kansas City|-94.58|39.10
Saint Louis|-90.20|38.63
Peoria|-89.59|40.69
Memphis|-90.05|35.15
Arkansas Post|-91.35|34.02
Natchez|-91.40|31.56
Fort Saint Louis Texas|-96.87|28.80
Navasota|-96.09|30.39
Fort Orleans|-93.45|39.40
Doniphan|-95.08|39.64
Ellsworth|-98.23|38.73
Taos|-105.57|36.41
Raton Pass|-104.49|36.99
El Cuartelejo|-100.92|38.67
Loup River at Columbus|-97.37|41.43
Omaha|-95.94|41.26
Ponca country|-98.05|42.75
Republican River|-100.62|40.20
Arkansas at Lamar|-102.62|38.09
Portage la Prairie|-98.29|49.97
Mandan villages|-101.10|47.10
Little Missouri|-103.52|46.92
Black Hills west|-104.70|44.60
Bighorn foothills|-106.70|44.35
Fort Pierre|-100.37|44.36
Peace River Fork|-117.29|56.13
Hudsons Hope|-121.91|56.03
McLeod Lake|-123.04|54.99
Prince George|-122.75|53.92
Quesnel|-122.49|52.98
Bella Coola|-126.75|52.37
Dean Channel|-127.47|52.38
Rocky Mountain House|-114.92|52.38
Jasper|-118.08|52.87
Athabasca Pass|-118.18|52.38
Boat Encampment|-118.45|52.12
Kootenae House|-116.03|50.53
Libby|-115.55|48.39
Pend Oreille|-116.55|48.28
Kettle Falls|-118.06|48.61
Okanogan mouth|-119.72|48.10
Snake mouth|-119.03|46.20
The Dalles|-121.18|45.60
Fort Vancouver|-122.66|45.62
Astoria|-123.83|46.19
Walla Walla River|-118.92|46.06
Burns|-119.05|43.59
Winnemucca|-117.74|40.97
Elko|-115.76|40.83
North of Great Salt Lake|-112.85|41.85
Osage villages|-94.30|37.95
Pawnee village|-98.45|40.08
La Junta Colorado|-103.54|37.98
Pueblo|-104.61|38.25
Canon City|-105.24|38.44
South Park|-105.95|38.95
Salida|-106.00|38.53
Medano Pass|-105.43|37.86
Pikes stockade|-105.81|37.29
Albuquerque|-106.65|35.08
Laredo|-99.51|27.51
Natchitoches|-93.09|31.76
Grand Island|-98.34|40.92
North Platte|-100.77|41.13
Fort Morgan|-103.80|40.25
Denver|-104.99|39.74
Colorado Springs|-104.82|38.83
Purgatoire canyon|-103.60|37.50
Upper Canadian|-103.60|35.90
Lower Canadian|-97.40|35.00
Fort Raymond|-107.47|46.15
Pryor Gap|-108.50|45.30
Cody|-109.06|44.53
Dubois|-109.63|43.53
Union Pass|-109.85|43.47
Jackson|-110.76|43.48
Teton Pass|-110.96|43.50
Yellowstone Lake|-110.40|44.45
Tower Fall|-110.39|44.89
Arikara villages|-100.35|45.65
Buffalo Wyoming|-106.70|44.35
Worland|-107.96|44.02
Henrys Fort|-111.68|43.97
American Falls|-112.85|42.79
Caldron Linn|-114.13|42.50
Weiser|-116.97|44.25
Grande Ronde|-118.09|45.32
Umatilla|-119.34|45.92
Boise River mouth|-117.02|43.82
Bear River at Soda Springs|-111.60|42.65
Pinedale|-109.86|42.87
South Pass|-108.91|42.37
Casper|-106.31|42.85
Scotts Bluff|-103.71|41.83
Bear Lake|-111.35|41.95
Salt Lake City|-111.89|40.76
Richfield|-112.08|38.77
Saint George|-113.58|37.10
Virgin River mouth|-114.40|36.15
Visalia|-119.29|36.33
Stanislaus River|-120.50|37.95
Ebbetts Pass|-119.81|38.54
Walker Lake|-118.72|38.70
Central Nevada|-116.60|38.55
Eastern Nevada|-114.60|38.90
Skull Valley|-112.75|40.50
San Jose|-121.89|37.34
Red Bluff|-122.24|40.18
Trinity River mouth|-123.71|41.18
Crescent City|-124.20|41.75
Umpqua mouth|-124.10|43.70
Green River rendezvous|-110.08|42.86
Humboldt Sink|-118.62|39.95
Bridgeport|-119.23|38.26
Yosemite rim|-119.50|37.85
Merced|-120.48|37.30
Walker Pass|-118.03|35.66
Owens Valley|-118.40|37.36
Fort Laramie|-104.56|42.20
Fremont Peak|-109.62|43.12
Fort Saint Vrain|-104.86|40.28
Laramie Plains|-105.59|41.31
Fort Hall|-112.43|43.03
Klamath Marsh|-121.70|42.90
Pyramid Lake|-119.55|40.05
Carson Pass|-119.99|38.69
Sacramento|-121.47|38.57
Oak Creek Pass|-118.35|35.05
Las Vegas Springs|-115.19|36.17
Mountain Meadows|-113.64|37.48
Browns Park|-108.90|40.83
North Park|-106.28|40.73
Bents Fort|-103.43|38.04
`.trim().split("\n").map((l) => { const [name, lng, lat] = l.split("|"); return [name, [+lng, +lat]]; }));

const JOURNEYS = {
  "cabeza-de-vaca": ["Galveston Island, Guadalupe River mouth, Falfurrias, Lower Rio Grande, Monclova, La Junta at Presidio, El Paso, Casas Grandes, Corazones, Sinaloa, Culiacan, Compostela, Mexico City"],
  "de-soto": ["Tampa Bay, Tallahassee, Macon, Camden, Morganton, Chiaha, Coosa, Selma, Chicaza, Mississippi below Memphis, Parkin, Little Rock, Fort Smith, Little Rock, Mississippi in south Arkansas",
    "Mississippi in south Arkansas, East Texas, Trinity River", "Mississippi in south Arkansas, Natchez, Mississippi mouth"],
  coronado: ["Compostela, Culiacan, Sinaloa, Corazones, San Pedro at the border, San Pedro at Benson, Gila at San Carlos, White Mountains, Hawikuh, Acoma, Tiguex at Bernalillo, Pecos Pueblo, Puerto de Luna, Blanco Canyon, Palo Duro Canyon, Arkansas at Dodge City, Great Bend, Lyons",
    "Hawikuh, Awatovi, Grand Canyon rim"],
  espejo: ["Valle de Allende, La Junta at Presidio, El Paso, Tiguex at Bernalillo, Acoma, Zuni, Awatovi, Jerome", "Tiguex at Bernalillo, Pecos Pueblo, Puerto de Luna, Lower Pecos, La Junta at Presidio"],
  onate: ["Santa Barbara Chihuahua, Chihuahua, El Paso, Tiguex at Bernalillo, San Juan Pueblo", "San Juan Pueblo, Pecos Pueblo, Upper Canadian, Canadian in the Panhandle, Canadian in west Oklahoma, Arkansas City",
    "San Juan Pueblo, Tiguex at Bernalillo, Acoma, Zuni, Awatovi, Jerome, Bill Williams River, Mojave villages, Colorado at Yuma, Colorado River mouth"],
  kino: ["Mission Dolores Sonora, Tumacacori, San Xavier, Casa Grande, Gila Bend, Colorado at Yuma, Colorado River mouth", "Mission Dolores Sonora, Sonoyta, Colorado at Yuma"],
  portola: ["San Diego, Los Angeles, Ventura, Santa Barbara, Point Conception, San Luis Obispo, San Simeon, Salinas Valley, Monterey, Santa Cruz, Sweeney Ridge"],
  garces: ["Colorado at Yuma, Mojave villages, Soda Lake, Mojave River, San Gabriel, Bakersfield, Mojave River", "Mojave villages, Havasupai, Oraibi"],
  "dominguez-escalante": ["Santa Fe, Abiquiu, Pagosa, Durango, Dolores, Dove Creek, Montrose, Paonia, De Beque, Rangely, Jensen, Duchesne, Spanish Fork, Nephi, Sevier at Delta, Milford, Cedar City, Toquerville, Pipe Spring, Lees Ferry, Crossing of the Fathers, Oraibi, Zuni, Acoma, Tiguex at Bernalillo, Santa Fe"],
  vial: ["San Antonio, Waco, Red River Taovaya villages, Canadian in west Oklahoma, Canadian in the Panhandle, Pecos Pueblo, Santa Fe", "Pecos Pueblo, Canadian in the Panhandle, Arkansas at Dodge City, Great Bend, Kansas River at Topeka, Kansas City, Saint Louis"],
  villasur: ["Santa Fe, Taos, Raton Pass, El Cuartelejo, Republican River, Loup River at Columbus"],
  "la-salle": ["Peoria, Saint Louis, Memphis, Arkansas Post, Natchez, Mississippi mouth", "Fort Saint Louis Texas, Navasota, East Texas, Arkansas Post"],
  bourgmont: ["Fort Orleans, Kansas City, Doniphan, Kansas River at Topeka, Ellsworth, Lyons"],
  mallet: ["Omaha, Ponca country, Loup River at Columbus, Republican River, Arkansas at Lamar, Raton Pass, Taos, Santa Fe"],
  verendrye: ["Portage la Prairie, Mandan villages, Little Missouri, Black Hills west, Bighorn foothills", "Black Hills west, Fort Pierre, Mandan villages"],
  mackenzie: ["Peace River Fork, Hudsons Hope, McLeod Lake, Prince George, Quesnel, Bella Coola, Dean Channel"],
  thompson: ["Rocky Mountain House, Kootenae House, Libby, Pend Oreille, Kettle Falls", "Rocky Mountain House, Jasper, Athabasca Pass, Boat Encampment",
    "Kettle Falls, Okanogan mouth, Snake mouth, The Dalles, Fort Vancouver, Astoria"],
  ogden: ["Fort Vancouver, The Dalles, Walla Walla River, Burns, Winnemucca, Elko, North of Great Salt Lake"],
  colter: ["Fort Raymond, Pryor Gap, Cody, Dubois, Union Pass, Jackson, Teton Pass, Yellowstone Lake, Tower Fall, Cody"],
  pike: ["Saint Louis, Osage villages, Pawnee village, Great Bend, Arkansas at Dodge City, Arkansas at Lamar, La Junta Colorado, Pueblo, Canon City, South Park, Salida, Canon City, Medano Pass, Pikes stockade, Taos, Santa Fe, Albuquerque, El Paso, Chihuahua, Monclova, Laredo, San Antonio, Natchitoches"],
  astorians: ["Saint Louis, Kansas City, Omaha, Arikara villages, Black Hills west, Buffalo Wyoming, Worland, Dubois, Union Pass, Jackson, Teton Pass, Henrys Fort, American Falls, Caldron Linn, Boise River mouth, Weiser, Grande Ronde, Umatilla, The Dalles, Fort Vancouver, Astoria",
    "American Falls, Bear River at Soda Springs, Jackson, Pinedale, South Pass, Casper, Scotts Bluff, North Platte, Grand Island, Omaha"],
  long: ["Omaha, Loup River at Columbus, Grand Island, North Platte, Fort Morgan, Denver, Colorado Springs, Canon City, La Junta Colorado, Purgatoire canyon, Upper Canadian, Canadian in the Panhandle, Canadian in west Oklahoma, Lower Canadian, Fort Smith"],
  "jedediah-smith": ["Bear Lake, Salt Lake City, Spanish Fork, Richfield, Cedar City, Saint George, Virgin River mouth, Mojave villages, Soda Lake, Mojave River, San Gabriel, Bakersfield, Visalia, Stanislaus River, Ebbetts Pass, Walker Lake, Central Nevada, Eastern Nevada, Skull Valley, Salt Lake City",
    "Stanislaus River, San Jose, Sacramento, Red Bluff, Trinity River mouth, Crescent City, Umpqua mouth, Fort Vancouver"],
  walker: ["Green River rendezvous, Bear River at Soda Springs, North of Great Salt Lake, Elko, Winnemucca, Humboldt Sink, Bridgeport, Yosemite rim, Merced, San Jose, Monterey, Visalia, Bakersfield, Walker Pass, Owens Valley, Walker Lake, Humboldt Sink"],
  fremont: ["Kansas City, Kansas River at Topeka, Grand Island, North Platte, Scotts Bluff, Fort Laramie, Casper, South Pass, Fremont Peak",
    "Kansas River at Topeka, Republican River, Fort Morgan, Fort Saint Vrain, Laramie Plains, Casper, South Pass, Bear River at Soda Springs, Fort Hall, American Falls, Caldron Linn, Boise River mouth, Grande Ronde, Walla Walla River, The Dalles, Klamath Marsh, Pyramid Lake, Carson Pass, Sacramento, Merced, Visalia, Oak Creek Pass, Mojave River, Las Vegas Springs, Saint George, Mountain Meadows, Richfield, Spanish Fork, Duchesne, Browns Park, North Park, South Park, Pueblo, Bents Fort, Arkansas at Dodge City, Great Bend, Kansas River at Topeka"],
};

/** Rounds the corners at each stop. Purely for looks: the line still passes through every stop. */
function smooth(points, steps = 10) {
  if (points.length < 3) return points;
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]];
    // Gentle tangents, scaled to the step, so a sharp turn doesn't throw the line wide.
    const length = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const tangent = (p, q) => { const n = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [((q[0] - p[0]) / n) * length * 0.5, ((q[1] - p[1]) / n) * length * 0.5]; };
    const m = tangent(a, c), n = tangent(b, d);
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) => +((2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m[k] + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * n[k]).toFixed(4)));
    }
  }
  return [...out, points.at(-1)];
}

export const STOPS = P;
export const EXPEDITIONS = Object.fromEntries(Object.entries(JOURNEYS).map(([id, journeys]) => [id, journeys.map((j) =>
  smooth(j.split(", ").map((name) => { if (!P[name]) throw new Error(`${id}: no stop called "${name}"`); return P[name]; })))]));
const used = new Set(Object.values(JOURNEYS).flat().flatMap((j) => j.split(", ")));
export const UNUSED = Object.keys(P).filter((n) => !used.has(n));
