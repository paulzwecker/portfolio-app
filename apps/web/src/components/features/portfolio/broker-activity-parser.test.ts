import { describe, expect, it } from "vitest";
import { parseBrokerActivity } from "./broker-activity-parser";

describe("single broker confirmation", () => {
  it("extracts a labeled EUR deposit from a synthetic OCR receipt", () => {
    const draft = parseBrokerActivity(`Cash deposit
Broker: Fictional Broker
Account name: Fictional Account
Booking date: 2026-11-30
Reference: DEMO-4851
Amount: 125.40 EUR
Balance: 2,165.40 EUR`);
    expect(draft).toMatchObject({
      kind: "DEPOSIT",
      accountLabel: "Fictional Account",
      activityDate: "2026-11-30",
      sourceRecordId: "DEMO-4851",
      currency: "EUR",
      amount: "125.40",
      warnings: [],
    });
  });
  it.each(["Netto", "Gutschrift", "Auszahlung", "Auszahlungsbetrag"])(
    "keeps a labeled %s on a dividend separate from external cash",
    (label) => {
      expect(
        parseBrokerActivity(`Dividendengutschrift\n${label}\n12,34 EUR`),
      ).toMatchObject({
        kind: "DIVIDEND",
        amount: "12.34",
        currency: "EUR",
        grossCash: "",
        fees: "",
        taxes: "",
        multiple: false,
      });
    },
  );
  it("keeps all three dates and fractional trade components distinct", () => {
    const draft = parseBrokerActivity(`Wertpapierabrechnung Kauf
Depotname: Demo Depot
Wertpapier: Beispiel AG
Handelstag: 26.11.2026
Buchungstag: 30. November 2026
Valuta: 30.11.2026
Ordernummer: SHARED-ORDER
Ausführungsnummer: TEST-1002
Anzahl: 10,1254 Stück
Kurs: 125,00 EUR
Kurswert: 1.265,68 EUR
Fremdkostenpauschale: -1,00 EUR
Steuern: 0,00 EUR
Nettobelastung: −1.266,68 EUR`);
    expect(draft).toMatchObject({
      kind: "BUY",
      tradeDate: "2026-11-26",
      activityDate: "2026-11-30",
      settlementDate: "2026-11-30",
      sourceRecordId: "TEST-1002",
      securityHint: "Beispiel AG",
      currency: "EUR",
      quantity: "10.1254",
      netDirection: "DEBIT",
      grossCash: "1265.68",
      fees: "1.00",
      taxes: "0.00",
      amount: "1266.68",
      warnings: [],
    });
  });
  it("preserves observed gross, deductions and net dividends; missing fees stay unknown", () => {
    const draft = parseBrokerActivity(`Dividend payment
Record date: 03/04/2026
Payment date: November 30, 2026
Ticker: EXM
Gross dividend: USD 1,029.54
Withholding tax: USD -154.43
Net dividend: USD 875.11`);
    expect(draft).toMatchObject({
      kind: "DIVIDEND",
      activityDate: "2026-11-30",
      securityHint: "EXM",
      currency: "USD",
      grossCash: "1029.54",
      taxes: "154.43",
      fees: "",
      amount: "875.11",
    });
    expect(
      parseBrokerActivity("Dividende\nNettogutschrift: 15,28 €"),
    ).toMatchObject({ amount: "15.28", grossCash: "", taxes: "", fees: "" });
  });
  it.each([
    [
      "Sell\nTrade date: 11/30/2026\nSettlement date: 2026-12-02\nQuantity: 0.125\nGross proceeds: US$ 6.25",
      {
        kind: "SELL",
        tradeDate: "2026-11-30",
        settlementDate: "2026-12-02",
        activityDate: "",
        quantity: "0.125",
        grossCash: "6.25",
        currency: "USD",
      },
    ],
    [
      "Auszahlung\nBetrag: −1 500,00 EUR",
      { kind: "WITHDRAWAL", amount: "1500.00", currency: "EUR" },
    ],
    ["Steuerbelastung\nBetrag: 12,40 EUR", { kind: "TAX", amount: "12.40" }],
    ["Broker fee\nAmount: CHF 1’025.20", { kind: "FEE", amount: "1025.20" }],
    [
      "Cash deposit\nAmount\nEUR 100.00\nBooking date\n2026-02-28",
      { kind: "DEPOSIT", activityDate: "2026-02-28", amount: "100.00" },
    ],
  ])("reads a supported dated or itemized confirmation", (source, fields) => {
    expect(parseBrokerActivity(source as string)).toMatchObject(
      fields as object,
    );
  });
});

describe("unresolved or incompatible inputs", () => {
  it.each([
    "1.234 EUR",
    "1,234 EUR",
    "1,23,456 EUR",
    "(22.00 EUR)",
    "45O,21 EUR",
    "1O.99 EUR",
    "12 EUR to 14 EUR",
    "120.00 EUR + 1.00 fee",
  ])("does not guess digits or grouping from %s", (raw) => {
    const draft = parseBrokerActivity(`Deposit\nAmount: ${raw}`);
    expect(draft.amount).toBe("");
    expect(draft.warnings.length).toBeGreaterThan(0);
  });
  it("rejects ambiguous/invalid dates and non-booking dates", () => {
    for (const date of [
      "01/02/2026",
      "2026-02-29",
      "31.11.2026",
      "29 Nov",
      "yesterday",
    ]) {
      expect(
        parseBrokerActivity(`Deposit\nBooking date: ${date}`).activityDate,
      ).toBe("");
    }
    expect(
      parseBrokerActivity(
        "Dividend\nEx-date: 2026-11-28\nRecord date: 2026-11-29",
      ).activityDate,
    ).toBe("");
  });
  it("keeps net, last price, current balance and unlabeled list totals out of gross cash", () => {
    expect(
      parseBrokerActivity(
        "Buy\nAmount: EUR 99\nBalance: EUR 5,000\nTotal: EUR 99\nQuantity: 2\nPrice per share: EUR 49",
      ),
    ).toMatchObject({
      grossCash: "",
      fees: "",
      taxes: "",
      amount: "",

      currency: "",
    });
  });
  it.each([
    ["Sell\nNet cash: -1.02 EUR", "1.02", "DEBIT"],
    ["Sell\nNet cash: +1.02 EUR", "1.02", "CREDIT"],
    ["Sell\nNet cash: 1.02 EUR", "1.02", ""],
    ["Buy\nAmount debited: EUR 138.90", "138.90", "DEBIT"],
    ["Sell\nAmount credited: EUR 30", "30", "CREDIT"],
    ["Sell\nNet credit: -1.02 EUR", "", ""],
  ])(
    "retains an observed credit or debit independently from trade type",
    (body, amount, direction) => {
      expect(parseBrokerActivity(body)).toMatchObject({
        amount,
        netDirection: direction,
      });
    },
  );
  it("can see a repeated type descriptor and itemized fee, without using an order ID as a booking reference", () => {
    expect(
      parseBrokerActivity(
        "Buy\nSide: Buy\nFee\nUSD 2.00\nOrder reference: SHARED-ORDER",
      ),
    ).toMatchObject({
      kind: "BUY",
      multiple: false,
      fees: "2.00",
      sourceRecordId: "",
    });
  });
  it("does not confuse a separate component, missing charge or tax rate for the total tax", () => {
    const text = "Dividende\nQuellensteuer: 0,15 EUR\nKirchensteuer: 0,02 EUR";
    expect(parseBrokerActivity(text).taxes).toBe("");
    expect(parseBrokerActivity(text + "\nSteuern gesamt: 0,17 EUR").taxes).toBe(
      "0.17",
    );
    expect(parseBrokerActivity("Dividend\nWithholding tax: 15%").taxes).toBe(
      "",
    );
  });
  it("requires correction for mixed cash currencies, ambiguous dollars and contradictory cash direction", () => {
    expect(
      parseBrokerActivity(
        "Dividend\nGross dividend: 5.00 USD\nNet dividend: 3.92 EUR",
      ),
    ).toMatchObject({
      grossCash: "",
      amount: "3.92",
      currency: "EUR",
      taxes: "",
      fees: "",
    });
    expect(parseBrokerActivity("Dividend\nNet dividend: $ 9").currency).toBe(
      "",
    );
    expect(parseBrokerActivity("Deposit\nAmount: -100 EUR").amount).toBe("");
    expect(parseBrokerActivity("Withdrawal\nAmount: +100 EUR").amount).toBe("");
  });
  it.each([
    "Gross: 5 USD\nNet: EUR 3.92\nGutschrift: 4.20 USD",
    "Gross: USD 5.00\nNet: 3.92\nWithholding tax: 0.60 EUR",
    "Gross: 5 USD\nNet: 3.92\nExchange rate: 1.10",
    "Gross: 5 USD\nNet: 3.92 EUR\nSettlement currency: USD",
  ])("holds unresolved multi-currency dividends for source review", (body) => {
    expect(parseBrokerActivity(`Dividend\n${body}`)).toMatchObject({
      amount: "",
      currency: "",
      grossCash: "",
      fees: "",
      taxes: "",
    });
  });
  it("keeps the posted date and explicit account alias independent from other hints", () => {
    expect(
      parseBrokerActivity(
        "Dividende\nPayment date: 2026-11-27\nBooking date: 2026-11-30\nBroker: Fictional Broker",
      ),
    ).toMatchObject({ activityDate: "2026-11-30", accountLabel: "" });
    expect(
      parseBrokerActivity(
        "Buy\nPayable date: 2030-01-01\nTransaction date: 2026-11-30",
      ),
    ).toMatchObject({ activityDate: "", tradeDate: "" });
  });
  it("does not carry an account number into the account name", () => {
    expect(
      parseBrokerActivity(
        "Deposit\nAccount name: DE12 0000 0000 0000 0000 00\nReference: DEMO-1",
      ),
    ).toMatchObject({ accountLabel: "", sourceRecordId: "DEMO-1" });
  });
  it.each([
    "Kauf\nReference: A1\nVerkauf\nReference: A2",
    "Kauf\nGross: 10 EUR\nKauf\nGross: 20 EUR",
    "Transaktionsübersicht\nEinzahlung\nAmount: EUR 5000",
    "Buy\nGross: 5 EUR\nTax\nBooking date: 2026-11-30\nAmount: EUR 10",
    "Deposit\nBooking reference: A1\nBooking reference: A2",
  ])("declines to merge multiple rows or statements", (source) => {
    expect(parseBrokerActivity(source)).toMatchObject({
      multiple: true,
      kind: "",
      amount: "",
      grossCash: "",
    });
  });
  it.each([
    "Pending",
    "Storno",
    "Internal transfer",
    "Tax refund",
    "Wiederanlage",
  ])("flags incompatible status %s", (status) => {
    expect(
      parseBrokerActivity("BUY\n" + status + "\nGross: 999 EUR"),
    ).toMatchObject({ unsupported: true, kind: "", grossCash: "" });
  });
});

describe("broker trade settlement currency", () => {
  it("keeps explicitly booked EUR amounts while withholding gross and charges on other legs", () => {
    expect(
      parseBrokerActivity(`Buy
Booking date: 2026-12-01
Settlement currency: EUR
Trade price: USD 130.00
Quantity: 2
Gross amount: USD 260.00
Fees: EUR 1.50
Taxes: 0.00
Net debit: EUR 251.50
Exchange rate: 1.04`),
    ).toMatchObject({
      kind: "BUY",
      activityDate: "2026-12-01",
      quantity: "2",
      currency: "EUR",
      fees: "1.50",
      grossCash: "",
      taxes: "",
      amount: "251.50",
      netDirection: "DEBIT",
    });
  });
  it("never relabels an unqualified gross when the price and booked cash currencies differ", () => {
    expect(
      parseBrokerActivity(`Buy
Settlement currency: EUR
Price per share: USD 130.00
Gross amount: 260.00
Fees: EUR 1.50
Net debit: EUR 251.50`),
    ).toMatchObject({
      kind: "BUY",
      currency: "EUR",
      grossCash: "",
      fees: "1.50",
      amount: "251.50",
    });
  });
  it("requires manual cash fields when there is a conversion without a settlement currency", () => {
    expect(
      parseBrokerActivity(`Sell
Quantity: 2
Gross amount: 260.00
Fees: 1.50
Net credit: EUR 251.50
Exchange rate: 1.04`),
    ).toMatchObject({
      kind: "SELL",
      quantity: "2",
      currency: "",
      grossCash: "",
      fees: "",
      amount: "",
      netDirection: "",
    });
  });
});
