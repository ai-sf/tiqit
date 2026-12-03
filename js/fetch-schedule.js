// js/fetch-schedule.js
// Scarica il calendario pubblico (ICS) e genera _data/schedule.yml con il programma.
// Nessuna API key, nessun account: serve solo che il calendario sia pubblico.

const fs = require('fs');
const yaml = require('js-yaml');
const ical = require('node-ical');

const CALENDAR_ID = 'a516aaf9216e2ea85d45323f63ba5f1342d6d8a93ddb531d23fd029679b1a6a4@group.calendar.google.com';
// TIQIT 2026 -v
// const CALENDAR_ID = '3a83af40c4870a8a6da701b9e1275cebb96b68dbf4aa98960493053a70bffb6f@group.calendar.google.com'; 


// Se preferisci usare un altro link ICS (es. quello segreto), non scriverlo qui: `ICS_URL=... node js/fetch-schedule.js`
const ICS_URL = process.env.ICS_URL || `https://calendar.google.com/calendar/ical/${encodeURIComponent(CALENDAR_ID)}/public/basic.ics`;
const DATA_FILE = '_data/schedule.yml';   // file generato: contiene solo il programma (il testo introduttivo sta in programme_intro.yml, a mano)

const TZ = 'Europe/Rome';          // orari sempre in ora italiana, qualunque sia il fuso del computer
const WEEK_FROM = '2027-02-07';    // domenica
const WEEK_TO = '2027-02-13';      // sabato
// const WEEK_FROM = '2026-02-22';    // domenica
// const WEEK_TO = '2026-02-28';      // sabato

// Tag delle location note -> pulsante verso /facilities/#tag (adatta i tag alle tue card)
const LOCATION_TAGS = [
    [/iqoqi/i, 'iqoqi'],
    [/\bfbk\b|fondazione/i, 'fbk'],
    [/povo/i, 'physunitn'],
    [/microgate/i, 'microgate'],
    [/youth hostel innsbruck|hostel innsbruck|jugendherberge innsbruck/i, 'hostel_innsbruck'],
    [/ostello.*trento|hostel.*trento|trento.*(ostello|hostel)/i, 'hosteltrento'],
];

// Classificazione in base al titolo: la PRIMA regola che combacia vince, quindi l'ordine conta.
// Esempio: "Lunch and PhD presentations" è un talk perché 'talk' viene prima di 'meal'.
const KINDS = [
    ['social', /ceremony|welcome|reception|party|social|excursion|visit|tour|aperitivo/i],
    ['talk',   /lecture|talk|seminar|lab|tutorial|plenary|colloquium|presentation|poster|session|workshop|discussion/i],
    ['break',  /coffee|\bbreak\b/i],
    ['meal',   /breakfast|lunch|dinner|wake up|colazione|pranzo|cena/i],
];

const fmt = (d, opts, locale = 'en-GB') => new Intl.DateTimeFormat(locale, { timeZone: TZ, ...opts }).format(d);
const isoDay = d => fmt(d, {}, 'en-CA'); // YYYY-MM-DD
const hhmm = d => fmt(d, { hour: '2-digit', minute: '2-digit', hour12: false });

function kindOf(summary, description) {
    for (const [kind, re] of KINDS) if (re.test(summary)) return kind;
    return description ? 'talk' : 'other';
}

// Formati accettati nel campo "Luogo" del calendario:
//   "IQOQI - Schrödingersaal"                      -> nome (+ stanza dopo " - ")
//   "Piazza Duomo | https://maps.app.goo.gl/xxx"   -> nome + link a Google Maps
//   "https://maps.app.goo.gl/xxx"                  -> solo link (il pulsante dirà "Open in Maps")
function parseLocation(raw) {
    if (!raw) return null;
    let text = raw.trim();
    let url = null;
    const m = text.match(/https?:\/\/\S+/);
    if (m) {
        url = m[0];
        text = text.replace(url, '').replace(/^[\s|,;]+|[\s|,;]+$/g, '');
    }
    if (!text) return { name: null, room: null, tag: '', url };
    // separo "Sede - Stanza" solo se il trattino è circondato da spazi (così "Bozen-Bolzano" resta intero)
    const [name, room] = text.split(/\s+[-–]\s+/, 2).map(s => s.trim());
    const tag = (LOCATION_TAGS.find(([re]) => re.test(text)) || [, ''])[1];
    const loc = { name, room: room || null, tag };
    if (url) loc.url = url;
    return loc;
}

function cleanDescription(html) {
    if (!html) return null;
    return html
        .replace(/<b>\s*<br\s*\/?>\s*<\/b>/gi, '')   // residui dell'editor di Google Calendar
        .replace(/(<br\s*\/?>\s*){2,}/gi, '<br>')
        .replace(/^(\s*<br\s*\/?>)+|(<br\s*\/?>\s*)+$/gi, '')
        .trim() || null;
}

function weekDays() {
    const days = [];
    for (let d = new Date(`${WEEK_FROM}T12:00:00Z`); isoDay(d) <= WEEK_TO; d.setUTCDate(d.getUTCDate() + 1)) {
        days.push({
            day: fmt(d, { weekday: 'long' }),
            short: fmt(d, { weekday: 'short' }),
            num: fmt(d, { day: 'numeric' }),
            month: fmt(d, { month: 'long' }),
            date: fmt(d, { day: '2-digit', month: '2-digit', year: 'numeric' }),
            iso: isoDay(d),
            activity: [],
        });
    }
    return days;
}

async function main() {
    const raw = await ical.async.fromURL(ICS_URL);
    const days = weekDays();
    const byIso = Object.fromEntries(days.map(d => [d.iso, d]));

    Object.values(raw)
        .filter(e => e.type === 'VEVENT' && e.start && e.status !== 'CANCELLED')
        .sort((a, b) => a.start - b.start)
        .forEach(e => {
            const day = byIso[isoDay(e.start)];
            if (!day) return; // fuori dalla settimana dell'evento
            const allDay = e.datetype === 'date';
            const description = cleanDescription(e.description);
            const summary = (e.summary || '').trim();
            day.activity.push({
                hour: allDay ? 'All day' : hhmm(e.start),
                end_hour: !allDay && e.end ? hhmm(e.end) : null,
                start: e.start.toISOString(),
                end: e.end ? e.end.toISOString() : e.start.toISOString(),
                name: summary,
                kind: kindOf(summary, description),
                description,
                location: parseLocation(e.location),
            });
        });

    const data = {
        last_update: fmt(new Date(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
        schedule: days,
    };
    fs.writeFileSync(DATA_FILE, '# File generato da js/fetch-schedule.js: non modificare a mano\n' + yaml.dump(data, { lineWidth: -1 }));
    console.log(`Schedule updated: ${days.reduce((n, d) => n + d.activity.length, 0)} events.`);
}

main().catch(err => {
    console.error('Could not refresh the schedule:', err.message);
    process.exit(1); // il file generato resta com'era
});
