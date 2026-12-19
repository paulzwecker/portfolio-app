export type Choice = 0 | 1;
export type Impact = {
  cash?: number;
  mood?: number;
  stop?: [Choice, number, number];
  waste?: number;
  service?: boolean;
  training?: boolean;
};
type Option = { label: string; effect: string; reply: string; impact: Impact };
export type Call = {
  name: string;
  title: string;
  story: string;
  options: [Option, Option];
};
type Day = { day: string; briefing: string; calls: [Call, Call] };

export const days: Day[] = [
  {
    day: "Montag",
    briefing:
      "Der Chef hat die Halle schon ausgemessen. Holger hat das Maßband um zwei Meter gekürzt. Das verschafft uns eine Woche.",
    calls: [
      {
        name: "Holger · Instandhaltung",
        title: "Der Slitter kann Techno",
        story:
          "„Linie 1 quietscht bei exakt 128 BPM. Ich kann das Lager tauschen. Oder ich hol die Nebelmaschine.“",
        options: [
          {
            label: "Lager tauschen",
            effect: "−260 € · Slitter 1 steht 26 min",
            reply:
              "Das Lager war hin. Holger nennt die Stille jetzt Unplugged.",
            impact: { cash: -260, stop: [0, 3, 26], service: true },
          },
          {
            label: "Den Beat aufnehmen",
            effect: "+4 Laune · Freitag 90 min Stillstand am Slitter 1",
            reply: "Der Track heißt „Lagerschaden (Extended Mix)“.",
            impact: { mood: 4 },
          },
        ],
      },
      {
        name: "Bärbel · Einkauf",
        title: "48 Paletten Sonderangebot",
        story:
          "„Wir sparen richtig Geld, wenn wir alles nehmen.“ Auf dem Foto vom Stellplatz siehst du die Tür zu Mischer 2.",
        options: [
          {
            label: "Die ganze Lieferung nehmen",
            effect: "+290 € · Mischer 2 steht 44 min · −5 Laune",
            reply: "Der Staplerfahrer beantragt eine Tunnelbohrmaschine.",
            impact: { cash: 290, stop: [1, 0, 44], mood: -5 },
          },
          {
            label: "In kleinen Mengen bestellen",
            effect: "−90 € · +5 Laune",
            reply: "Bärbel entdeckt eine neue Lagerfläche. Beim Lieferanten.",
            impact: { cash: -90, mood: 5 },
          },
        ],
      },
    ],
  },
  {
    day: "Dienstag",
    briefing:
      "Die Geschäftsführung hat einen Padeltrainer eingeladen. Tarn ihn als Prozessberater und bring beide Linien in den grünen Bereich.",
    calls: [
      {
        name: "Sven · Qualität",
        title: "50 Shades of Türkis",
        story:
          "„Der Kunde sieht Streifen auf der Folie. Der Vertrieb hat ihm gerade geschrieben, das sei unser Wasserzeichen.“",
        options: [
          {
            label: "Team an der Film Line schulen",
            effect:
              "−240 € · Film Line 1 steht 28 min · ab jetzt −2 Prozentpunkte Ausschuss",
            reply:
              "Sven darf das Wort „Wasserzeichen“ wieder aus der Spezifikation streichen.",
            impact: { cash: -240, stop: [0, 1, 28], training: true },
          },
          {
            label: "Verdächtige Rollen aussortieren",
            effect: "8 zusätzliche Rollen Ausschuss ab jetzt · je 5 €",
            reply: "Der Vertrieb hat jetzt acht sehr breite Krawatten.",
            impact: { waste: 8 },
          },
        ],
      },
      {
        name: "Dennis · Prozessberatung",
        title: "Alle ans Netz",
        story:
          "„Wir sollten mehr in Doppelarbeit denken.“ Dennis steht mit vier Schlägern vor der Tape Line. Seine Tarnung bröckelt.",
        options: [
          {
            label: "Eine Runde in der Pause",
            effect: "−110 € · +12 Laune",
            reply: "Holger hat gewonnen. Mit der Schaufel vom Granulat.",
            impact: { cash: -110, mood: 12 },
          },
          {
            label: "Dennis zum Entwirren schicken",
            effect: "+120 € · Tape Line 2 steht 36 min",
            reply:
              "Er hat die Schnüre nach Länge sortiert. Auch die vom Schläger.",
            impact: { cash: 120, stop: [1, 2, 36] },
          },
        ],
      },
    ],
  },
  {
    day: "Mittwoch",
    briefing:
      "Die Lokalzeitung kommt zur Werksführung. Der Chef trägt schon ein Stirnband. Zeig ihnen, was hier wirklich vom Band läuft.",
    calls: [
      {
        name: "Ines · Kommunikation",
        title: "Eine Rolle mit Starallüren",
        story:
          "„Für das Pressefoto soll eine Rolle direkt in die Kamera schauen.“ Der Fotograf wartet mit einer Tüte Wackelaugen.",
        options: [
          {
            label: "Slitter 2 zum Fotostudio machen",
            effect: "+230 € · Slitter 2 steht 45 min",
            reply:
              "Die Rolle hat jetzt einen Agenten und mehr Follower als das Werk.",
            impact: { cash: 230, stop: [1, 3, 45] },
          },
          {
            label: "Holger hält die Rolle",
            effect: "+6 Laune · −60 € für Bildrechte",
            reply:
              "Das Foto heißt „Mann mit Rolle“. Holger hängt es über die Kantinentür.",
            impact: { cash: -60, mood: 6 },
          },
        ],
      },
      {
        name: "Ralf · Geschäftsführung",
        title: "Das Meeting zum Meeting",
        story:
          "„Wir verlieren Zeit in Meetings.“ Ralf hat zur Ursachenanalyse den ganzen Nachmittag und die Besatzung von Mischer 1 geblockt.",
        options: [
          {
            label: "Drei Minuten am Schichtbrett",
            effect: "Mischer 1 steht 3 min · +4 Laune",
            reply:
              "Die Ursachenanalyse endet beim Blick auf den Terminkalender.",
            impact: { stop: [0, 0, 3], mood: 4 },
          },
          {
            label: "Workshop mit Schnittchen",
            effect: "Mischer 1 steht 62 min · +15 Laune",
            reply: "Das Team stimmt einstimmig für mehr Lachs.",
            impact: { stop: [0, 0, 62], mood: 15 },
          },
        ],
      },
    ],
  },
  {
    day: "Donnerstag",
    briefing:
      "Seit dem Zeitungsartikel will die ganze Stadt eine Werksführung. Der Chef verkauft dafür schon Platzkarten. Für Platz 1 und 2.",
    calls: [
      {
        name: "Holger · Instandhaltung",
        title: "Ein Haarnetz für die Rolle",
        story:
          "„Jemand hat das neue Padelnetz an die Tape Line geknotet. Beim Anlaufen haben wir kurz den Chef herangezogen.“",
        options: [
          {
            label: "Netz fachgerecht entwirren",
            effect: "Tape Line 1 steht 50 min · +5 Laune",
            reply:
              "Ralf hat in der Zeit den Aufschlag geübt. Am Snackautomaten.",
            impact: { stop: [0, 2, 50], mood: 5 },
          },
          {
            label: "Netz ersetzen",
            effect: "−190 € · Tape Line 1 steht 8 min",
            reply: "Das Ersatznetz liegt jetzt im Hochregal. Ganz oben.",
            impact: { cash: -190, stop: [0, 2, 8] },
          },
        ],
      },
      {
        name: "Bärbel · Einkauf",
        title: "Granulat oder Konfetti?",
        story:
          "„Die Säcke für die Einweihungsfeier und die fürs Werk sehen sich verdächtig ähnlich.“ Der Azubi hält einen glitzernden Messbecher hoch.",
        options: [
          {
            label: "Mischer 2 gründlich leeren",
            effect: "Mischer 2 steht 46 min · −60 €",
            reply: "Die Halle glitzert. Die Tapes zum Glück nicht.",
            impact: { stop: [1, 0, 46], cash: -60 },
          },
          {
            label: "Ersatzcharge per Taxi",
            effect: "−200 € · +3 Laune",
            reply: "Das Granulat gibt dem Fahrer fünf Sterne.",
            impact: { cash: -200, mood: 3 },
          },
        ],
      },
    ],
  },
  {
    day: "Freitag",
    briefing:
      "Um 14 Uhr kommt der Lkw. Direkt dahinter steht ein Transporter mit Kunstrasen. Heute entscheidet sich, wer rückwärts vom Hof fährt.",
    calls: [
      {
        name: "Ralf · Geschäftsführung",
        title: "Die erste Buchung ist da",
        story:
          "„Jemand hat Platz 2 für 11 Uhr gebucht.“ Auf der Bestätigung steht Holger. Er wollte prüfen, ob die Seite wirklich schon online ist.",
        options: [
          {
            label: "Holger die Stornogebühr erstatten",
            effect: "−130 € · +9 Laune",
            reply: "Holger hat aus Versehen ein Abo abgeschlossen.",
            impact: { cash: -130, mood: 9 },
          },
          {
            label: "Platz 2 in die Kantine verlegen",
            effect: "−6 Laune · +80 € Platzmiete",
            reply: "Das Netz hängt. Die Suppenausgabe ist jetzt im Aus.",
            impact: { cash: 80, mood: -6 },
          },
        ],
      },
      {
        name: "Ute · Versand",
        title: "Zwei Fahrer, eine Rampe",
        story:
          "„Der Mann mit dem Kunstrasen ist zuerst da. Der Mann für die Slit Tapes hat dafür Kuchen dabei.“",
        options: [
          {
            label: "Zweite Rampe mieten",
            effect: "−210 € · +8 Laune",
            reply: "Ute sichert die Rampe. Holger sichert den Kuchen.",
            impact: { cash: -210, mood: 8 },
          },
          {
            label: "Mit dem Stapler Platz schaffen",
            effect: "Slitter 2 steht 35 min · +2 Laune",
            reply:
              "Der Kunstrasen ist weg. Der Stapler hat jetzt einen Vorgarten.",
            impact: { stop: [1, 3, 35], mood: 2 },
          },
        ],
      },
    ],
  },
];

const changeStories = [
  [
    "„Die Messer liegen bereit. Die Checkliste auch. Beides in derselben Halle. Ich würde das als historischen Moment bezeichnen.“",
    "Der 13er-Schlüssel steckt im Klemmbrett.",
    "Zwei Leute rüsten parallel. Einer davon ist tatsächlich Holger.",
  ],
  [
    "„Dennis hat eine Stoppuhr mitgebracht. Er sagt, die Rüstzeit zählt ab dem ersten Aufschlag. Wo genau soll ich hinhauen?“",
    "Dennis zählt laut mit. Bei 40 ruft er Einstand.",
    "Das Doppel hat die Messer im Satz gewechselt.",
  ],
  [
    "„Die Zeitung will ein Vorher-nachher-Foto vom Rüsten. Ich hab zweimal dasselbe Bild geschickt. Die Maschine steht ja beide Male.“",
    "Die Zeitung druckt beide Fotos. Suchbild der Woche.",
    "Das Rüstteam war schneller als der Autofokus.",
  ],
  [
    "„Der Chef hat alle Wege auf dem Boden markiert. Sehr übersichtlich. Die Werkzeugkiste steht jetzt im gegnerischen Feld.“",
    "Holger holt den Werkzeugwagen. Fußfehler.",
    "Das Team spielt sich die Werkzeuge direkt zu.",
  ],
  [
    "„Letzter Rüsttag. Ich hab meinen Spind schon mal leer gemacht. Keine Sorge, ich brauchte den Platz für den Kuchen.“",
    "Der 13er-Schlüssel ist wieder weg. Holger schaut im Kuchen nach.",
    "Holger ruft Bestzeit. Ute ruft Kuchenzeit.",
  ],
];
export function setupCall(day: number): Call {
  const [story, slow, quick] = changeStories[day];
  return {
    name: "Holger · Rüstteam",
    title: "Das letzte Tape ist durch",
    story,
    options: [
      {
        label: "Standardwechsel",
        effect: "48 min je Loswechsel · keine Extrakosten",
        reply: slow,
        impact: {},
      },
      {
        label: "SMED-Team dazuholen",
        effect: "22 min je Wechsel · einmalig −180 € heute",
        reply: quick,
        impact: { cash: -180 },
      },
    ],
  };
}
