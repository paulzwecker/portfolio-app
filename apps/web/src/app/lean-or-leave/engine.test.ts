import { describe, it, expect } from "vitest";
import {
  action,
  advance,
  capacity,
  cold,
  current,
  deliveredAt,
  held,
  lotName,
  onTime,
  openCall,
  reserve,
  restore,
  serialize,
  start,
  success,
  type State,
} from "./engine";
import {
  area,
  base,
  kg,
  lanes,
  qualifies,
  slot,
  validate,
  week,
} from "./parameters";
import { calls } from "./story";

function finish(before: State) {
  let s = before;
  while (s.time < week) {
    s = advance(s, week);
    if (openCall(s)) s = action(s, "answer", 0);
  }
  return s;
}
describe("Prepreg factory", () => {
  it("validates the editable scenario and computes the correct coating mass and tape count", () => {
    expect(validate(base)).toBe("");
    expect(validate({ ...base, thaw: 40, life: 30 })).toBeTruthy();
    expect(validate({ ...base, deep: base.clean })).toBeTruthy();
    expect(validate({ ...base, transportMin: 92 })).toBeTruthy();
    expect(kg(base.products[0], 0)).toBe(40);
    expect(area(base.products[0])).toBe(500);
    expect(lanes(base.products[0])).toBe(155);
    expect(qualifies(base.products[1], 2)).toBe(false);
    expect(action(start(), "pin", 2, 1)).toEqual(start());
  });
  it("keeps running through three shifts with full lot traceability, no double allocation and a single coater per resin lot", () => {
    let s = start(base, 1);
    for (let i = 0; i < 21; i++) {
      s = advance(s, slot);
      expect(current(s).filter(cold).length + reserve(s)).toBeLessThanOrEqual(
        capacity(s),
      );
      const busy = s.machines.flatMap((m) => m.job?.input ?? []);
      expect(new Set(busy).size).toBe(busy.length);
      for (const m of s.machines)
        if (m.job)
          expect(qualifies(s.cfg.products[m.job.product], m.id)).toBe(true);
    }
    expect(s.time).toBe(week);
    expect(s.chart.every((a) => a.length === 336)).toBe(true);
    expect(s.machines.some((m) => m.cleaning > 0)).toBe(true);
    expect(s.machines.every((m) => m.done > 0)).toBe(true);
    for (const l of s.lots.filter((a) => a.created > 0)) {
      const parents = l.parents.map((id) => s.lots[id]);
      expect(parents.every((p) => p.product === l.product)).toBe(true);
      if (l.stage === 1) expect([2, 3]).toContain(parents[0].line);
      if (l.stage === 2) expect(parents.map((p) => p.side)).toEqual([0, 1]);
      if (l.stage === 3) {
        expect(l.qty).toBe(lanes(base.products[l.product]));
        if (l.place === "shipped") expect(held(s, l, true)).toBe(false);
      }
    }
    for (const [i, n] of s.shipping.entries())
      expect(n).toBeLessThanOrEqual(s.cfg.products[i].count);
  });
  it("charges thaw and transit to outlife but pauses in the freezer, even across a shift", () => {
    let s = action(
      start({ ...base, transportMin: 60, transportMax: 60 }, 1),
      "storage",
      2,
    );
    s = advance(s, 480);
    expect(s.lots[0].life).toBe(6000);
    s = action(s, "stock", 0, 0);
    s = advance(s, 1080);
    expect(s.lots[0]).toMatchObject({ place: "transport", life: 4920 });
    s = advance(s, 60);
    expect(s.lots[0]).toMatchObject({ place: "ready", life: 4860 });
  });
  it("supports an empty factory and enforces the minimum cold dwell before manual thaw", () => {
    const cfg = {
      ...base,
      opening: [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
      coldWait: 2,
      transportMin: 60,
      transportMax: 60,
      failure: 0,
      suspect: 0,
      defect: 0,
    };
    expect(
      validate({
        ...cfg,
        freezer: 2,
        opening: [
          [3, 0, 0],
          [0, 0, 0],
          [0, 0, 0],
        ],
      }),
    ).toBeTruthy();
    let s = action(start(cfg, 1), "storage", 2);
    expect(s.lots).toHaveLength(0);
    s = advance(s, 420);
    expect(s.lots[0]).toMatchObject({
      place: "freezing",
      life: 6000,
      created: 420,
    });
    s = advance(s, 60);
    expect(s.lots[0]).toMatchObject({ place: "cold", life: 5940, until: 600 });
    expect(action(s, "stock", 0, 0)).toBe(s);
    s = action(advance(s, 120), "stock", 0, 0);
    expect(s.lots[0]).toMatchObject({ place: "thaw", life: 5940, until: 1680 });
  });
  it("uses the shortest parent outlife and quarantines derivatives on a late lab finding", () => {
    let s = start({ ...base, failure: 0, defect: 0, suspect: 0 }, 1);
    s.lots[1].life = 800;
    s.lots[2].life = 1100;
    s.lots[1].qa = "open";
    s.lots[1].test = 200;
    s.lab.push(1);
    s = advance(s, 80);
    const tape = s.lots.find((l) => l.parents.includes(1))!;
    expect(tape.life).toBe(720);
    expect(held(s, tape)).toBe(false);
    expect(held(s, tape, true)).toBe(true);
    s.cfg.defect = 100;
    s.lots[1].test = 1;
    s = advance(s, 1);
    expect(s.lots[1].qa).toBe("rework");
    expect(held(s, s.lots[tape.id])).toBe(true);
    expect(s.lots[tape.id].place).not.toBe("shipped");
  });
  it("releases a stalled machine on expiry and never ships expired material", () => {
    const s = start(base, 1);
    s.lots[1].life = 5;
    const after = advance(s, 60);
    expect(after.lots[1].place).toBe("scrap");
    expect(after.lots.some((l) => l.parents.includes(1))).toBe(false);
    expect(after.machines.every((m) => !m.job?.input.includes(1))).toBe(true);
  });
  it("keeps the fixed week reproducible, restores interrupts and gives a winnable baseline", () => {
    const s = advance(start(base, 2), week);
    expect(s.time).toBe(calls[0].time);
    expect(advance(s, week)).toEqual(s);
    expect(restore(serialize(s))).toEqual(s);
    const end = finish(s);
    expect(end.decisions).toHaveLength(calls.length);
    expect(onTime(end)).toBe(3);
    expect(deliveredAt(end, 0)).toBeLessThanOrEqual(60 * base.products[0].due);
    expect(success(end)).toBe(true);
    expect(restore(serialize(end))).toEqual(end);
  }, 20000);
  it("prioritizes waiting samples without interrupting active lab tests", () => {
    const s = advance(
      start(
        { ...base, labStaff: 1, labTime: [600, 600, 600, 600], failure: 0 },
        1,
      ),
      110,
    );
    const [active, next, other] = s.lab;
    expect(other).toBeDefined();
    const priority = action(s, "lab", other);
    expect(priority.lab.slice(0, 3)).toEqual([active, other, next]);
    expect(action(priority, "lab", active)).toBe(priority);
    expect(restore(serialize(priority))).toEqual(priority);
  });
  it("cleans before the next roll and models preparation, resin change and qualified help", () => {
    const s = start({ ...base, discipline: 100 }, 1);
    const slitter = 6;
    s.machines[slitter].last = 0;
    const short = advance(s, 1).machines[slitter];
    expect(short.job?.required).toBe(base.clean[3]);
    s.machines[slitter].last = 1;
    const deep = advance(s, 1).machines[slitter];
    expect(deep.job?.required).toBe(base.deep[3]);
    s.discipline = 0;
    const extra = advance(s, 1).machines[slitter];
    expect(extra.job?.required).toBe(base.deep[3] + base.external[3]);
    const alone = advance(action(s, "assist", slitter, 0), 1).machines[slitter];
    expect(extra.staff).toBeGreaterThan(alone.staff);
    expect(extra.job!.clean).toBeLessThan(alone.job!.clean);
  });
  it("lets a different set of radio choices change the deadline outcome", () => {
    let s = start(base, 2);
    for (const call of calls) {
      s = advance(s, week);
      expect(s.time).toBe(call.time);
      s = action(s, "answer", 1);
    }
    const late = advance(s, week);
    expect(success(late)).toBe(false);
    expect(onTime(late)).toBeLessThan(3);
  });
  it("replays existing v1 decisions with English events and unchanged lot IDs", () => {
    const saved = JSON.stringify({
      cfg: base,
      mode: 0,
      time: 84,
      history: [{ time: 84, type: "answer", id: 0, value: 0 }],
    });
    const s = restore(saved)!;
    expect(s.log[0].text).toBe("Holger calls the silence his acoustic set.");
    expect(s.machines[6].stop).toBe(26);
    expect(lotName(s.lots[0])).toBe("H001");
    expect(JSON.parse(serialize(s))).toEqual(JSON.parse(saved));
  });
  it("rejects malformed or forged decisions", () => {
    for (const raw of [
      null,
      "{",
      "null",
      JSON.stringify({ cfg: base, mode: 0, time: 500, history: [] }),
      JSON.stringify({
        cfg: base,
        mode: 0,
        time: 0,
        history: [{ time: 0, type: "answer", id: 0, value: 0 }],
      }),
    ])
      expect(restore(raw)).toBeNull();
  });
});
