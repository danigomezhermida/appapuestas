/**
 * Nombres FICTICIOS para el modo demo. Ninguna combinación corresponde a un club real;
 * los nombres de jugadores se generan combinando nombres y apellidos comunes.
 */

export interface PlantillaPais {
  ciudades: string[];
  formato: (ciudad: string, i: number) => string;
  nombres: string[];
  apellidos: string[];
}

const SUF_EN = ["FC", "Athletic", "Town", "United", "Rovers", "City", "Albion", "Wanderers", "County", "Rangers"];
const PRE_ES = ["CD", "UD", "Real", "SD", "Atlético", "CF", "Racing", "Deportivo", "AD", "Club"];
const PRE_IT = ["AC", "US", "SS", "Calcio", "FC", "Virtus", "Sporting", "AS"];
const PRE_DE = ["FC", "SV", "TSV", "1. FC", "SC", "VfL", "SpVgg", "FSV"];
const PRE_FR = ["FC", "AS", "Stade", "Olympique", "RC", "SC", "US", "AC"];

export const PAISES: Record<string, PlantillaPais> = {
  Inglaterra: {
    ciudades: [
      "Ashcombe", "Brackenford", "Calderbrook", "Dunmere", "Eastwold", "Fernhollow", "Galebridge", "Harrowdene",
      "Ivelmouth", "Kestermoor", "Larkhaven", "Marrowby", "Netherfold", "Oxenmere", "Pellingham", "Quarrington",
      "Ravensholt", "Saltmere", "Thistlecombe", "Upperwell", "Wexley", "Yarrowfield", "Ambleford", "Birchmouth",
      "Copperdale", "Draycombe", "Elmsworth", "Foxleigh", "Greywater", "Hollinsby", "Kingsmere", "Lowestead",
      "Mirefield", "Newbarrow", "Orchardton", "Pennridge", "Redwater", "Stonerigg", "Tallowbridge", "Wyndmoor",
      "Ashbourne Vale", "Bramblewick", "Coldmere", "Dunstanholt", "Everleigh", "Frostham",
    ],
    formato: (c, i) => `${c} ${SUF_EN[i % SUF_EN.length]}`,
    nombres: [
      "Oliver", "Harry", "Jack", "Charlie", "Thomas", "George", "Alfie", "Joshua", "Callum", "Lewis", "Reece", "Kieran",
      "Declan", "Mason", "Tyler", "Owen", "Rhys", "Liam", "Nathan", "Jordan", "Ethan", "Ryan", "Connor", "Jamie",
      "Kwame", "Tomasz", "Emeka", "Mateo", "Luca", "Andrés", "Pierre", "Sander", "Bruno", "Jonas",
    ],
    apellidos: [
      "Whitfield", "Ashworth", "Pemberton", "Holloway", "Crossley", "Barraclough", "Fenwick", "Hargreaves", "Lockwood",
      "Marsden", "Thornton", "Rowntree", "Sutcliffe", "Wainwright", "Ackroyd", "Blakemore", "Cartwright", "Dobbins",
      "Elsworth", "Fairclough", "Gresham", "Haddon", "Ingham", "Kershaw", "Lindley", "Mottram", "Nuttall", "Oldroyd",
      "Pickles", "Ramsden", "Stringer", "Tolley", "Varley", "Whittaker", "Yardley", "Okonjo", "Mensah-Clarke",
      "Kowalczyk", "Van der Brink", "Delacroix", "Sørlie", "Abara",
    ],
  },
  España: {
    ciudades: [
      "Valdemora", "Montearenas", "Peñaserra", "Robledal", "Alcorán", "Castilnovo", "Sierramar", "Arroyoclaro",
      "Fuentelar", "Lomaverde", "Navalcorza", "Ribaseca", "Montiscal", "Vegaluna", "Olmares", "Pinarejo",
      "Campodelta", "Bahíazul", "Costaplata", "Almenor", "Valbruna", "Cerromolino", "Riosalado", "Tierrafría",
      "Altovela", "Marbrisa", "Aguaclara", "Santaluz", "Peñagris", "Valdeoro", "Monteluz", "Cañaverde", "Torremar",
      "Solanilla", "Puenteviejo", "Ventisca", "Lagunalta", "Hoyamar", "Calablanca", "Pozonuevo", "Brezal",
      "Alcaravea", "Robleluna", "Sotomayor del Llano",
    ],
    formato: (c, i) => `${PRE_ES[i % PRE_ES.length]} ${c}`,
    nombres: [
      "Álvaro", "Hugo", "Pablo", "Daniel", "Adrián", "Sergio", "Iker", "Javier", "Unai", "Marcos", "Rubén", "Gonzalo",
      "Íñigo", "Aitor", "Raúl", "Nicolás", "Diego", "Mario", "Óscar", "Víctor", "Asier", "Jorge", "Samuel", "Bruno",
      "Joao", "Matías", "Thiago", "Moussa", "Yeray", "Lucas", "Ander", "Pau", "Martín", "Enzo",
    ],
    apellidos: [
      "Garcés", "Lozano", "Montoya", "Escribano", "Barrios", "Carmona", "Valcárcel", "Urquiza", "Sanabria", "Olmedo",
      "Pizarro", "Cuesta", "Requena", "Villalobos", "Arrieta", "Echevarren", "Salcedo", "Benavente", "Quiroga",
      "Mendaro", "Toranzo", "Galindo", "Herrán", "Iturbe", "Lasarte", "Morcillo", "Navarrete", "Orozco", "Prieto",
      "Rebollo", "Saavedra", "Trujillo", "Vallejo", "Zubiría", "Cardoso", "Medeiros", "Diallo", "Ferreyra",
    ],
  },
  Italia: {
    ciudades: [
      "Valdoria", "Montebrisa", "Castelverde", "Porto Sereno", "Roccalba", "Fiumelargo", "Pietrascura", "Sanvento",
      "Lagonero", "Torremora", "Borgofiore", "Collebianco", "Vallerosa", "Marisella", "Ponteluce", "Campobrillo",
      "Selvascura", "Altamarea", "Rivalunga", "Casalnero", "Belcolle", "Monteaurora",
    ],
    formato: (c, i) => `${PRE_IT[i % PRE_IT.length]} ${c}`,
    nombres: [
      "Lorenzo", "Matteo", "Alessandro", "Davide", "Federico", "Riccardo", "Simone", "Gabriele", "Tommaso", "Nicolò",
      "Filippo", "Edoardo", "Manuel", "Stefano", "Giacomo", "Pietro", "Andrea", "Emanuele", "Kevin", "Jonathan",
      "Ibrahima", "Sebastián", "Mikkel", "Dejan",
    ],
    apellidos: [
      "Bellandi", "Caruso", "Dellafiore", "Esposti", "Fabbrini", "Gallizzi", "Iacobelli", "Landolfi", "Marchetto",
      "Novellino", "Orsatti", "Pellegatti", "Quaranta", "Ruggeri", "Santangelo", "Tavernari", "Ugolini", "Venturelli",
      "Zanardelli", "Bonfanti", "Cappellini", "Di Stasio", "Ferrandi", "Grillotti", "Lombardelli", "Mancusi",
      "Petrangeli", "Sabatelli", "Traoré", "Novak",
    ],
  },
  Alemania: {
    ciudades: [
      "Eichenwald", "Rotenbach", "Lindenfurt", "Grauheim", "Hohenmoor", "Kaltenbrück", "Sonnfeld", "Wolfsried",
      "Birkenstadt", "Falkenhorst", "Steinwasser", "Mühlbrunn", "Dornstedt", "Tannwald", "Blauenstein", "Weidenhof",
      "Ostermark", "Schwarzhafen", "Glockental", "Rabenfels",
    ],
    formato: (c, i) => `${PRE_DE[i % PRE_DE.length]} ${c}`,
    nombres: [
      "Lukas", "Leon", "Finn", "Jonas", "Niklas", "Felix", "Tim", "Moritz", "Jannik", "Florian", "Maximilian",
      "Benedikt", "Kai", "Julian", "Fabian", "Malte", "Tobias", "Dominik", "Yannick", "Serge", "Kofi", "Arda", "Luka",
    ],
    apellidos: [
      "Brandtner", "Eckhoff", "Feldmeier", "Grünewald", "Hartwig", "Jansing", "Kellermann", "Lindqvist", "Möllering",
      "Neuhaus", "Oberdorf", "Pfeiffer", "Rautenberg", "Schaller", "Tiedemann", "Vollmer", "Wendland", "Ziegler",
      "Achterberg", "Bösch", "Dittrich", "Engelke", "Fassbinder", "Gerlach", "Hufnagel", "Krämer", "Lorenzen",
      "Yilmaz", "Mbeki", "Kovačić",
    ],
  },
  Francia: {
    ciudades: [
      "Saint-Aurèle", "Valbrune", "Port-Lumière", "Roquemar", "Châteaubleu", "Mirevaux", "Fontclaire", "Larochenoire",
      "Beaulac", "Villeneuve-d'Azur", "Clairbois", "Sainte-Orane", "Montsoleil", "Grisonval", "Belaurore",
      "Haut-Verger", "Pierrefendue", "Aubemont", "Côte-Sauvage", "Vermillac",
    ],
    formato: (c, i) => `${PRE_FR[i % PRE_FR.length]} ${c}`,
    nombres: [
      "Hugo", "Théo", "Mathis", "Lucas", "Nathan", "Enzo", "Louis", "Gabriel", "Raphaël", "Arthur", "Maxime", "Clément",
      "Bastien", "Quentin", "Romain", "Yanis", "Ibrahim", "Moussa", "Kylian", "Rayan", "Tiago", "Sven", "Aurélien",
    ],
    apellidos: [
      "Aubertin", "Beaumarchais", "Chevrier", "Delmotte", "Escoffier", "Fournel", "Gauthier", "Herbelin", "Jacquemin",
      "Lemarchand", "Marceaux", "Noiret", "Pellerin", "Quénard", "Rouvière", "Sauvageot", "Thibaudet", "Vasseur",
      "Bonnefoy", "Courtois-Lamy", "Dufresne", "Lacombe", "Marchal", "Ndiaye", "Kanté-Bertin", "Sissoko-Lavigne",
      "Coulibaly", "Fofana",
    ],
  },
};

export const ARBITROS_POR_PAIS: Record<string, { nombres: string[]; apellidos: string[] }> = {
  Inglaterra: {
    nombres: ["Graham", "Neil", "Stuart", "Darren", "Gavin", "Martin", "Robert", "Simon", "Peter", "Andrew"],
    apellidos: ["Hollinshead", "Brackley", "Penwarden", "Cottrill", "Mabbutt", "Trewin", "Ellery", "Gosforth", "Lundie", "Sharples", "Warburton", "Kittredge", "Ormerod", "Pilkington"],
  },
  España: {
    nombres: ["José Luis", "Alberto", "Francisco", "Miguel Ángel", "Carlos", "Juan Antonio", "Ricardo", "Fernando", "Iñaki", "Manuel"],
    apellidos: ["Ferrández Ruiz", "Olivares Mena", "Castañeda Pozo", "Urrutia Gil", "Benítez Carrasco", "Moratalla Sanz", "Iriarte Lago", "Valdivieso Paz", "Gallardo Ortuño", "Peñalver Cano", "Zamorano Rey", "Lacalle Duque", "Hurtado Brey", "Segovia Mata"],
  },
  Italia: {
    nombres: ["Marco", "Daniele", "Luca", "Gianluca", "Fabio", "Paolo", "Maurizio", "Antonio"],
    apellidos: ["Ferraresi", "Colombani", "Santoriello", "Baldacci", "Mazzolari", "Pierantoni", "Rinaldelli", "Tosatti", "Vescovi", "Zanotelli", "Abbatangelo", "Guidolin"],
  },
  Alemania: {
    nombres: ["Markus", "Daniel", "Tobias", "Christian", "Sascha", "Frank", "Patrick", "Robert"],
    apellidos: ["Bremerhaus", "Dankert", "Fichtner", "Gräfenhain", "Hollerbach", "Kempinger", "Lauterbach", "Mertesacker-Voss", "Pfannkuch", "Reinholdt", "Stellmacher", "Wiegand"],
  },
  Francia: {
    nombres: ["François", "Benoît", "Jérôme", "Olivier", "Stéphane", "Pascal", "Frédéric", "Antoine"],
    apellidos: ["Bastarède", "Chenevière", "Delahaye", "Fourcade", "Grandjean", "Lefébure", "Millot", "Perrichon", "Rambaud", "Tessandier", "Vautrin", "Brisebois"],
  },
};
