'use strict';
// Reinigungsprofile: Speicher, Erkennung, Abfolge, Sperren, Darstellung breit und schmal, Verwalten, Formular.
const test = require('node:test');
const assert = require('node:assert/strict');
const { neueUmgebung, hausAus, neueKarte, neueVerbindung, mikro } = require('./attrappe.js');
const { roh, dialogVon, sauger } = require('./hilfen.js');

const SCHLUESSEL = 'busch_vacuum_card.profiles.geraet_robo';
const STANDARD = { id: 'a', rev: 1, name: 'Standard', icon: 'mdi:robot-vacuum', cleaning_mode: 'Mopping after sweeping', suction_level: 'Turbo', wetness_level: 26, cleaning_route: 'Deep', cleangenius: 'Off', repeats: 1 };
const SAUGEN = { id: 'b', rev: 1, name: 'Nur saugen', icon: 'mdi:vacuum', cleaning_mode: 'Sweeping', suction_level: 'Quiet', cleaning_route: 'Standard', cleangenius: 'Off', repeats: 2 };
const WISCHEN = { id: 'c', rev: 1, name: 'Nur wischen', icon: 'mdi:water-outline', cleaning_mode: 'Mopping', wetness_level: 16, cleaning_route: 'Standard', cleangenius: 'Off', repeats: 1 };
const GENIUS = { id: 'd', rev: 1, name: 'Genius', icon: 'mdi:creation-outline', cleangenius: 'Deep cleaning', repeats: 1 };
const stand = (...profile) => ({ version: 1, profiles: roh(profile) });
const GAST = { id: 'gast', name: 'Gast', is_admin: false, is_owner: false };

/** Karte mit Speicher; `breite` 1280 = Kacheln, 390 = Zeile. */
async function karte({ wert = stand(STANDARD, SAUGEN, WISCHEN), breite = 1280, fixture = 'voll', verbindung = neueVerbindung(wert), attribute, zustand, config, ...rest } = {}) {
  const u = neueUmgebung(), beobachter = [];
  u.kontext.ResizeObserver = class { constructor(fn) { this.fn = fn; this.ziele = []; beobachter.push(this); } observe(el) { this.ziele.push(el); } disconnect() {} };
  const haus = hausAus(fixture, { verbindung, ...rest });
  if (attribute || zustand) haus.setze(sauger(haus, attribute, zustand));
  const k = neueKarte(u, haus, config);
  const groesse = (b) => { for (const o of beobachter) if (o.ziele.includes(k)) o.fn([{ target: k, contentRect: { width: b, height: 800 } }]); };
  groesse(breite);
  await mikro();
  const t = { u, haus, k, v: verbindung, groesse };
  t.$ = (s) => k.shadowRoot.querySelector(s);
  t.$$ = (s) => k.shadowRoot.querySelectorAll(s);
  t.aktion = (n) => t.$('[data-action="' + n + '"]');
  t.kachel = (id) => t.$('[data-profile="' + id + '"]');
  t.namen = () => t.$$('.profile-name').map((n) => n.textContent);
  t.aktiv = () => t.$$('.profile').filter((n) => n.getAttribute('aria-pressed') === 'true').map((n) => n.getAttribute('data-profile'));
  t.dialog = () => dialogVon(u);
  t.d = (n) => t.dialog().shadowRoot.querySelector('[data-action="' + n + '"]');
  t.d$$ = (s) => t.dialog().shadowRoot.querySelectorAll(s);
  t.sicht = () => (t.dialog() ? t.dialog().shadowRoot.querySelector('.sheet').getAttribute('data-view') : null);
  t.feld = (key) => { const z = t.dialog().shadowRoot.querySelector('[data-setting="room-' + key + '"]'); return z && z.querySelector('select'); };
  t.waehle = (key, wert) => { const f = t.feld(key); assert.ok(f, 'Feld ' + key); f.value = wert; f.dispatchEvent(u.neuesEreignis('change')); };
  t.name = (text) => { const f = t.dialog().shadowRoot.querySelector('[data-field="profile_name"]'); f.value = text; f.dispatchEvent(u.neuesEreignis('input')); };
  t.melde = (attr, z) => { haus.setze(sauger(haus, attr, z)); k.hass = haus.hass(); };
  t.rufe = () => haus.rufe.map((r) => (r.data.key !== undefined ? r.data.key + '=' + r.data.value : r.service));
  t.zurueck = async () => { u.zurueck(); u.uhr.vor(1); await mikro(); };
  return t;
}

/** Nachgestellter Roboter: nimmt Werte an und meldet sie; `lehnt[key]` = Grund, `stumm` = Schlüssel ohne Rückmeldung. */
function roboter(t, { lehnt = {}, stumm = [] } = {}) {
  const offen = { gleichzeitig: 0, hoechst: 0 };
  t.haus.antwort = async (_d, _s, data) => {
    offen.hoechst = Math.max(offen.hoechst, ++offen.gleichzeitig);
    await mikro();
    offen.gleichzeitig--;
    if (lehnt[data.key]) throw new Error(lehnt[data.key]);
    if (!stumm.includes(data.key)) t.melde({ [data.key]: data.value });
  };
  return offen;
}
const ruhe = async () => { for (let i = 0; i < 30; i++) await mikro(); };

// ── Speicher ───────────────────────────────────────────────────────────────

test('Profile Z2: leerer Speicher → vier Startprofile, Standard aus den gemeldeten Werten, genau einmal geschrieben', async () => {
  const t = await karte({ wert: null });
  await ruhe();
  assert.deepEqual(t.namen(), ['Standard', 'Nur wischen', 'Nur saugen', 'Spotreinigung']);
  assert.equal(t.v.befehle.filter((b) => b.type === 'frontend/set_system_data').length, 1);
  assert.equal(t.v.befehle.find((b) => b.type === 'frontend/set_system_data').key, SCHLUESSEL);
  const p = t.v.wert.profiles;
  assert.equal(t.v.wert.version, 1);
  const nur = (x) => { const { id, rev, name, icon, ...w } = x; return w; };
  assert.deepEqual(nur(p[0]), { cleaning_mode: 'Mopping after sweeping', suction_level: 'Turbo', wetness_level: 26, cleaning_route: 'Deep', cleangenius: 'Off', repeats: 1 });
  assert.deepEqual(nur(p[1]), { cleaning_mode: 'Mopping', wetness_level: 16, cleaning_route: 'Standard', cleangenius: 'Off', repeats: 1 });
  assert.deepEqual(nur(p[2]), { cleaning_mode: 'Sweeping', suction_level: 'Turbo', cleaning_route: 'Standard', cleangenius: 'Off', repeats: 1 });
  assert.deepEqual(nur(p[3]), { cleaning_mode: 'Sweeping and mopping', suction_level: 'Turbo', wetness_level: 27, cleaning_route: 'Standard', cleangenius: 'Off', repeats: 2 });
  assert.equal(t.haus.rufe.length, 0, 'der Roboter wird nicht verstellt');
});

test('Profile Z2: alle gelöscht ([]) bleibt leer, auch nach neuem Laden', async () => {
  const t = await karte({ wert: stand() });
  await ruhe();
  assert.deepEqual(t.namen(), []);
  assert.match(t.$('.profiles').textContent, /Noch keine Profile/);
  assert.equal(t.v.befehle.some((b) => b.type === 'frontend/set_system_data'), false);
});

test('Profile Z2: Roboter reinigt oder ist nicht erreichbar → keine erfundenen Startprofile, erst später anlegen', async () => {
  for (const [attribute, zustand] of [[{ started: true }, 'cleaning'], [{}, 'unavailable']]) {
    const t = await karte({ wert: null, attribute, zustand });
    await ruhe();
    assert.equal(t.v.wert, null, zustand);
    assert.deepEqual(t.namen(), []);
    assert.match(t.$('.profiles').textContent, /angelegt, sobald/, zustand);
    t.melde({ started: false, suction_level: 'Strong' }, 'docked');
    await ruhe();
    assert.equal(t.v.wert.profiles[0].suction_level, 'Strong', 'jetzige Werte');
  }
});

test('Profile Z6: ohne Adminrechte Startprofile sehen, nichts schreiben, keine Bearbeitung', async () => {
  const t = await karte({ wert: null, user: GAST });
  await ruhe();
  assert.equal(t.namen().length, 4);
  assert.equal(t.v.befehle.some((b) => b.type !== 'frontend/subscribe_system_data'), false);
  assert.equal(t.aktion('profile-manage'), null);
  const leer = await karte({ wert: stand(), user: GAST });
  assert.equal(leer.aktion('profile-create'), null);
  assert.match(leer.$('.profiles').textContent, /Admin/);
});

test('Profile Z6: Änderung eines anderen Geräts erscheint ohne Neuladen; Abo endet mit der Karte und beginnt beim Einhängen neu', async () => {
  const t = await karte();
  assert.deepEqual([...t.v.abos].map((a) => a.key), [SCHLUESSEL]);
  t.v.fremd(stand(SAUGEN));
  assert.deepEqual(t.namen(), ['Nur saugen']);
  t.k.remove();
  await mikro();
  assert.equal(t.v.abos.size, 0, 'abgemeldet');
  t.u.body.appendChild(t.k);
  await mikro();
  assert.equal(t.v.abos.size, 1, 'genau ein neues Abo');
});

test('Profile Z6: neue Verbindung oder andere Entität → altes Abo weg, neues da', async () => {
  const t = await karte();
  const neu = neueVerbindung(stand(WISCHEN));
  t.haus.verbindung = neu;
  t.k.hass = t.haus.hass();
  await mikro();
  assert.equal(t.v.abos.size, 0);
  assert.equal(neu.abos.size, 1);
  assert.deepEqual(t.namen(), ['Nur wischen']);
  t.haus.entities = Object.assign({}, t.haus.entities, { 'vacuum.zwei': { entity_id: 'vacuum.zwei', device_id: 'geraet_zwei', platform: 'dreame_vacuum' } });
  t.haus.setze({ 'vacuum.zwei': Object.assign({}, t.haus.states['vacuum.robo'], { entity_id: 'vacuum.zwei' }) });
  t.k.setConfig({ type: 'custom:busch-vacuum-card', entity: 'vacuum.zwei' });
  t.k.hass = t.haus.hass();
  await mikro();
  assert.deepEqual([...neu.abos].map((a) => a.key), ['busch_vacuum_card.profiles.geraet_zwei']);
});

test('Profile (Wächter): Karte weg, bevor das Abo beantwortet ist → es wird trotzdem abgemeldet', async () => {
  const v = neueVerbindung(stand(STANDARD));
  const u = neueUmgebung(), k = neueKarte(u, hausAus('voll', { verbindung: v }));
  k.remove();
  await ruhe();
  assert.equal(v.abos.size, 0);
});

test('Profile: zwei Karten derselben Entität haben je ihr Abo, eine geht, die andere folgt weiter', async () => {
  const t = await karte();
  const zwei = neueKarte(t.u, t.haus);
  await mikro();
  assert.equal(t.v.abos.size, 2);
  t.k.remove();
  await mikro();
  assert.equal(t.v.abos.size, 1);
  t.v.fremd(stand(GENIUS));
  assert.equal(zwei.shadowRoot.querySelector('.current-row') !== null, true);
});

test('Profile: unlesbare Daten oder höhere Version → Fehlerzustand, nie überschrieben', async () => {
  for (const wert of [{ version: 2, profiles: [] }, { version: 1 }, 'kaputt', { version: 1, profiles: [{ id: 'a' }] }, { version: 1, profiles: [STANDARD, STANDARD] }]) {
    const t = await karte({ wert: roh(wert) });
    await ruhe();
    assert.match(t.$('.profiles').textContent, /Profile nicht geladen/, JSON.stringify(wert).slice(0, 40));
    assert.deepEqual(t.v.wert, wert);
    assert.equal(t.aktion('profile-manage'), null);
  }
});

test('Profile (Wächter): altes Home Assistant (unknown_command) und keine Verbindung → kein Profilblock, Einstellungen bleiben', async () => {
  const v = neueVerbindung();
  v.fehler['frontend/subscribe_system_data'] = { code: 'unknown_command', message: 'Unknown command.' };
  for (const verbindung of [v, null]) {
    const t = await karte({ verbindung });
    await ruhe();
    assert.equal(t.$('.profiles'), null);
    assert.ok(t.aktion('clean-settings'));
  }
  const klein = await karte({ fixture: 'minimal' });
  assert.equal(klein.$('.profiles'), null, 'Sauger ohne Reinigungsmodus');
});

test('Profile: Ladefehler nennt sich und lädt auf Tipp neu', async () => {
  const v = neueVerbindung(stand(STANDARD));
  v.fehler['frontend/subscribe_system_data'] = { code: 3, message: 'Connection lost' };
  const t = await karte({ verbindung: v });
  assert.match(t.$('.profiles').textContent, /Profile nicht geladen/);
  delete v.fehler['frontend/subscribe_system_data'];
  t.aktion('profile-reload').click();
  await ruhe();
  assert.deepEqual(t.namen(), ['Standard']);
});

test('Profile Z6: Schreiben liest vorher frisch, behält fremde Änderungen und unbekannte Felder', async () => {
  const wert = Object.assign(stand(Object.assign({ neu: 7 }, STANDARD), SAUGEN), { spaeter: true });
  const t = await karte({ wert });
  t.aktion('profile-manage').click();
  t.d('edit:a').click();
  t.name('Alltag');
  t.v.wert.profiles.push(roh(WISCHEN)); // anderes Gerät, ohne Meldung
  t.d('save').click();
  await ruhe();
  assert.deepEqual(t.v.wert.profiles.map((p) => p.name), ['Alltag', 'Nur saugen', 'Nur wischen']);
  assert.equal(t.v.wert.profiles[0].neu, 7);
  assert.equal(t.v.wert.profiles[0].rev, 2);
  assert.equal(t.v.wert.spaeter, true);
  assert.equal(t.haus.rufe.length, 0, 'Bearbeiten verstellt den Roboter nicht');
});

test('Profile Z6: Speichern scheitert → Grund im Formular, Eingaben bleiben', async () => {
  const t = await karte();
  t.v.fehler['frontend/set_system_data'] = { code: 'unauthorized', message: 'Unauthorized' };
  t.aktion('profile-manage').click();
  t.d('edit:a').click();
  t.name('Alltag');
  t.d('save').click();
  await ruhe();
  assert.equal(t.sicht(), 'profile-edit');
  assert.match(t.dialog().shadowRoot.textContent, /Unauthorized/);
  assert.equal(t.dialog().shadowRoot.querySelector('[data-field="profile_name"]').value, 'Alltag');
});

test('Profile Z6: zwischenzeitlich geändert oder gelöscht → fragen statt überschreiben', async () => {
  for (const fall of ['geaendert', 'geloescht']) {
    const t = await karte();
    t.aktion('profile-manage').click();
    t.d('edit:a').click();
    t.name('Alltag');
    if (fall === 'geaendert') Object.assign(t.v.wert.profiles[0], { rev: 2, name: 'Fremd' });
    else t.v.wert.profiles.shift();
    t.d('save').click();
    await ruhe();
    assert.equal(t.sicht(), 'profile-conflict', fall);
    assert.equal(t.v.wert.profiles.some((p) => p.name === 'Alltag'), false);
    t.d('confirm').click();
    await ruhe();
    assert.equal(t.v.wert.profiles.filter((p) => p.name === 'Alltag').length, 1, fall);
  }
});

// ── Erkennung ──────────────────────────────────────────────────────────────

test('Profile Z4: das passende Profil ist markiert, bei Abweichung keines', async () => {
  const t = await karte();
  assert.deepEqual(t.aktiv(), ['a']);
  t.melde({ suction_level: 'Quiet' });
  assert.deepEqual(t.aktiv(), []);
  assert.match(t.$('.profiles').textContent, /Eigene Werte/);
  // Saugen: die Feuchte ist dort ohne Wirkung und zählt nicht.
  t.melde({ cleaning_mode: 'Sweeping', cleaning_route: 'Standard', wetness_level: 3 });
  assert.deepEqual(t.aktiv(), ['b']);
});

test('Profile Z4: CleanGenius zählt nur mit seiner Stufe, Durchgänge zählen nicht', async () => {
  const t = await karte({ wert: stand(STANDARD, GENIUS) });
  t.k.repeats = 3; t.k.update();
  assert.deepEqual(t.aktiv(), ['a']);
  t.melde({ cleangenius: 'Deep cleaning' });
  assert.deepEqual(t.aktiv(), ['d']);
  t.melde({ cleangenius: 'Routine cleaning' });
  assert.deepEqual(t.aktiv(), []);
});

test('Profile Z4: gleiche Werte in zwei Profilen → das erste, nach Tipp das getippte', async () => {
  const t = await karte({ wert: stand(STANDARD, Object.assign({}, STANDARD, { id: 'z', name: 'Zwilling' })), attribute: { max_suction_power: true } });
  assert.deepEqual(t.aktiv(), ['a']);
  t.kachel('z').click();
  assert.deepEqual(t.aktiv(), ['z']);
  assert.equal(t.haus.rufe.length, 0, 'nichts abzuweichen, nichts gesendet');
});

// ── Anwenden ───────────────────────────────────────────────────────────────

test('Profile Z3: Tipp stellt nur Abweichendes nacheinander ein (Modus, Route, Saugstufe) und startet nichts', async () => {
  const t = await karte();
  const offen = roboter(t);
  t.kachel('b').click();
  await ruhe();
  assert.deepEqual(t.rufe(), ['cleaning_mode=Sweeping', 'cleaning_route=Standard', 'suction_level=Quiet']);
  assert.ok(t.haus.rufe.every((r) => r.domain === 'dreame_vacuum' && r.service === 'vacuum_set_property'));
  assert.equal(offen.hoechst, 1, 'nie zwei Werte gleichzeitig');
  assert.deepEqual(t.aktiv(), ['b']);
  assert.equal(t.k.repeats, 2, 'Durchgänge nur in der Karte');
  assert.equal(t.$('.profile-error'), null);
});

test('Profile Z3: wartet je Wert auf die Meldung des Roboters, nicht nur auf die Antwort', async () => {
  const t = await karte();
  t.haus.antwort = async () => {};
  t.kachel('b').click();
  await ruhe();
  assert.deepEqual(t.rufe(), ['cleaning_mode=Sweeping']);
  assert.match(t.$('.profiles').textContent, /Wird eingestellt: Modus \(1 von 3\)/);
  assert.equal(t.kachel('b').getAttribute('aria-busy'), 'true');
  assert.deepEqual(t.aktiv(), []);
  // Der Moduswechsel setzt die Route selbst auf Standard: der Schritt entfällt.
  t.melde({ cleaning_mode: 'Sweeping', cleaning_route: 'Standard' });
  await ruhe();
  assert.deepEqual(t.rufe(), ['cleaning_mode=Sweeping', 'suction_level=Quiet']);
  assert.match(t.$('.profiles').textContent, /Saugstufe \(2 von 2\)/);
});

test('Profile Z3: CleanGenius aus zuerst; Profil mit CleanGenius setzt nur diesen Wert', async () => {
  const t = await karte({ wert: stand(SAUGEN, GENIUS), attribute: { cleangenius: 'Routine cleaning', cleaning_route_list: [] } });
  t.haus.antwort = async (_d, _s, data) => {
    t.melde(data.key === 'cleangenius' ? { cleangenius: data.value, cleaning_route_list: ['Quick', 'Standard'] } : { [data.key]: data.value });
  };
  t.kachel('b').click();
  await ruhe();
  assert.deepEqual(t.rufe(), ['cleangenius=Off', 'cleaning_mode=Sweeping', 'cleaning_route=Standard', 'suction_level=Quiet']);
  t.haus.rufe.length = 0;
  t.kachel('d').click();
  await ruhe();
  assert.deepEqual(t.rufe(), ['cleangenius=Deep cleaning']);
});

test('Profile Z3: Route wartet, bis die Routenliste sie enthält; bleibt sie aus, geht es mit Grund weiter', async () => {
  const t = await karte({ attribute: { cleaning_mode: 'Sweeping', cleaning_route: 'Standard', cleaning_route_list: ['Quick', 'Standard'], suction_level: 'Quiet' } });
  t.haus.antwort = async (_d, _s, data) => { t.melde({ [data.key]: data.value }); };
  t.kachel('a').click();
  await ruhe();
  assert.deepEqual(t.rufe(), ['cleaning_mode=Mopping after sweeping'], 'Route noch nicht gesendet');
  t.melde({ cleaning_route_list: ['Quick', 'Standard', 'Intensive', 'Deep'] });
  await ruhe();
  assert.deepEqual(t.rufe().slice(1), ['cleaning_route=Deep', 'suction_level=Turbo', 'max_suction_power=1']);

  const nie = await karte({ attribute: { cleaning_mode: 'Sweeping', cleaning_route: 'Standard', cleaning_route_list: ['Quick', 'Standard'], suction_level: 'Quiet' } });
  nie.haus.antwort = async (_d, _s, data) => { nie.melde({ [data.key]: data.value }); };
  nie.kachel('a').click();
  await ruhe();
  nie.u.uhr.vor(6000);
  await ruhe();
  assert.deepEqual(nie.rufe(), ['cleaning_mode=Mopping after sweeping', 'suction_level=Turbo', 'max_suction_power=1'], 'Rest gesetzt, Route nie gesendet');
  assert.match(nie.$('.profile-error').textContent, /Route „Gründlich“ abgelehnt/);
});

test('Profile Z3: abgelehnte Saugstufe → Wert, Grund und Gesetztes genannt; Erneut versuchen sendet nur den Rest', async () => {
  const t = await karte();
  const lehnt = { suction_level: 'derzeit nicht verfügbar' };
  roboter(t, { lehnt });
  t.kachel('b').click();
  await ruhe();
  const fehler = t.$('.profile-error');
  assert.equal(fehler.getAttribute('role'), 'alert');
  assert.match(fehler.textContent, /„Nur saugen“ ist nicht vollständig eingestellt\./);
  assert.match(fehler.textContent, /Saugstufe „Leise“ abgelehnt: derzeit nicht verfügbar\. Modus und Route sind gesetzt\./);
  assert.deepEqual(t.aktiv(), []);
  delete lehnt.suction_level;
  t.haus.rufe.length = 0;
  t.aktion('profile-retry').click();
  await ruhe();
  assert.deepEqual(t.rufe(), ['suction_level=Quiet']);
  assert.equal(t.$('.profile-error'), null);
  assert.deepEqual(t.aktiv(), ['b']);
});

test('Profile Z3: „Erneut versuchen“ verschwindet, der Tastaturfokus bleibt im Profilbereich (breit Kachel, schmal Zeile)', async () => {
  for (const [breite, ziel] of [[1280, (t) => t.kachel('b')], [390, (t) => t.aktion('profile-row')]]) {
    const t = await karte({ breite }), lehnt = { suction_level: 'derzeit nicht verfügbar.' };
    roboter(t, { lehnt });
    t.k.profiles.apply('b');
    await ruhe();
    delete lehnt.suction_level;
    t.aktion('profile-retry').focus();
    t.aktion('profile-retry').click();
    await ruhe();
    assert.ok(t.k.shadowRoot.activeElement === ziel(t), String(breite));
  }
});

test('Profile Z3: abgelehnter Modus bricht ab; ein stummer Roboter gilt als nicht bestätigt', async () => {
  const t = await karte();
  roboter(t, { lehnt: { cleaning_mode: 'Wischpads fehlen' } });
  t.kachel('b').click();
  await ruhe();
  assert.deepEqual(t.rufe(), ['cleaning_mode=Sweeping'], 'keine weiteren Werte');
  assert.match(t.$('.profile-error').textContent, /Modus „Saugen“ abgelehnt: Wischpads fehlen/);
  assert.equal(t.k.repeats, 1, 'Durchgänge bleiben');
  const s = await karte();
  roboter(s, { stumm: ['suction_level'] });
  s.kachel('b').click();
  await ruhe();
  s.u.uhr.vor(6000);
  await ruhe();
  assert.match(s.$('.profile-error').textContent, /Saugstufe „Leise“ nicht bestätigt/);
});

test('Profile Z3/Z7: beginnt während der Abfolge eine Reinigung, endet sie; kein weiterer Wert geht hinaus', async () => {
  const t = await karte();
  t.haus.antwort = async () => {};
  t.kachel('b').click();
  await ruhe();
  t.melde({ cleaning_mode: 'Sweeping', started: true }, 'cleaning');
  await ruhe();
  t.u.uhr.vor(20000);
  await ruhe();
  assert.deepEqual(t.rufe(), ['cleaning_mode=Sweeping']);
  assert.match(t.$('.profile-error').textContent, /Reinigung hat begonnen/);
});

test('Profile Z7: während der Abfolge sind Profile, Einstellungen und Start gesperrt; Doppeltipp sendet einmal', async () => {
  const t = await karte();
  t.haus.antwort = async () => {};
  t.kachel('b').click();
  t.kachel('b').click();
  t.kachel('c').click();
  await ruhe();
  assert.equal(t.rufe().length, 1);
  assert.equal(t.kachel('a').disabled, true);
  assert.equal(t.aktion('clean-settings').disabled, true);
  assert.equal(t.aktion('start').disabled, true);
  assert.equal(t.aktion('start').getAttribute('aria-describedby'), 'profile-status');
  assert.ok(t.$('#profile-status'));
});

test('Profile: Karte während der Abfolge ausgehängt → es folgt kein weiterer Wert', async () => {
  const t = await karte();
  t.haus.antwort = async () => {};
  t.kachel('b').click();
  await ruhe();
  t.k.remove();
  t.haus.setze(sauger(t.haus, { cleaning_mode: 'Sweeping' }));
  t.u.body.appendChild(t.k);
  t.k.hass = t.haus.hass();
  await ruhe();
  assert.equal(t.rufe().length, 1);
  assert.equal(t.kachel('a').disabled, false);
});

// ── Max. Saugleistung bei Turbo ────────────────────────────────────────────

const TURBO = Object.assign({}, SAUGEN, { id: 't', name: 'Turbo saugen', suction_level: 'Turbo' });
const SAUGT = { cleaning_mode: 'Sweeping', cleaning_route: 'Standard' };
/** Wie die Integration: jedes Setzen der Saugstufe schaltet max_suction_power aus. */
function roboterMitMax(t, lehnt = {}) {
  t.haus.antwort = async (_d, _s, data) => {
    if (lehnt[data.key]) throw new Error(lehnt[data.key]);
    t.melde(data.key === 'suction_level' ? { suction_level: data.value, max_suction_power: false } : { [data.key]: data.value });
  };
}
const kannOhne = (t, ...weg) => t.haus.states['vacuum.robo'].attributes.capabilities.filter((c) => !weg.includes(c));

test('Profile Z9.Ka: Turbo schaltet Max. Saugleistung nach der Stufe ein, eine laufende vorher aus; Richtiges bleibt unberührt', async () => {
  for (const [attribute, soll] of [
    [{ suction_level: 'Quiet', max_suction_power: false }, ['suction_level=Turbo', 'max_suction_power=1']],
    [{ suction_level: 'Quiet', max_suction_power: true }, ['max_suction_power=0', 'suction_level=Turbo', 'max_suction_power=1']],
    [{ suction_level: 'Turbo', max_suction_power: false }, ['max_suction_power=1']],
    [{ suction_level: 'Turbo', max_suction_power: true }, []],
  ]) {
    const t = await karte({ wert: stand(TURBO), attribute: { ...SAUGT, ...attribute } });
    roboterMitMax(t);
    t.kachel('t').click();
    await ruhe();
    assert.deepEqual(t.rufe(), soll);
    assert.deepEqual(t.aktiv(), ['t']);
    assert.equal(t.$('.profile-error'), null);
  }
});

test('Profile Z9.Kb: andere Stufe endet mit Max. Saugleistung aus, vor der Stufe geschaltet', async () => {
  for (const [stufe, soll] of [['Turbo', ['max_suction_power=0', 'suction_level=Quiet']], ['Quiet', ['max_suction_power=0']]]) {
    const t = await karte({ attribute: { ...SAUGT, suction_level: stufe, max_suction_power: true } });
    roboterMitMax(t);
    assert.deepEqual(t.aktiv(), [], 'mit Max. Saugleistung gilt die leise Stufe nicht');
    t.kachel('b').click();
    await ruhe();
    assert.deepEqual(t.rufe(), soll);
    assert.deepEqual(t.aktiv(), ['b']);
    assert.equal(t.haus.states['vacuum.robo'].attributes.max_suction_power, stufe === 'Turbo' ? false : 0);
  }
});

test('Profile Z9.Kc: ohne Schalter, beim Wischen, mit CleanGenius und in Modi ohne Max. Saugleistung kein Aufruf', async () => {
  const kein = (t) => assert.equal(t.rufe().some((r) => r.startsWith('max_suction_power')), false, t.rufe().join());
  const ohne = await karte({ wert: stand(TURBO), attribute: { ...SAUGT, suction_level: 'Quiet', max_suction_power: undefined } });
  delete ohne.haus.states['switch.robo_max_suction_power'];
  roboter(ohne);
  ohne.kachel('t').click();
  await ruhe();
  assert.deepEqual(ohne.rufe(), ['suction_level=Turbo']);
  assert.deepEqual(ohne.aktiv(), ['t']);

  const t = await karte({ wert: stand(WISCHEN, GENIUS), attribute: { max_suction_power: true } });
  roboterMitMax(t);
  for (const id of ['c', 'd']) {
    t.kachel(id).click();
    await ruhe();
    assert.deepEqual(t.aktiv(), [id]);
  }
  kein(t);

  // types.py#L2036: beim gleichzeitigen Wischen nie, beim Wischen danach nur mit der erweiterten Fähigkeit.
  for (const [modus, weg] of [['Sweeping and mopping', []], ['Mopping after sweeping', ['max_suction_power_extended']]]) {
    const m = await karte({ wert: stand(Object.assign({}, STANDARD, { cleaning_mode: modus })), attribute: { suction_level: 'Quiet' } });
    roboterMitMax(m);
    m.melde({ capabilities: kannOhne(m, ...weg) });
    m.kachel('a').click();
    await ruhe();
    assert.ok(m.rufe().includes('suction_level=Turbo'), modus);
    kein(m);
    assert.deepEqual(m.aktiv(), ['a'], modus);
  }
});

test('Profile Z9.Kc: gespeichert wird kein neues Feld', async () => {
  const t = await karte({ attribute: { ...SAUGT, max_suction_power: true } });
  t.aktion('profile-manage').click();
  t.d('create-current').click();
  t.name('Kopie');
  t.d('save').click();
  await ruhe();
  assert.equal(t.v.wert.profiles.at(-1).suction_level, 'Turbo');
  assert.equal(t.v.wert.profiles.some((p) => 'max_suction_power' in p), false);
});

test('Profile Z9.Ka: Turbo ohne Max. Saugleistung bleibt als aktiv erkannt; ein Tipp darauf schaltet sie auch schmal ein', async () => {
  const t = await karte({ breite: 390, wert: stand(TURBO), attribute: { ...SAUGT, max_suction_power: false } });
  roboterMitMax(t);
  assert.equal(t.$('.current-name').textContent, 'Turbo saugen');
  t.$('.current-row').click();
  t.d('pick:t').click();
  await t.zurueck();
  await ruhe();
  assert.deepEqual(t.rufe(), ['max_suction_power=1']);
});

test('Profile Z9.Ka: Fortschritt zählt den Schalter mit und nennt ihn', async () => {
  const t = await karte({ wert: stand(TURBO), attribute: { ...SAUGT, suction_level: 'Quiet', max_suction_power: true } });
  t.haus.antwort = async () => {};
  const schritt = () => t.$('#profile-status').textContent;
  t.kachel('t').click();
  await ruhe();
  assert.match(schritt(), /Max\. Saugleistung \(1 von 3\)/);
  t.melde({ max_suction_power: false });
  await ruhe();
  assert.match(schritt(), /Saugstufe \(2 von 3\)/);
  t.melde({ suction_level: 'Turbo' });
  await ruhe();
  assert.match(schritt(), /Max\. Saugleistung \(3 von 3\)/);
});

test('Profile Z9.Ka: abgelehnter Schalter steht mit Grund da, Erneut versuchen sendet nur ihn', async () => {
  const t = await karte({ wert: stand(TURBO), attribute: { ...SAUGT, suction_level: 'Quiet' } }), lehnt = { max_suction_power: 'derzeit nicht verfügbar' };
  roboterMitMax(t, lehnt);
  t.kachel('t').click();
  await ruhe();
  assert.match(t.$('.profile-error').textContent, /Max\. Saugleistung „An“ abgelehnt: derzeit nicht verfügbar\. Saugstufe ist gesetzt\./);
  delete lehnt.max_suction_power;
  t.haus.rufe.length = 0;
  t.aktion('profile-retry').click();
  await ruhe();
  assert.deepEqual(t.rufe(), ['max_suction_power=1']);
  assert.equal(t.$('.profile-error'), null);
});

test('Profile Z9.Ka: abgelehnte Turbo-Stufe → Max. Saugleistung bleibt aus und gilt nicht als gesetzt', async () => {
  const t = await karte({ wert: stand(TURBO), attribute: { ...SAUGT, suction_level: 'Quiet', max_suction_power: true } });
  roboterMitMax(t, { suction_level: 'derzeit nicht verfügbar' });
  t.kachel('t').click();
  await ruhe();
  assert.deepEqual(t.rufe(), ['max_suction_power=0', 'suction_level=Turbo']);
  assert.match(t.$('.profile-error').textContent, /Saugstufe „Turbo“ abgelehnt/);
  assert.doesNotMatch(t.$('.profile-error').textContent, /Max/);
});

test('Profile Z9.Kd: der Editor nennt bei Turbo den Schalter, nur wo er mit angeht (Deutsch und Englisch)', async () => {
  for (const [sprache, satz] of [['de', 'Schaltet „Max. Saugleistung“ mit ein.'], ['en', 'Also turns on “Max suction power”.']]) {
    const t = await karte({ wert: stand(TURBO), sprache });
    t.aktion('profile-manage').click();
    t.d('edit:t').click();
    const hinweis = () => t.dialog().shadowRoot.querySelector('[data-setting="room-suction_level"]').textContent.includes(satz);
    assert.equal(hinweis(), true, sprache);
    t.waehle('suction_level', 'Strong');
    assert.equal(hinweis(), false);
    t.waehle('suction_level', 'Turbo');
    t.waehle('cleaning_mode', 'Sweeping and mopping');
    assert.equal(hinweis(), false, 'dort nimmt der Roboter den Schalter nicht an');
  }
});

// ── Sperren ────────────────────────────────────────────────────────────────

test('Profile Z7: während der Reinigung gesperrt mit Begründung, die Markierung bleibt', async () => {
  const t = await karte({ attribute: { started: true }, zustand: 'cleaning' });
  assert.ok(t.$$('.profile').every((n) => n.disabled));
  assert.match(t.$('.profiles').textContent, /Während der Reinigung gesperrt/);
  assert.deepEqual(t.aktiv(), ['a']);
  t.kachel('b').click();
  assert.equal(t.haus.rufe.length, 0);
});

/** Ablehnung auslösen; der Scrollbereich endet bei 100, der Hinweis bei `unten`. Liefert die Rollaufrufe. */
async function abgelehnt(breite, { vorher = () => {}, unten = 180, ruhig = false } = {}) {
  const t = await karte({ breite }), rollen = [];
  t.u.kontext.matchMedia = (q) => ({ matches: ruhig && /reduced-motion/.test(q) });
  const wo = t.$(breite > 899 ? '.task-area' : '.panel');
  wo.scrollBy = (o) => rollen.push({ ...o });
  const kasten = (top, bottom) => () => ({ left: 0, right: 200, width: 200, top, bottom, height: bottom - top });
  wo.getBoundingClientRect = kasten(0, 100);
  t.$('.controls').getBoundingClientRect = kasten(100, 150);
  const slot = t.$('.profiles'), suche = slot.querySelector.bind(slot);
  slot.querySelector = (s) => { const n = suche(s); if (n && s === '.task-error') n.getBoundingClientRect = kasten(unten - 90, unten); return n; };
  roboter(t, { lehnt: { suction_level: 'nein' } });
  vorher(t);
  t.k.profiles.apply('b');
  await ruhe();
  return { t, rollen };
}

test('Profile Z3: neuer Ablehnungshinweis rollt einmal ins Bild, nur im Scrollbereich der Karte; nicht bei weiterem Neuzeichnen', async () => {
  // breit: Unterkante 180 an 100; schmal deckt die Leiste samt Verlauf 16 px mehr ab, dort begrenzt der Anfang des Hinweises
  for (const [breite, top] of [[1280, 80], [390, 90]]) {
    const { t, rollen } = await abgelehnt(breite);
    assert.ok(t.$('.task-error'));
    assert.equal(rollen.length, 1, String(breite));
    assert.deepEqual(rollen[0], { top, behavior: 'smooth' });
    t.melde({ cleaned_area: 77 });
    t.haus.sprache = 'en'; t.k.hass = t.haus.hass();
    assert.equal(rollen.length, 1, 'Neuzeichnen rollt nicht');
  }
});

test('Profile Z3: Hinweis schon sichtbar → kein Rollen; reduzierte Bewegung → ohne Animation', async () => {
  assert.equal((await abgelehnt(1280, { unten: 80 })).rollen.length, 0);
  assert.equal((await abgelehnt(1280, { ruhig: true })).rollen[0].behavior, 'auto');
});

test('Profile Regel M4: solange ein Finger aufliegt, rollt nichts; erst nach dem Loslassen, auch wenn der Browser die Geste übernimmt', async () => {
  const { t, rollen } = await abgelehnt(390, { vorher: (x) => x.k.shadowRoot.dispatchEvent(x.u.neuesEreignis('pointerdown', { pointerId: 4, pointerType: 'touch' })) });
  assert.equal(rollen.length, 0);
  t.u.document.dispatchEvent(t.u.neuesEreignis('pointercancel', { pointerId: 4, pointerType: 'touch' }));
  assert.equal(rollen.length, 0, 'pointercancel beim Schieben: der Finger liegt noch auf');
  t.u.document.dispatchEvent(t.u.neuesEreignis('touchend', { touches: [] }));
  assert.equal(rollen.length, 1);
});

test('Profile: Raumwerte an → gesperrt, Grund, Knopf schaltet nur customized_cleaning aus', async () => {
  const t = await karte({ attribute: { customized_cleaning: true } });
  roboter(t);
  assert.ok(t.$$('.profile').every((n) => n.disabled));
  assert.deepEqual(t.aktiv(), []);
  assert.equal(t.$('.profiles').textContent.match(/Raumwerte sind aktiv/g).length, 1);
  assert.equal(t.$('.profiles').querySelectorAll('.task-hint').length + t.$$('.task-note').length, 1, 'breit ein Hinweis statt zwei');
  t.aktion('profile-rooms-off').click();
  await ruhe();
  assert.deepEqual(t.rufe(), ['customized_cleaning=0']);
});

test('Profile: abgelehntes Ausschalten der Raumwerte steht mit Grund am Block', async () => {
  const t = await karte({ attribute: { customized_cleaning: true } });
  roboter(t, { lehnt: { customized_cleaning: 'Karte fehlt' } });
  t.aktion('profile-rooms-off').click();
  await ruhe();
  assert.match(t.$('.profiles').textContent, /Karte fehlt/);
  assert.equal(t.aktion('profile-rooms-off').disabled, false);
});

test('Profile: Roboter nicht erreichbar oder Verbindung weg → gesperrt mit Grund', async () => {
  const t = await karte();
  t.melde({}, 'unavailable');
  assert.ok(t.$$('.profile').every((n) => n.disabled));
  assert.match(t.$('.profiles').textContent, /nicht erreichbar/);
  t.melde({}, 'docked');
  t.k.hass = Object.assign(t.haus.hass(), { connected: false });
  assert.ok(t.$$('.profile').every((n) => n.disabled));
  assert.match(t.$('.profiles').textContent, /Keine Verbindung/);
});

// ── Darstellung ────────────────────────────────────────────────────────────

test('Profile Z1 breit: Kacheln unmittelbar über „Einstellungen“, dort keine Wertezeile', async () => {
  const t = await karte();
  const kinder = t.$('.task-area').childNodes;
  assert.ok(kinder.at(-1).classList.contains('settings-row'));
  assert.ok(kinder.at(-2).classList.contains('profiles'));
  assert.equal(t.$('.settings-summary'), null);
  assert.equal(t.aktion('clean-settings').textContent, 'Einstellungen');
  assert.equal(t.aktion('clean-settings').getAttribute('aria-label'), 'Reinigungseinstellungen');
  assert.equal(t.$('.current-row'), null);
});

test('Profile Z1 schmal: eine Zeile direkt unter den Reitern, Einstellungen zuletzt; Breitenwechsel tauscht sie gegen Kacheln', async () => {
  const t = await karte({ breite: 390 });
  const kinder = () => t.$('.task-area').childNodes;
  assert.equal(kinder()[0].className, 'task-head');
  assert.ok(kinder()[1].classList.contains('profiles'));
  assert.ok(kinder().at(-1).classList.contains('settings-row'));
  assert.equal(t.$('.current-name').textContent, 'Standard');
  assert.equal(t.$('.current-label').textContent, 'Reinigungsprofil');
  assert.equal(t.$('.profile-grid'), null);
  t.groesse(1280);
  assert.equal(t.$('.current-row'), null);
  assert.equal(t.namen().length, 3);
  assert.equal(t.v.abos.size, 1, 'dasselbe Abo');
});

test('Profile Regel M4: Kacheln und Zeile sind nach einem Update dieselben Knoten und bleiben im Dokument', async () => {
  for (const [breite, wahl] of [[1280, (t) => t.kachel('b')], [390, (t) => t.$('.current-row')]]) {
    const t = await karte({ breite });
    const vorher = wahl(t);
    let weg = 0;
    const entfernen = vorher.parentNode.remove;
    for (let n = vorher; n && !n.classList.contains('task-area'); n = n.parentNode) n.remove = function () { weg++; entfernen.call(this); };
    t.melde({ battery_level: 42, suction_level: 'Quiet' });
    assert.equal(wahl(t), vorher, String(breite));
    assert.equal(weg, 0, breite + ': nie ausgehängt, ein begonnener Tipp geht nicht verloren');
  }
});

test('Profile schmal: Zustände der Zeile', async () => {
  const zeile = (t) => [t.$('.current-label').textContent, t.$('.current-name').textContent, t.$('.current-row').disabled];
  const faelle = [
    [{ attribute: { suction_level: 'Quiet' } }, ['Reinigungsprofil · keines passt', 'Eigene Werte', false]],
    [{ attribute: { started: true }, zustand: 'cleaning' }, ['Gesperrt, solange der Roboter reinigt', 'Standard', false]],
    [{ attribute: { customized_cleaning: true } }, ['Reinigungsprofil · gesperrt', 'Raumwerte sind aktiv', false]],
    [{ wert: stand() }, ['Noch keine Profile', 'Profil anlegen', false]],
    [{ wert: stand(), user: GAST }, ['Reinigungsprofil', 'Noch keine Profile', true]],
    [{ wert: 'kaputt' }, ['Reinigungsprofil', 'Nicht geladen', true]],
  ];
  for (const [o, soll] of faelle) assert.deepEqual(zeile(await karte({ breite: 390, ...o })), soll);
  const v = neueVerbindung(); v.subscribeMessage = () => new Promise(() => {});
  assert.deepEqual(zeile(await karte({ breite: 390, verbindung: v })), ['Reinigungsprofil', 'Wird geladen', true]);
});

test('Profile schmal: Tipp auf ein Profil schließt das Blatt und stellt ein; Fortschritt steht in der Zeile, Fokus kehrt zurück', async () => {
  const t = await karte({ breite: 390 });
  t.haus.antwort = async () => {};
  t.$('.current-row').focus();
  t.u.document.activeElement = t.k;
  t.$('.current-row').click();
  assert.equal(t.sicht(), 'profile-pick');
  t.d('pick:b').click();
  await t.zurueck();
  await ruhe();
  assert.equal(t.dialog(), null, 'zu');
  assert.deepEqual(t.rufe(), ['cleaning_mode=Sweeping']);
  assert.equal(t.$('.current-label').textContent, 'Wird eingestellt · Modus (1 von 3)');
  assert.equal(t.$('.current-name').textContent, 'Nur saugen');
  assert.equal(t.k.shadowRoot.activeElement, t.$('.current-row'));
  // Breitenwechsel mitten in der Abfolge: nichts doppelt, nichts verloren.
  t.groesse(1280);
  await ruhe();
  assert.equal(t.rufe().length, 1);
  assert.match(t.$('.profiles').textContent, /Modus \(1 von 3\)/);
  roboter(t);
  t.melde({ cleaning_mode: 'Sweeping' });
  await ruhe();
  assert.deepEqual(t.aktiv(), ['b']);
});

test('Profile schmal: Tipp auf das aktive Profil schließt nur', async () => {
  const t = await karte({ breite: 390, attribute: { max_suction_power: true } });
  t.$('.current-row').click();
  assert.equal(t.d('pick:a').getAttribute('aria-pressed'), 'true');
  t.d('pick:a').click();
  await t.zurueck();
  assert.equal(t.dialog(), null);
  assert.equal(t.haus.rufe.length, 0);
});

test('Profile schmal: Löschen steht nicht in der Liste; Pfeile erst nach „Sortieren“, dort wechselt kein Tipp', async () => {
  const t = await karte({ breite: 390 });
  t.$('.current-row').click();
  const aktionen = () => t.d$$('button').map((b) => b.getAttribute('data-action'));
  assert.equal(aktionen().some((a) => /^(delete|up|down)/.test(a)), false);
  assert.ok(aktionen().includes('edit:a'));
  t.d('sort').click();
  assert.equal(aktionen().some((a) => /^(pick|edit|delete)/.test(a)), false);
  assert.equal(t.d('up:a').disabled, true);
  t.d('down:a').click();
  await ruhe();
  assert.deepEqual(t.v.wert.profiles.map((p) => p.id), ['b', 'a', 'c'], 'jeder Pfeiltipp speichert');
  t.d('sort-done').click();
  assert.ok(aktionen().includes('pick:a'));
});

test('Profile schmal: gesperrtes Blatt nennt den Grund, ein Admin bearbeitet weiter; ohne Adminrechte weder Stift noch Fußleiste', async () => {
  const t = await karte({ breite: 390, attribute: { started: true }, zustand: 'cleaning' });
  t.$('.current-row').click();
  assert.equal(t.d('pick:b').disabled, true);
  assert.equal(t.d('edit:b').disabled, false);
  assert.match(t.dialog().shadowRoot.textContent, /Während der Reinigung gesperrt/);
  const g = await karte({ breite: 390, user: GAST });
  g.$('.current-row').click();
  assert.deepEqual(g.d$$('button').map((b) => b.getAttribute('data-action')), ['close', 'pick:a', 'pick:b', 'pick:c']);
  assert.equal(g.d$$('.edit-bar').length, 0);
});

test('Profile schmal: offenes Blatt folgt dem Roboter und bleibt beim Breitenwechsel offen', async () => {
  const t = await karte({ breite: 390 });
  t.$('.current-row').click();
  t.melde({ started: true }, 'cleaning');
  assert.equal(t.d('pick:b').disabled, true);
  t.d('edit:a').click();
  t.name('Halb');
  t.groesse(1280);
  t.v.fremd(stand(STANDARD));
  assert.equal(t.sicht(), 'profile-edit');
  assert.equal(t.dialog().shadowRoot.querySelector('[data-field="profile_name"]').value, 'Halb');
});

// ── Verwalten, Anlegen, Bearbeiten, Löschen ────────────────────────────────

test('Profile Z5 breit: Verwalten zeigt Werte, sortiert mit Pfeilen', async () => {
  const t = await karte();
  t.aktion('profile-manage').click();
  assert.equal(t.sicht(), 'profiles');
  assert.deepEqual(t.d$$('.setting-status').map((n) => n.textContent), [
    'Wischen nach dem Saugen · Saugstufe Turbo · Feucht · Route Gründlich', 'Saugen · Saugstufe Leise · Route Standard · 2 Durchgänge', 'Wischen · Feucht · Route Standard']);
  assert.equal(t.d('up:a').disabled, true);
  assert.equal(t.d('down:c').disabled, true);
  t.d('up:c').click();
  await ruhe();
  assert.deepEqual(t.v.wert.profiles.map((p) => p.id), ['a', 'c', 'b']);
  assert.deepEqual(t.namen(), ['Standard', 'Nur wischen', 'Nur saugen']);
  assert.equal(t.haus.rufe.length, 0);
});

test('Profile Z5: leeres Profil mit Standardwerten anlegen; Name ist Pflicht', async () => {
  const t = await karte();
  t.aktion('profile-manage').click();
  t.d('create-empty').click();
  assert.equal(t.feld('cleaning_mode').value, 'Sweeping and mopping');
  assert.equal(t.feld('suction_level').value, 'Standard');
  assert.equal(t.feld('wetness_level').value, 'Moist');
  t.d('save').click();
  assert.match(t.dialog().shadowRoot.textContent, /Bitte einen Namen eingeben/);
  assert.equal(t.v.befehle.some((b) => b.type === 'frontend/set_system_data'), false);
  t.name('  Mein <b>Profil</b> ' + 'x'.repeat(200));
  t.d('save').click();
  await ruhe();
  const neu = t.v.wert.profiles.at(-1);
  assert.equal(neu.name.length, 60);
  assert.ok(neu.name.startsWith('Mein <b>Profil</b> x'));
  assert.equal(neu.wetness_level, 16);
  assert.ok(neu.id && !['a', 'b', 'c'].includes(neu.id));
  assert.equal(t.$$('.profile-name').at(-1).textContent, neu.name, 'als Text eingesetzt');
});

test('Profile Z5: aus aktuellen Werten behält die Zahl 26; andere Stufe schreibt deren Zahl; Modus blendet Felder aus', async () => {
  const t = await karte();
  t.aktion('profile-manage').click();
  t.d('create-current').click();
  assert.equal(t.feld('cleaning_mode').value, 'Mopping after sweeping');
  t.name('Kopie');
  t.d('save').click();
  await ruhe();
  assert.equal(t.v.wert.profiles.at(-1).wetness_level, 26);
  await t.zurueck();
  t.d('edit:' + t.v.wert.profiles.at(-1).id).click();
  t.waehle('wetness_level', 'Wet');
  t.waehle('cleaning_mode', 'Sweeping and mopping');
  assert.equal(t.feld('cleaning_route').childNodes.some((o) => o.value === 'Deep'), false, 'ohne cleaning_route_v2');
  assert.equal(t.feld('cleaning_route').value, 'Standard');
  t.waehle('cleaning_mode', 'Sweeping');
  assert.equal(t.feld('wetness_level'), null);
  t.waehle('cleaning_mode', 'Mopping');
  assert.equal(t.feld('suction_level'), null);
  assert.equal(t.feld('wetness_level').value, 'Wet');
  t.d('save').click();
  await ruhe();
  const p = t.v.wert.profiles.at(-1);
  assert.equal(p.wetness_level, 27);
  assert.equal('suction_level' in p, false, 'nicht Zutreffendes fehlt');
  assert.equal(t.haus.rufe.length, 0);
});

test('Profile Z5: CleanGenius im Formular blendet die Einzelwerte aus und speichert nur die Stufe', async () => {
  const t = await karte();
  t.aktion('profile-manage').click();
  t.d('edit:a').click();
  t.waehle('cleangenius', 'Deep cleaning');
  assert.equal(t.feld('cleaning_mode'), null);
  t.d('save').click();
  await ruhe();
  const p = t.v.wert.profiles[0];
  assert.deepEqual([p.cleangenius, 'cleaning_mode' in p, 'wetness_level' in p], ['Deep cleaning', false, false]);
});

test('Profile Z5 schmal: „Profil anlegen“ mit aktuellen Werten, „Standardwerte einsetzen“ stellt um, Name bleibt', async () => {
  const t = await karte({ breite: 390, wert: stand() });
  t.$('.current-row').click();
  assert.equal(t.sicht(), 'profile-edit', 'leer → direkt ins Formular');
  assert.equal(t.feld('cleaning_mode').value, 'Mopping after sweeping');
  t.name('Neu');
  t.d('defaults').click();
  assert.equal(t.feld('cleaning_mode').value, 'Sweeping and mopping');
  assert.equal(t.dialog().shadowRoot.querySelector('[data-field="profile_name"]').value, 'Neu');
  t.d('save').click();
  await ruhe();
  await t.zurueck();
  assert.equal(t.dialog(), null);
  assert.equal(t.v.wert.profiles[0].name, 'Neu');
});

test('Profile Z5: Symbolwahl als Radiogruppe mit Pfeiltasten', async () => {
  const t = await karte();
  t.aktion('profile-manage').click();
  t.d('edit:a').click();
  const wahl = () => t.d$$('[role="radio"]').find((b) => b.getAttribute('aria-checked') === 'true');
  assert.equal(t.d$$('[role="radio"]').length, 12);
  wahl().dispatchEvent(t.u.neuesEreignis('keydown', { key: 'ArrowRight' }));
  assert.equal(wahl().getAttribute('data-action'), 'icon:mdi:vacuum');
  t.d('icon:mdi:paw').click();
  t.d('save').click();
  await ruhe();
  assert.equal(t.v.wert.profiles[0].icon, 'mdi:paw');
});

test('Profile Z5: Löschen fragt mit Namen, auch das letzte; Abbrechen lässt es stehen', async () => {
  const t = await karte({ wert: stand(STANDARD) });
  t.aktion('profile-manage').click();
  t.d('delete:a').click();
  assert.equal(t.sicht(), 'profile-delete');
  assert.match(t.dialog().shadowRoot.textContent, /„Standard“/);
  t.d('cancel').click();
  await t.zurueck();
  assert.equal(t.v.wert.profiles.length, 1);
  t.d('delete:a').click();
  t.d('confirm').click();
  await ruhe();
  assert.deepEqual(t.v.wert.profiles, []);
  assert.match(t.$('.profiles').textContent, /Noch keine Profile/);
  assert.ok(t.aktion('profile-create'));
});

test('Profile: Löschen aus dem Formular; ein inzwischen geändertes Profil bleibt mit Hinweis stehen', async () => {
  const t = await karte({ breite: 390 });
  t.$('.current-row').click();
  t.d('edit:b').click();
  t.d('delete').click();
  Object.assign(t.v.wert.profiles[1], { rev: 5, name: 'Anders' });
  t.d('confirm').click();
  await ruhe();
  await t.zurueck();
  assert.equal(t.v.wert.profiles.length, 3);
  assert.match(t.dialog().shadowRoot.textContent, /inzwischen geändert/);
});

test('Profile: ungespeicherte Eingaben fragen beim Verlassen; Verwerfen lässt alles, wie es war', async () => {
  const t = await karte();
  t.aktion('profile-manage').click();
  t.d('edit:a').click();
  t.name('Halb');
  t.d('cancel').click();
  assert.equal(t.sicht(), 'map-dirty');
  t.d('discard').click();
  await t.zurueck();
  assert.equal(t.sicht(), 'profiles');
  assert.equal(t.v.wert.profiles[0].name, 'Standard');
  t.d('edit:a').click();
  assert.equal(t.dialog().shadowRoot.querySelector('[data-field="profile_name"]').value, 'Standard');
});

test('Profile englisch: Wörter der Karte in Englisch', async () => {
  const t = await karte({ breite: 390, sprache: 'en' });
  assert.equal(t.$('.current-label').textContent, 'Cleaning profile');
  t.$('.current-row').click();
  assert.match(t.dialog().shadowRoot.textContent, /Suction Turbo/);
});
