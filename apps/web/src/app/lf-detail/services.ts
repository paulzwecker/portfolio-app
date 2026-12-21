import polish from "./images/politur.webp";
import coating from "./images/keramik.webp";
import engine from "./images/motor.webp";
import interior from "./images/interieur.webp";

export const services = [
  {
    id: "lackpolitur",
    name: "Lackpolitur",
    area: "Lackkorrektur",
    image: polish,
    alt: "Lichtreflexe auf der polierten, graphitfarbenen Fronthaube",
    description:
      "Feine Waschspuren streuen das Licht. Wir stimmen die Politur auf den Lack ab, damit sich die Konturen wieder klar darin spiegeln.",
  },
  {
    id: "keramikversiegelung",
    name: "Keramikversiegelung",
    area: "Lackschutz",
    image: coating,
    alt: "Wasser perlt in einzelnen Tropfen auf dem Lack ab",
    description:
      "Auf den vorbereiteten Lack tragen wir eine Keramikversiegelung auf. Wasser perlt leichter ab und Schmutz lässt sich bei der nächsten Wäsche einfacher lösen.",
  },
  {
    id: "trockeneis",
    name: "Trockeneisreinigung",
    area: "Motorraum",
    image: engine,
    alt: "Lüfter und Einfüllverschlüsse unter dem geöffneten Heckdeckel des 911",
    description:
      "Mit Trockeneis lösen wir Ölreste und Schmutz an schwer zugänglichen Stellen im Motorraum. Vorab prüfen wir, welche Bauteile sich dafür eignen.",
  },
  {
    id: "innenraum",
    name: "Innenraumpflege",
    area: "Polster & Armaturen",
    image: interior,
    alt: "Geöffnete Fahrertür mit Blick auf die cognacfarbenen Sportsitze und das Cockpit",
    description:
      "Wir reinigen die Polster bis in die Tiefe und pflegen die Armaturen bis in die feinen Fugen. Dabei stimmen wir die Reinigung auf Stoff, Leder und Kunststoff ab.",
  },
];

export const questions = [
  [
    "Welche Leistung passt zu meinem Lack?",
    "Bei feinen Kratzern oder matten Stellen kommt eine Politur infrage. Möchten Sie einen gut erhaltenen oder frisch polierten Lack schützen, ist eine Keramikversiegelung eine Option. Beides lässt sich kombinieren.",
  ],
  [
    "Was ist bei einem Oldtimer wichtig?",
    "Originaler Lack, nachlackierte Flächen und gealterte Materialien brauchen unterschiedliche Pflege. Teilen Sie uns mit, welche Stellen bereits restauriert wurden und wo Sie die Patina erhalten möchten.",
  ],
  [
    "Was kostet die Aufbereitung und wie lange dauert sie?",
    "Das hängt von Fahrzeuggröße, Zustand und gewünschtem Umfang ab. Nennen Sie uns Modell und Baujahr und beschreiben Sie die betroffenen Stellen. Damit können wir Aufwand und Zeitbedarf besser einschätzen.",
  ],
  [
    "Wo finde ich LF Detail?",
    "Unsere Werkstatt liegt in der Karlsruher Oststadt. Bitte stimmen Sie einen Termin ab, bevor Sie Ihr Fahrzeug vorbeibringen.",
  ],
];
