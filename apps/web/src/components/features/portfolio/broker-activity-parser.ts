// Recognition proposes editable values. The user selects the listing and the API
// validates accounting on approval. Never derive cash flows from price × quantity.
const activityHeadings = {
  BUY: /^(?:buy|bought|purchase|kauf|aktienkauf|wertpapierkauf|sparplanausführung)$/,
  SELL: /^(?:sell|sold|sale|verkauf|aktienverkauf|wertpapierverkauf)$/,
  DIVIDEND:
    /^(?:cash dividend|dividend(?: payment| credit)?|dividende(?:ngutschrift|nzahlung)?|ertragsgutschrift dividende)$/,
  DEPOSIT: /^(?:cash deposit|deposit|einzahlung|geldeinzahlung|bareinzahlung)$/,
  WITHDRAWAL:
    /^(?:cash withdrawal|withdrawal|auszahlung|geldauszahlung|barauszahlung)$/,
  FEE: /^(?:fee|broker fee|gebühr|gebührenbelastung)$/,
  TAX: /^(?:tax|tax payment|steuer|steuerbelastung)$/,
} as const;

export type BrokerActivityKind = "" | keyof typeof activityHeadings;

export type BrokerActivityDraft = {
  kind: BrokerActivityKind;
  accountLabel: string;
  sourceRecordId: string;
  activityDate: string;
  tradeDate: string;
  settlementDate: string;
  currency: string;
  amount: string;
  grossCash: string;
  fees: string;
  taxes: string;
  quantity: string;
  netDirection: "" | "CREDIT" | "DEBIT";
  securityHint: string;
  multiple: boolean;
  unsupported: boolean;
  warnings: string[];
};

// Match labels at a line boundary. Never fill a field from an unrelated number
// in prose, a fee percentage, account ending balance or estimated order value.
const labels = {
  account: /account (?:name|alias)|kontobezeichnung|kontoname|depotname/,
  reference:
    /(?:broker |transaction |booking |trade |execution )?reference(?: (?:number|no\.?))?|(?:transaction|booking|trade|execution) (?:id|number|no\.?)|(?:broker|transaktions|buchungs|abrechnungs)?referenz(?:nummer)?|(?:ausführungs|transaktions|abrechnungs|beleg)(?:nummer|-?nr\.?)|referenz-nr\.?/,
  booked:
    /(?:booking|booked|posted|posting) date|(?:booked|posted) on|buchungs(?:datum|tag)|gebucht am|gutschrift am/,
  paid: /payment date|paid on|zahltag|zahlungsdatum/,
  traded:
    /(?:trade|execution) date|executed on|handelstag|handelsdatum|schlusstag|ausführungsdatum/,
  settled:
    /settlement date|value date|valuta(?:datum)?|wertstellung(?:sdatum)?|abrechnungsvaluta/,
  currency:
    /settlement currency|account currency|currency|abrechnungswährung|kontowährung|währung/,
  simpleAmount:
    /(?:deposit|withdrawal|transaction|payment|booking) amount|(?:booked|deposited|withdrawn) amount|(?:einzahlungs|auszahlungs|buchungs|überweisungs)betrag|betrag|amount/,
  net: /net(?: cash)?(?: amount| proceeds| dividend| payment| credit| debit)?|(?:cash |amount )(?:credited|debited)|settlement amount|nettobetrag|nettogutschrift|nettobelastung|netto(?:ertrag|dividende)?|ausmachender betrag|abrechnungsbetrag/,
  credit:
    /net(?: cash)? credit|(?:cash |amount )credited|nettogutschrift|gutschriftsbetrag|gutschrift(?! am\b)|amount received/,
  debit: /net(?: cash)? debit|(?:cash |amount )debited|nettobelastung/,
  dividendCredit:
    /gutschriftsbetrag|gutschrift(?! am\b)|auszahlungsbetrag|auszahlung(?! am\b)|amount paid|amount received/,
  gross:
    /gross(?: cash| amount| consideration| proceeds| dividend| payment| value)?|trade value|kurswert|brutto(?:betrag|ertrag|dividende|kurswert)?/,
  totalFees: /total (?:fees|commission)|gesamtgebühren|gebühren gesamt/,
  fees: /fee(?:s)?|commission(?:s)?|gebühr(?:en)?|provision|fremdkosten(?:pauschale|zuschlag)?|order(?:provision|gebühr)/,
  totalTaxes:
    /total (?:tax|taxes|withholding)|steuern gesamt|gesamtsteuer(?:n)?|steuerabzug gesamt/,
  taxes:
    /withholding tax|tax withheld|withholding|tax(?:es)?|quellensteuer|steuern?|kapitalertragsteuer|solidaritätszuschlag|kirchensteuer/,
  qty: /quantity|shares|units|stück(?:zahl)?|anzahl(?: stücke)?/,
  ticker: /ticker(?: symbol)?|symbol|handelssymbol/,
  name: /security name|company name|instrument(?: name)?|wertpapier(?:name)?/,
  isin: /isin/,
};

function values(lines: string[], label: RegExp): string[] {
  const matchLabel = new RegExp(
    `^(?:${label.source})(?:\\s*[:=|]\\s*|\\s+|$)(.*)$`,
    "i",
  );
  return lines.flatMap((line, i) => {
    const match = matchLabel.exec(line);
    if (!match) return [];
    return [match[1].trim() || (lines[i + 1] ?? "")];
  });
}

function uniqueValue(candidates: string[]): string {
  const distinct = new Set(candidates);
  return distinct.size === 1 ? candidates[0] : "";
}

// Do not select a locale from the UI language or one date on a statement.
// A lone separator with three trailing digits can change the amount 1,000-fold.
function decimal(raw: string): string {
  let text = raw;
  if (/[ '’]/.test(text)) {
    if (!/^\d{1,3}(?:[ '’]\d{3})+(?:[.,]\d+)?$/.test(text)) return "";
    text = text.replace(/[ '’]/g, "");
  }
  if (text.includes(",") && text.includes(".")) {
    if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(text))
      text = text.replaceAll(".", "").replace(",", ".");
    else if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(text))
      text = text.replaceAll(",", "");
    else return "";
  } else if (/[.,]/.test(text)) {
    if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(text)) return "";
    if (/^\d{1,3}([.,])\d{3}(?:\1\d{3})+$/.test(text))
      text = text.replace(/[.,]/g, "");
    else text = text.replace(",", ".");
  }
  if (!/^\d{1,18}(?:\.\d{1,10})?$/.test(text)) return "";
  return text.replace(/^0+(?=\d)/, "");
}

const symbols: Record<string, string> = {
  "€": "EUR",
  US$: "USD",
  CA$: "CAD",
  C$: "CAD",
  A$: "AUD",
  AU$: "AUD",
};
const isoCurrency = new Set(Intl.supportedValuesOf("currency"));

function currencyCode(raw: string): string {
  const code = raw.toUpperCase();
  return symbols[code] ?? (isoCurrency.has(code) ? code : "");
}

type Money = { value: string; currency: string; sign: string; token: string };

function money(raw: string): Money | undefined {
  if (raw.length > 80) return;
  const units = "(?:US\\$|CA\\$|AU\\$|C\\$|A\\$|[A-Za-z]{3}|[€$£¥])";
  const match = new RegExp(
    `^([+-]?)\\s*(${units})?\\s*([+-]?)\\s*(\\d[\\d '’.,]*?)\\s*(${units})?$`,
    "i",
  ).exec(raw);
  if (!match || (match[2] && match[5]) || (match[1] && match[3])) return;
  const value = decimal(match[4]);
  const token = match[2] || match[5] || "";
  const currency = currencyCode(token);
  if (!value || (token && !currency && !/^[$£¥]$/.test(token))) return;
  return { value, currency, token, sign: match[1] || match[3] };
}

const months = [
  "jan januar january",
  "feb februar february",
  "mär märz maerz mar march",
  "apr april",
  "mai may",
  "jun juni june",
  "jul juli july",
  "aug august",
  "sep sept september",
  "okt oktober oct october",
  "nov november",
  "dez dezember dec december",
];

function isoDate(raw: string): string {
  const date = raw.toLowerCase().trim();
  let day: number;
  let month: number;
  let year: number;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const local = /^(\d{1,2})([./])(\d{1,2})\2(\d{4})$/.exec(date);
  const named = /^(\d{1,2})\.?\s+([a-zä]+)\.?\s+(\d{4})$/.exec(date);
  const american = /^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(date);
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (local) {
    day = Number(local[1]);
    month = Number(local[3]);
    year = Number(local[4]);
    if (local[2] === "/" && day !== month) {
      if (month <= 12 && day <= 12) return "";
      if (month > 12) [day, month] = [month, day];
    }
  } else if (named || american) {
    const parts = named ? [named[1], named[2], named[3]] : american!.slice(1);
    if (!named) [parts[0], parts[1]] = [parts[1], parts[0]];
    day = Number(parts[0]);
    month =
      months.findIndex((names) => names.split(" ").includes(parts[1])) + 1;
    year = Number(parts[2]);
  } else return "";
  const verified = new Date(Date.UTC(year, month - 1, day));
  if (
    verified.getUTCFullYear() !== year ||
    verified.getUTCMonth() !== month - 1 ||
    verified.getUTCDate() !== day
  )
    return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function kindFromHeading(line: string): BrokerActivityKind {
  const heading = line
    .toLowerCase()
    .replace(
      /^(?:transaction type|transaction|trade confirmation|securities settlement|side|type|transaktionstyp|art der transaktion|transaktionsart|wertpapier-?abrechnung|abrechnung|ausführung)(?:\s*[:|–-]\s*|\s+)/,
      "",
    )
    .trim();
  return (
    (Object.keys(activityHeadings) as (keyof typeof activityHeadings)[]).find(
      (kind) => activityHeadings[kind].test(heading),
    ) ?? ""
  );
}

export function parseBrokerActivity(text: string): BrokerActivityDraft {
  const lines = text
    .normalize("NFKC")
    .replace(/[−–]/g, "-")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const field = (label: RegExp) => values(lines, label);
  const headings = lines
    .map((line, index) => ({ kind: kindFromHeading(line), line, index }))
    .filter(({ kind }) => kind !== "");
  const hasDividend = headings.some(({ kind }) => kind === "DIVIDEND");
  const hasSecurityCash = headings.some(({ kind }) =>
    ["DIVIDEND", "SELL", "BUY"].includes(kind),
  );
  const activity = headings.filter(({ kind, line, index }) => {
    // Inside a security receipt, an itemized "Fee", "Tax" or dividend
    // "Auszahlung" followed by a bare amount is a field, not a second booking.
    if (!money(lines[index + 1] ?? "")) return true;
    if (hasDividend && /^auszahlung$/i.test(line)) return false;
    return !(hasSecurityCash && (kind === "FEE" || kind === "TAX"));
  });
  const kinds = new Set(activity.map(({ kind }) => kind));
  // One receipt often states its kind in both its heading and a Type/Side field.
  const labelledTypes = activity.filter(({ line }) =>
    /^(?:transaction type|side|type|transaktionstyp|art der transaktion|transaktionsart)(?:\s*[:|]\s*|\s+)/i.test(
      line,
    ),
  );
  const refs = field(labels.reference);
  const multiple =
    kinds.size > 1 ||
    labelledTypes.length > 1 ||
    activity.length - labelledTypes.length > 1 ||
    new Set(refs).size > 1 ||
    lines.some((line) =>
      /^(?:transaction history|account activity|transaktionsübersicht|umsatzübersicht|kontoumsätze)\s*$/i.test(
        line,
      ),
    );
  // These require different accounting or are not settled cash transactions.
  const unsupported = lines.some((line) =>
    /\b(?:pending|scheduled order|open order|order preview|indicative|cancelled|canceled|reversed|reversal|not executed|reinvest(?:ed|ment)|internal transfer|tax refund|stock dividend|interest payment|offene order|kostensimulation|noch nicht gebucht|vorgemerkt|storn(?:o|iert)|nicht ausgeführt|wiederanlage|umbuchung|steuererstattung|aktiendividende|zinsgutschrift)\b/i.test(
      line,
    ),
  );
  const warnings = new Set<string>();
  const draft: BrokerActivityDraft = {
    kind: "",
    accountLabel: "",
    sourceRecordId: "",
    activityDate: "",
    tradeDate: "",
    settlementDate: "",
    currency: "",
    amount: "",
    grossCash: "",
    fees: "",
    taxes: "",
    quantity: "",
    netDirection: "",
    securityHint: "",
    multiple,
    unsupported,
    warnings: [],
  };
  if (multiple || unsupported) {
    if (multiple)
      draft.warnings.push(
        "Choose one complete transaction confirmation at a time.",
      );
    if (unsupported)
      draft.warnings.push(
        "This document mentions an unsettled, reversed or unsupported activity.",
      );
    return draft;
  }
  draft.kind = activity[0]?.kind ?? "";
  const account = uniqueValue(field(labels.account));
  // Only an explicit account alias can distinguish multiple accounts at one broker.
  if (/^[\p{L}][\p{L} .&'-]{1,63}$/u.test(account))
    draft.accountLabel = account;
  const ref = uniqueValue(refs);
  if (/^[\w][\w./-]{0,95}$/.test(ref)) draft.sourceRecordId = ref;
  const dateValue = (label: RegExp) => {
    const raw = field(label);
    const date = isoDate(uniqueValue(raw));
    if (raw.length && !date)
      warnings.add("Check the date format against the screenshot.");
    return date;
  };
  draft.activityDate = dateValue(
    field(labels.booked).length ? labels.booked : labels.paid,
  );
  draft.tradeDate = dateValue(labels.traded);
  draft.settlementDate = dateValue(labels.settled);

  const currencies = new Set<string>();
  const explicitCurrency = field(labels.currency);
  explicitCurrency.forEach((value) =>
    currencies.add(currencyCode(value) || "?"),
  );
  const dividend = draft.kind === "DIVIDEND";
  const netAmounts = [
    ...new Set([
      ...field(labels.net),
      ...(dividend ? field(labels.dividendCredit) : []),
    ]),
  ];
  const netPayment = money(uniqueValue(netAmounts));
  const conversion = lines.some((line) =>
    /\b(?:exchange rate|currency conversion|wechselkurs|devisenkurs|umrechnungskurs)\b/i.test(
      line,
    ),
  );
  const cashValue = (
    candidates: string[],
    negativeAllowed: boolean,
    positiveAllowed = true,
  ) => {
    if (!candidates.length) return "";
    const observations = candidates.map(money);
    for (const observed of observations) {
      if (observed?.token) currencies.add(observed.currency || "?");
    }
    const item = observations.length === 1 && observations[0];
    if (
      !item ||
      (item.sign === "-" && !negativeAllowed) ||
      (item.sign === "+" && !positiveAllowed)
    ) {
      warnings.add(
        "Check amounts with unclear digits, signs or repeated charges.",
      );
      return "";
    }
    return item.value;
  };
  const cashOnly = ["DEPOSIT", "WITHDRAWAL", "FEE", "TAX"].includes(draft.kind);
  const debit = ["BUY", "WITHDRAWAL", "FEE", "TAX"].includes(draft.kind);
  if (cashOnly) {
    const simple = field(labels.simpleAmount);
    draft.amount = cashValue(
      simple.length ? simple : field(labels.net),
      debit,
      !debit,
    );
  } else if (draft.kind) {
    draft.amount = cashValue(netAmounts, !dividend);
    if (draft.amount && netPayment) {
      const credit =
        netPayment.sign === "+" ||
        field(labels.credit).some((value) => netAmounts.includes(value));
      const debit =
        netPayment.sign === "-" ||
        field(labels.debit).some((value) => netAmounts.includes(value));
      if (credit && debit) {
        draft.amount = "";
        warnings.add(
          "The net cash sign conflicts with its label. Check the amount and direction.",
        );
      } else if (credit) draft.netDirection = "CREDIT";
      else if (debit) draft.netDirection = "DEBIT";
    }
    draft.grossCash = cashValue(field(labels.gross), draft.kind === "BUY");
    const fees = field(labels.totalFees);
    const taxes = field(labels.totalTaxes);
    draft.fees = cashValue(
      fees.length ? fees : field(labels.fees),
      true,
      false,
    );
    draft.taxes = cashValue(
      taxes.length ? taxes : field(labels.taxes),
      true,
      false,
    );
    const quantities = field(labels.qty);
    draft.quantity = decimal(
      uniqueValue(quantities).replace(/\s+(?:shares|units|stück|stk\.?)$/i, ""),
    );
    if (quantities.length && !draft.quantity)
      warnings.add("Check the share quantity and its decimal separator.");
    draft.securityHint =
      uniqueValue(field(labels.ticker)) ||
      uniqueValue(field(labels.name)) ||
      uniqueValue(field(labels.isin));
  }
  const currencyConflict = currencies.size > 1 || currencies.has("?");
  const differentPriceCurrency = field(
    /(?:execution |trade |unit )?price(?: per share)?|preis(?: pro aktie)?|ausführungskurs|kurs/,
  )
    .map(money)
    .some((quote) => quote?.token && !currencies.has(quote.currency));
  if (
    (draft.kind === "BUY" || draft.kind === "SELL") &&
    (currencyConflict || conversion || differentPriceCurrency)
  ) {
    // When the page has two currency legs, only figures explicitly marked in
    // the broker's settlement currency can be combined. Never convert a quote.
    const settlement = currencyCode(
      uniqueValue(field(/settlement currency|abrechnungswährung/)),
    );
    const inSettlement = (candidates: string[], extracted: string) =>
      settlement &&
      candidates.length === 1 &&
      money(candidates[0])?.currency === settlement
        ? extracted
        : "";
    const fees = field(labels.totalFees);
    const taxes = field(labels.totalTaxes);
    draft.currency = settlement;
    draft.grossCash = inSettlement(field(labels.gross), draft.grossCash);
    draft.fees = inSettlement(
      fees.length ? fees : field(labels.fees),
      draft.fees,
    );
    draft.taxes = inSettlement(
      taxes.length ? taxes : field(labels.taxes),
      draft.taxes,
    );
    draft.amount = inSettlement(netAmounts, draft.amount);
    if (!draft.amount) draft.netDirection = "";
    warnings.add(
      "The receipt includes a currency conversion or conflicting currency labels. Check all amounts against the broker’s settlement currency.",
    );
  } else if (
    currencyConflict ||
    (dividend && (conversion || netAmounts.length > 1))
  ) {
    // A foreign gross dividend and its converted net deposit describe different
    // currency legs. Only the single explicitly denominated payment can stand alone.
    const retainNet =
      dividend &&
      draft.amount &&
      netPayment?.currency &&
      explicitCurrency.every(
        (value) => currencyCode(value) === netPayment.currency,
      );
    draft.grossCash = "";
    draft.fees = "";
    draft.taxes = "";
    if (retainNet) {
      draft.currency = netPayment.currency;
      warnings.add(
        "Only the net dividend is prefilled. Confirm any gross amount and deductions in the payment currency.",
      );
    } else {
      draft.amount = "";
      draft.netDirection = "";
      warnings.add(
        "Confirm the settlement currency and amounts. The screenshot contains conflicting or ambiguous currency information.",
      );
    }
  } else if (currencies.size === 1) {
    draft.currency = [...currencies][0];
  }
  draft.warnings = [...warnings];
  return draft;
}
