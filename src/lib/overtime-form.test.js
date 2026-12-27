import { describe, expect, it } from "vitest";
import { OVER_120_MINUTES, formKindOf, isOvertimeFormText, overtimeFormFound, parseOvertimeForm, parseOvertimeFormLines, parseRadioAnswers, readOvertimeForm } from "./overtime-form";

const FORM = (ot, client, back) => `
automatiquement vos détails, tels que le nom et l'adresse de courriel, sauf si vous le fournissez vous-même.
* Obligatoire
1. Prénom Nom
Exemple
2. Entreprise *
Messier Connexion
3. Numéro du OT-XXXXXX *
${ot}
4. Combien de minute chez le client *
${client}
5. Combien de minute retour à l'entrepôt si applicable sinon inscrire 0 *
${back}`;

describe("reading the overtime request form from the OCR text", () => {
  it("reads the OT, the minutes at the client and the return minutes", () => {
    expect(parseOvertimeForm(FORM("OT-208637", "40", "60"))).toEqual({ ot: "208637", clientMinutes: 40, returnMinutes: 60 });
  });

  it("keeps a real 0 for the return and the OT as written", () => {
    expect(parseOvertimeForm(FORM("OT-000001", "60", "0"))).toEqual({ ot: "000001", clientMinutes: 60, returnMinutes: 0 });
  });

  it("never takes the question's own « OT-XXXXXX » or its « inscrire 0 » for an answer", () => {
    const empty = parseOvertimeForm("3. Numéro du OT-XXXXXX *\n4. Combien de minute chez le client *\n5. Combien de minute retour à l'entrepôt si applicable sinon inscrire 0 *\n");
    expect(empty).toEqual({ ot: null, clientMinutes: null, returnMinutes: null });
    expect(overtimeFormFound(empty)).toBe(false);
  });

  it("does not read the next question's number as an empty answer", () => {
    const parsed = parseOvertimeForm("4. Combien de minute chez le client *\n5. Combien de minute retour à l'entrepôt si applicable sinon inscrire 0 *\n20");
    expect(parsed.clientMinutes).toBeNull();
    expect(parsed.returnMinutes).toBe(20);
  });

  it("never reads the date answered further down the form as the return minutes", () => {
    const parsed = parseOvertimeForm("4. Combien de minute chez le client *\n90\n5. Combien de minute retour à l'entrepôt si applicable sinon inscrire 0 *\ndate *\n2026-11-19");
    expect(parsed.clientMinutes).toBe(90);
    expect(parsed.returnMinutes).toBeNull();
    expect(parseOvertimeForm("Combien de minute chez le client\n2026-11-19").clientMinutes).toBeNull();
  });

  it("copes with accents lost by the OCR and a space instead of the dash", () => {
    const parsed = parseOvertimeForm("Numero du OT 209210 *\nCombien de minute chez le client\n45\nCombien de minute retour a l'entrepot si applicable sinon inscrire 0\n15");
    expect(parsed).toEqual({ ot: "209210", clientMinutes: 45, returnMinutes: 15 });
  });

  it("finds nothing in an SMS screenshot or an empty text", () => {
    expect(overtimeFormFound(parseOvertimeForm("Temps supplémentaire approuvé 30 min"))).toBe(false);
    expect(overtimeFormFound(parseOvertimeForm(""))).toBe(false);
    expect(overtimeFormFound(parseOvertimeForm(null))).toBe(false);
  });
});

// 2026-11-18: a work order sent as the overtime proof was called conforming because its header carries an OT number.
const WORK_ORDER = `OT-198909
Soutien et suivis Bilan
Statut de la réservation *
Terminé
Heure de début *
2026-11-18
11:22
Heure de fin *
2026-11-18
15:00
Durée * 3,63 heures
Heure d'arrivée (info)
2026-11-18 12:33
Déplacement`;

describe("is the picture the overtime form?", () => {
  it("recognises the form by its own questions", () => {
    expect(isOvertimeFormText(FORM("OT-208637", "40", "60"))).toBe(true);
    expect(isOvertimeFormText("Numero du OT 209210\nCombien de minute chez le client\n45")).toBe(true); // accents lost by the OCR
  });

  it("does not take a work order for the form, even though it carries an OT number", () => {
    expect(parseOvertimeForm(WORK_ORDER).ot).toBe("198909"); // what the old reader saw: an OT number, hence « conforming »
    expect(isOvertimeFormText(WORK_ORDER)).toBe(false);
  });

  it("needs at least two of the form's marks (one is not enough)", () => {
    expect(isOvertimeFormText("Combien de minute")).toBe(false);
    expect(isOvertimeFormText("")).toBe(false);
    expect(isOvertimeFormText(null)).toBe(false);
  });
});

describe("reading the answers by lines (position on the picture)", () => {
  // The phone screenshot of the form: 15 min of return, then the date answer 2026-11-19 further down.
  const LINES = [
    ["1. Prénom Nom", 10], ["Prénom Exemple", 40], ["2. Entreprise *", 90], ["Messier Connexion", 120],
    ["3. Numéro du OT-XXXXXX *", 170], ["OT-202765", 200], ["4. Combien de minute chez le client *", 250], ["90", 280],
    ["5. Combien de minute retour à l'entrepôt si", 330], ["applicable sinon inscrire 0 *", 355], ["15", 400],
    ["6. date *", 450], ["2026-11-19", 480],
  ].map(([text, top]) => ({ text, top, left: 20 }));

  it("takes each answer from the line under its question", () => {
    expect(parseOvertimeFormLines(LINES)).toMatchObject({ ot: "202765", clientMinutes: 90, returnMinutes: 15 });
  });

  it("does not depend on the order the lines are listed in", () => {
    expect(parseOvertimeFormLines([...LINES].reverse())).toMatchObject({ ot: "202765", clientMinutes: 90, returnMinutes: 15 });
  });

  it("keeps a real 0 and reads nothing (not the date) when the return box is empty", () => {
    const zero = LINES.map((line) => (line.text === "15" ? { ...line, text: "0" } : line));
    expect(parseOvertimeFormLines(zero).returnMinutes).toBe(0);
    const empty = LINES.filter((line) => line.text !== "15");
    const parsed = parseOvertimeFormLines(empty);
    expect(parsed.returnMinutes).toBeNull();
    expect(parsed.located.back).toBe(true);
  });

  it("trusts the line reading over the text when the question is located, and falls back to the text otherwise", () => {
    // The plain text gives the wrong order (the date first): the lines still win.
    const text = "4. Combien de minute chez le client *\n5. Combien de minute retour à l'entrepôt si applicable sinon inscrire 0 *\n2026-11-19\n90\n15";
    expect(readOvertimeForm({ text, lines: LINES })).toEqual({ ot: "202765", clientMinutes: 90, returnMinutes: 15 });
    expect(readOvertimeForm({ text: FORM("OT-208637", "40", "60"), lines: [] })).toEqual({ ot: "208637", clientMinutes: 40, returnMinutes: 60 });
  });
});

// ── The form of November 2026 (« Confirmation de surtemps »): multiple choice, selected circle found on the picture ─────────────
describe("new form: selected circle → minutes", () => {
  const CHOICES = ["0", "15", "30", "45", "60", "75", "90", "105", "120", "+ de 120 minutes"];
  // Lines as OCR.space returns them for the screenshot of question 2 (pixel positions of a 1080 × 2340 picture).
  const question2 = [
    { text: "Confirmation de surtemps - D...", top: 120, height: 40 },
    { text: "2. Durée réelle du temps supplémentaire", top: 700, height: 52 },
    { text: "(Minutes) *", top: 770, height: 52 },
    { text: "60 minutes = 1h, 75 minutes =1h15, 90 minutes =", top: 900, height: 40 },
    ...CHOICES.map((text, i) => ({ text, top: 1000 + i * 148, height: 44 })),
  ];
  const question3 = [
    { text: "3. Durée du retour *", top: 160, height: 52 },
    ...CHOICES.map((text, i) => ({ text, top: 280 + i * 148, height: 44 })),
    { text: "4. Commentaire *", top: 1900, height: 52 },
  ];

  it("reads the choice written on the line of the selected circle (question 2: 30, question 3: 60)", () => {
    // « 30 » is the 3rd choice: centre 1000 + 2 × 148 + 22; « 60 » is the 5th choice: 280 + 4 × 148 + 22.
    expect(parseRadioAnswers(question2, [{ x: 80, y: 1000 + 2 * 148 + 22 }])).toMatchObject({ clientMinutes: 30, returnMinutes: null, located: { client: true, back: false } });
    expect(parseRadioAnswers(question3, [{ x: 80, y: 280 + 4 * 148 + 22 }])).toMatchObject({ clientMinutes: null, returnMinutes: 60, located: { client: false, back: true } });
  });

  it("reads « 0 » even when OCR lost the « 0 » line (dropped, or read as the letter O): the list is evenly spaced", () => {
    const centre = 280 + 22;
    const withoutZero = question3.filter((line) => line.text !== "0");
    expect(parseRadioAnswers(withoutZero, [{ x: 80, y: centre }]).returnMinutes).toBe(0);
    const letterO = question3.map((line) => (line.text === "0" ? { ...line, text: "O" } : line));
    expect(parseRadioAnswers(letterO, [{ x: 80, y: centre }]).returnMinutes).toBe(0);
    // the other answers still read the same, and a circle between two choices is still refused
    expect(parseRadioAnswers(withoutZero, [{ x: 80, y: 280 + 4 * 148 + 22 }]).returnMinutes).toBe(60);
    expect(parseRadioAnswers(withoutZero, [{ x: 80, y: centre + 74 }]).returnMinutes).toBeNull();
    // a lost line in the middle is put back as well
    const withoutThirty = question3.filter((line) => line.text !== "30");
    expect(parseRadioAnswers(withoutThirty, [{ x: 80, y: 280 + 2 * 148 + 22 }]).returnMinutes).toBe(30);
  });

  it("reads « 0 » and « + de 120 minutes » (stored as 121)", () => {
    expect(parseRadioAnswers(question3, [{ x: 80, y: 280 + 22 }]).returnMinutes).toBe(0);
    expect(parseRadioAnswers(question3, [{ x: 80, y: 280 + 9 * 148 + 22 }]).returnMinutes).toBe(OVER_120_MINUTES);
  });

  it("reads both questions of one long screenshot, each circle going to its own question", () => {
    const longShot = [...question2, ...question3.map((line) => ({ ...line, top: line.top + 2500 }))];
    const circles = [{ x: 80, y: 1000 + 3 * 148 + 22 }, { x: 80, y: 2500 + 280 + 1 * 148 + 22 }];
    expect(parseRadioAnswers(longShot, circles)).toMatchObject({ clientMinutes: 45, returnMinutes: 15 });
  });

  it("never guesses: no circle, two circles in one question, a circle off every line, or a missing heading give null", () => {
    expect(parseRadioAnswers(question2, []).clientMinutes).toBeNull();
    expect(parseRadioAnswers(question2, [{ x: 80, y: 1000 + 22 }, { x: 80, y: 1300 }]).clientMinutes).toBeNull();
    expect(parseRadioAnswers(question2, [{ x: 80, y: 1000 + 0.5 * 148 + 22 }]).clientMinutes).toBeNull();
    expect(parseRadioAnswers(question2.filter((line) => !/Durée réelle|minutes =/.test(line.text)), [{ x: 80, y: 1370 }]).located.client).toBe(false);
  });

  it("tolerates the empty circle read as a letter in front of a choice", () => {
    const noisy = question3.map((line) => (/^\d+$/.test(line.text) ? { ...line, text: `O ${line.text}` } : line));
    expect(parseRadioAnswers(noisy, [{ x: 80, y: 280 + 4 * 148 + 22 }]).returnMinutes).toBe(60);
  });

  it("readOvertimeForm uses the circles for the new form, leaves the OT to the work sheet, and still reads the old form by text", () => {
    expect(readOvertimeForm({ text: "", lines: question2, circles: [{ x: 80, y: 1318 }] })).toEqual({ ot: null, clientMinutes: 30, returnMinutes: null });
    expect(readOvertimeForm({ text: "3. Numéro du OT-XXXXXX\nOT-208637\n4. Combien de minute chez le client\n60", lines: [], circles: [] }).clientMinutes).toBe(60);
  });

  it("recognises the new form as the overtime form, and a text message as not being it", () => {
    expect(isOvertimeFormText("Confirmation de surtemps - D...\n2. Durée réelle du temps supplémentaire (Minutes) *\n0\n15")).toBe(true);
    expect(isOvertimeFormText("3. Durée du retour *\n0\n15\n4. Commentaire *")).toBe(false); // one mark only: refused rather than trusted
    expect(isOvertimeFormText("Demande de temps supplémentaire approuvé. Quand votre surtemps est complété remplissez se formulaire svp")).toBe(false);
  });
});

describe("new form: partial captures (no title, one question, half-hidden circle)", () => {
  const Q2_ONLY = "forms.cloud.microsoft\n1. Ordre de travail *\nOT-270185\n2. Durée réelle du temps supplémentaire (Minutes) *\n60 minutes = 1h, 75 minutes =1h15, 90 minutes =\n0\n15\n30\n45";
  const Q3_ONLY = "3. Durée du retour *\n0\n15\n30\n45\n60\n75\n90\n105\n120\n+ de 120 minutes\n4. Commentaire *\nBeaucoup de temps avec SALC";

  it("recognises a capture that shows only question 2 (no title) or only question 3 as the form, not as a wrong document", () => {
    expect(isOvertimeFormText(Q2_ONLY)).toBe(true);
    expect(isOvertimeFormText(Q3_ONLY)).toBe(true);
    expect(isOvertimeFormText("Ordre de travail OT-198909\nBilan\nTemps total 5 h")).toBe(false); // a work order is still refused
  });

  it("reads the OT of question 1 together with the ticked answer", () => {
    const lines = [
      { text: "1. Ordre de travail *", top: 230, height: 30 },
      { text: "OT-270185", top: 290, height: 30 },
      { text: "2. Durée réelle du temps supplémentaire", top: 380, height: 30 },
      { text: "(Minutes) *", top: 410, height: 30 },
      ...["0", "15", "30", "45", "60", "75", "90", "105"].map((text, i) => ({ text, top: 505 + i * 60, height: 24 })),
    ];
    const read = readOvertimeForm({ text: Q2_ONLY, lines, circles: [{ x: 150, y: 697 }] });
    expect(read).toEqual({ ot: "270185", clientMinutes: 45, returnMinutes: null });
  });

  it("takes a half-hidden circle (two possible centres) when both land on the same choice", () => {
    const lines = [
      { text: "2. Durée réelle du temps supplémentaire", top: 100, height: 30 },
      ...["0", "15", "30", "45", "60", "75", "90", "105", "120"].map((text, i) => ({ text, top: 200 + i * 60, height: 24 })),
    ];
    // « 120 » is the 9th choice: centre 200 + 8 × 60 + 12 = 692; the circle is cut by the bottom bar: two centres 8 px apart.
    expect(parseRadioAnswers(lines, [{ x: 140, y: 696, altY: 686 }]).clientMinutes).toBe(120);
    // two centres that land on two different choices: not guessed
    expect(parseRadioAnswers(lines, [{ x: 140, y: 692, altY: 632 }]).clientMinutes).toBeNull();
  });
});

describe("new form: heading scrolled out of the capture", () => {
  const CHOICES = ["0", "15", "30", "45", "60", "75", "90", "105", "120", "+ de 120 minutes"];
  const hint = [
    { text: "60 minutes = 1h, 75 minutes =1h15, 90", top: 10, height: 24 },
    { text: "minutes = 1h30, 105 minutes = 1h45, 120", top: 44, height: 24 },
    { text: "minutes = 2h", top: 78, height: 24 },
  ];

  it("question 2 told by the hint under it when its heading is not on the picture (105 ticked)", () => {
    const lines = [...hint, ...CHOICES.map((text, i) => ({ text, top: 150 + i * 68, height: 26 }))];
    expect(parseRadioAnswers(lines, [{ x: 150, y: 150 + 7 * 68 + 13 }])).toMatchObject({ clientMinutes: 105, returnMinutes: null, located: { client: true, back: false } });
  });

  it("question 3 told by the « Commentaire » under it when no heading and no question 2 are on the picture (15 ticked)", () => {
    const lines = [...CHOICES.map((text, i) => ({ text, top: 100 + i * 50, height: 22 })), { text: "4. Commentaire *", top: 700, height: 30 }];
    expect(parseRadioAnswers(lines, [{ x: 140, y: 100 + 50 + 11 }])).toMatchObject({ clientMinutes: null, returnMinutes: 15, located: { client: false, back: true } });
  });

  it("a list of numbers with neither a hint nor a Commentaire is not guessed", () => {
    const lines = CHOICES.map((text, i) => ({ text, top: 100 + i * 50, height: 22 }));
    expect(parseRadioAnswers(lines, [{ x: 140, y: 161 }])).toMatchObject({ clientMinutes: null, returnMinutes: null, located: { client: false, back: false } });
  });
});

describe("formKindOf: which picture is it", () => {
  it("tells the old form (« Temps réel de TS »), the new form, a Field Service page and anything else", () => {
    const old = "Temps réel de TS\nforms.cloud.microsoft\n1. Prénom Nom\n3. Numéro du OT-XXXXXX *\nOT-209555\n4. Combien de minute chez le client *\n60\n5. Combien de minute retour à l'entrepôt si applicable sinon inscrire 0 *\n30\n6. date *";
    const field = "OT-201318\nes et signature Soutien et suivis Bilan\nStatut de la réservation* Terminé\nHeure de début* 2026-11-23 13:30\nHeure de fin* 17:00\nDurée* 3,5 heures\nHeure d'arrivée (info)\nDéplacement Distance parcourue (miles)";
    const fresh = "forms.cloud.microsoft\n1. Ordre de travail *\nOT-270185\n2. Durée réelle du temps supplémentaire (Minutes) *\n60 minutes = 1h, 75 minutes =1h15";
    expect(formKindOf(old)).toBe("old");
    expect(formKindOf(fresh)).toBe("new");
    expect(formKindOf(field)).toBe("field");
    expect(isOvertimeFormText(field)).toBe(false);
    expect(formKindOf("Demande de temps supplémentaire approuvé. Quand votre surtemps est complété remplissez se formulaire svp")).toBeNull();
    expect(formKindOf("")).toBeNull();
  });

  it("reads the form of 27 November 2026: no OT question, question 2 now says « chez le client »", () => {
    const CH = ["0", "15", "30", "45", "60", "75", "90", "105", "120", "+ de 120 minutes"];
    // Question 2 screen: the title wraps on two lines and holds « chez le client », an old-form mark.
    const q2 = "forms.cloud.microsoft\n2. Durée réelle du temps supplémentaire\nchez le client (Minutes) *\n60 minutes = 1h, 75 minutes =1h15, 90 minutes =\n1h30, 105 minutes = 1h45, 120 minutes = 2h\n0\n15\n30\n45\n60\n75\n90\n105\n120\n+ de 120 minutes";
    const q3 = "forms.cloud.microsoft\n3. Durée du retour *\n0\n15\n30\n+ de 120 minutes\n4. Commentaire *\nEntrez votre réponse";
    expect(formKindOf(q2)).toBe("new"); // not mistaken for the old form because of « chez le client »
    expect(formKindOf(q3)).toBe("new");
    expect(isOvertimeFormText(q2)).toBe(true);
    const lines = [
      { text: "2. Durée réelle du temps supplémentaire", top: 700, height: 52 },
      { text: "chez le client (Minutes) *", top: 770, height: 52 },
      { text: "60 minutes = 1h, 75 minutes =1h15, 90 minutes =", top: 900, height: 40 },
      ...CH.map((text, i) => ({ text, top: 1000 + i * 148, height: 44 })),
    ];
    expect(parseRadioAnswers(lines, [{ x: 80, y: 1000 + 4 * 148 + 22 }])).toMatchObject({ clientMinutes: 60, located: { client: true } });
  });
});

// Real positions logged by the reader on 2026-11-28 (two captures of one iPhone form; numbers and choice texts only).
describe("parseRadioAnswers: browser toolbar icons are not selected circles (V2.4.349)", () => {
  const line = (text, top, height) => ({ text, top, left: 90, height });
  it("question 2 whose block runs to the bottom of the picture: the circle on the « 15 » line wins over the toolbar icons", () => {
    const lines = [
      line("40", 46, 22), line("2. Durée réelle du temps supplémentaire ", 393, 40),
      line("• 15", 682, 39), line("• 30", 775, 38), line("O 45", 867, 38), line("• 60", 959, 38), line("O 75", 1051, 38),
      line("• 90", 1143, 38), line("105", 1244, 20), line("120", 1336, 15),
    ];
    const circles = [{ x: 168, y: 59 }, { x: 50, y: 701 }, { x: 99, y: 1403 }, { x: 232, y: 1409 }]; // wifi icon, the radio, two toolbar icons
    expect(parseRadioAnswers(lines, circles)).toMatchObject({ clientMinutes: 15, returnMinutes: null, located: { client: true } });
  });

  it("two circles on choice lines stay ambiguous (never guessed)", () => {
    const lines = [line("2. Durée réelle du temps supplémentaire ", 393, 40), line("• 15", 682, 39), line("• 30", 775, 38), line("O 45", 867, 38), line("• 60", 959, 38)];
    expect(parseRadioAnswers(lines, [{ x: 50, y: 701 }, { x: 50, y: 794 }]).clientMinutes).toBeNull();
  });

  it("question 3 whose « 0 » line was not read: the circle is matched on the put-back line, as before", () => {
    const lines = [
      line("40", 44, 24), line("3. Durée du retour *", 147, 40), line("•15", 310, 38), line(") 30", 408, 27), line("）45", 499, 28),
      line(") 60", 592, 29), line("• 75", 679, 37), line("→ 90", 773, 35), line("105", 872, 19), line("• 120", 955, 37), line("+ de 120 minutes", 1047, 37),
      line("4. Commentaire *", 1198, 40),
    ];
    const circles = [{ x: 168, y: 59 }, { x: 50, y: 237 }, { x: 99, y: 1403 }, { x: 232, y: 1409 }];
    expect(parseRadioAnswers(lines, circles)).toMatchObject({ returnMinutes: 0, located: { back: true } });
  });
});
