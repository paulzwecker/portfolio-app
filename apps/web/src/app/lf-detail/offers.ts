// Package names match the preselected values on lf-detail.de/ubersicht.
// A visitor's goal and the package we recommend can have different names.
const assessment = "Fahrzeug bewerten lassen (kostenlos)";
const evaluation = { price: "Kostenlos", time: "20 Min." };
const highEnd = "High-End-Aufbereitung";
const basic = {
  packageName: "Basisreinigung",
  price: "ab 149 €",
  time: "ca. 2 Stunden",
};

export const offers = {
  beratung: {
    title: "Persönliche Beratung",
    packageName: undefined,
    price: "",
    time: "",
    description:
      "Sagen Sie uns, was Sie an Ihrem Fahrzeug verändern oder erhalten möchten. Wir besprechen die passende Pflege mit Ihnen.",
  },
  pflege: {
    title: "Pflegen & schützen",
    packageName: highEnd,
    price: "ab 399 €",
    time: "ca. 1 Arbeitstag",
    description:
      "Die High-End-Aufbereitung umfasst Lackpolitur und Innenraumpflege. Bei Folierung, Tieferlegung oder Umbauten klären wir Material und Zufahrt vorab.",
  },
  klassiker: {
    title: "Originalzustand bewahren",
    packageName: assessment,
    ...evaluation,
    description:
      "Wir sehen uns Originallack, Leder und nachlackierte Flächen mit Ihnen an. Sie entscheiden, wo die Patina bleiben soll.",
  },
  verkauf: {
    title: "Verkauf vorbereiten",
    ...basic,
    description:
      "Vor dem Fototermin oder der Besichtigung reinigen wir den Innenraum und waschen Ihr Auto von Hand.",
  },
  leasing: {
    title: "Leasing zurückgeben",
    packageName: "Leasingrückgabe-Vorbereitung",
    price: "ab 299 €",
    time: "ca. 1 Arbeitstag pro Fahrzeug",
    description:
      "Wir reinigen innen und außen und prüfen, welche Gebrauchsspuren sich entfernen lassen. Auch mehrere Fahrzeuge können Sie zusammen anfragen.",
  },
  bewertung: {
    title: "Fahrzeug bewerten lassen",
    packageName: assessment,
    ...evaluation,
    description:
      "Wir sehen uns Ihr Fahrzeug gemeinsam in Karlsruhe an und besprechen die nächsten Schritte und den Preis.",
  },
  basis: {
    title: basic.packageName,
    ...basic,
    description: "Wir waschen Ihr Auto von Hand und reinigen den Innenraum.",
  },
  keramik: {
    title: "Basic Keramikversiegelung",
    packageName: "Basic Keramikversiegelung",
    price: "699 €",
    time: "ca. 1 Arbeitstag",
    description:
      "Nach der Handwäsche und Lackprüfung polieren wir den Lack in einem Durchgang und versiegeln ihn.",
  },
  motor: {
    title: "Motorraumreinigung mit Trockeneis",
    packageName: "Motorraumreinigung mit Trockeneis",
    price: "150 €",
    time: "ca. 1 Stunde",
    description:
      "Wir prüfen, an welchen Stellen sich Schmutz und Ölreste im Motorraum mit Trockeneis lösen lassen.",
  },
  dampf: {
    title: "Innenreinigung mit Heißdampf",
    packageName: "Innenreinigung mit Heißdampf",
    price: "ab 149 €",
    time: "ca. 2 Stunden",
    description:
      "Mit Heißdampf lösen wir Schmutz in den Fugen und an Sitznähten auf geeigneten Oberflächen.",
  },
};

export type OfferId = keyof typeof offers;

export function terms(id: OfferId) {
  const { price, time } = offers[id];
  return [price, time].filter(Boolean).join(" · ");
}
