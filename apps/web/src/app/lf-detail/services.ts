import polish from "./images/politur.webp";
import coating from "./images/keramik.webp";
import engine from "./images/motor.webp";
import interior from "./images/interieur.webp";

export const phone = "+49 151 56381222";
export const callWorkshop = "tel:" + phone.replaceAll(" ", "");
export const email = "info@lf-detail.de";
export function appointment(packageName?: string) {
  const url = "https://lf-detail.de/ubersicht";
  return packageName ? url + "?paket=" + encodeURIComponent(packageName) : url;
}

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
    "Mein Auto ist foliert oder tiefergelegt. Was ist wichtig?",
    "Nennen Sie uns die Art der Folie, die betroffenen Flächen und Besonderheiten an Fahrwerk oder Frontspoiler. So können wir vorab die Zufahrt und eine geeignete Pflege mit Ihnen klären.",
  ],
  [
    "Was lohnt sich vor dem Autoverkauf?",
    "Für Fotos und Besichtigungen empfiehlt sich die Basisreinigung mit Handwäsche und Innenreinigung ab 149 €. Planen Sie rund zwei Stunden ein. Ob sich eine zusätzliche Politur lohnt, besprechen wir am Fahrzeug.",
  ],
  [
    "Kann ich mehrere Leasingfahrzeuge zusammen anfragen?",
    "Ja. Wählen Sie bei der Anfrage „Leasing zurückgeben“ und geben Sie die Fahrzeuganzahl und den Rückgabetermin an. Wir klären den Aufwand und mögliche Termine mit Ihnen. Über die Bewertung bei der Rückgabe entscheidet der Leasinggeber.",
  ],
  [
    "Was kostet die Aufbereitung und wie lange dauert sie?",
    "Größe, Zustand und gewünschte Arbeiten bestimmen den Aufwand. Bei der kostenlosen Fahrzeugbewertung nehmen wir uns 20 Minuten Zeit für Ihr Auto. Den genauen Preis erfahren Sie vor Beginn der Arbeiten.",
  ],
  [
    "Wo finde ich LF Detail?",
    "Wir sind in der Wolfartsweierer Str. 42a in Karlsruhe, zwischen Subway und der Tankstelle. Nutzen Sie die Einfahrt der Tankstelle und vereinbaren Sie vor Ihrem Besuch einen Termin.",
  ],
];
