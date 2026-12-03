const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'ül-abrechnung-djk-ssg-bensheim-finale-version.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'The app must contain its inline script');

const localEntries = new Map();
const context = {
  document: {
    addEventListener() {},
    createElement() {
      return { value: '', textContent: '' };
    },
    getElementById() {
      return { innerHTML: '', value: '', appendChild() {} };
    }
  },
  localStorage: {
    setItem() {
      throw new Error('quota exceeded');
    },
    getItem(key) {
      return localEntries.get(key) ?? null;
    },
    removeItem(key) {
      localEntries.delete(key);
    }
  },
  window: { addEventListener() {} }
};
vm.runInNewContext(`${script}
globalThis.testApi = {
  ibanGueltig,
  zeitraumGrenzen,
  liegtAusserhalbZeitraum,
  abrechnungsPruefung,
  speicherSet,
  speicherGet,
  setSpeicherModus(modus) { SPEICHER_MODUS=modus; },
  setLocalStorageAvailable(verfuegbar) { localStorageVerfuegbar=verfuegbar; },
  resetIndexedDb() { idbBereit=null; }
};`, context);

test('validates German IBAN format and checksum', () => {
  assert.equal(context.testApi.ibanGueltig('DE89 3704 0044 0532 0130 00'), true);
  assert.equal(context.testApi.ibanGueltig('de89370400440532013000'), true);
  assert.equal(context.testApi.ibanGueltig('DE89 3704 0044 0532 0130 01'), false);
  assert.equal(context.testApi.ibanGueltig('GB82 WEST 1234 5698 7654 32'), false);
});

test('blocks runtime network connections and external resources', () => {
  const policy = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1];
  assert.ok(policy);
  assert.match(policy, /connect-src 'none'/);
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /img-src data: blob:/);
});

test('checks quarter boundaries inclusively', () => {
  const q2 = context.testApi.zeitraumGrenzen('Q2', '2026', '', '');
  assert.deepEqual(JSON.parse(JSON.stringify(q2)), { von: '2026-04-01', bis: '2026-06-30' });
  assert.equal(context.testApi.liegtAusserhalbZeitraum('2026-04-01', q2), false);
  assert.equal(context.testApi.liegtAusserhalbZeitraum('2026-06-30', q2), false);
  assert.equal(context.testApi.liegtAusserhalbZeitraum('2026-03-31', q2), true);
  assert.equal(context.testApi.liegtAusserhalbZeitraum('2026-07-01', q2), true);
});

test('checks only the supplied bounds for an individual period', () => {
  const individual = context.testApi.zeitraumGrenzen('IND', '', '2026-05-10', '');
  assert.equal(context.testApi.liegtAusserhalbZeitraum('2026-05-09', individual), true);
  assert.equal(context.testApi.liegtAusserhalbZeitraum('2026-05-10', individual), false);
  assert.equal(context.testApi.liegtAusserhalbZeitraum('2026-05-11', individual), false);
});

test('reports out-of-period dates and invalid IBANs for print output', () => {
  const result = context.testApi.abrechnungsPruefung({
    zeitraumTyp: 'Q1',
    jahr: '2026',
    iban: 'DE89 3704 0044 0532 0130 01',
    termine: [{ datum: '2026-04-01' }]
  });
  assert.equal(result.termineAusserhalb, true);
  assert.equal(result.ibanUngueltig, true);
  assert.equal(result.hinweise.length, 2);
});

test('reports when local saving fails instead of silently claiming success', async () => {
  context.testApi.setSpeicherModus('localStorage');
  await assert.rejects(context.testApi.speicherSet('draft', '{}'), /Browser-Speicher fehlgeschlagen/);
});

test('waits for IndexedDB to open before storing and restoring a fallback draft', async () => {
  const entries = new Map();
  const alterEntwurf = '{"gespeichertAm":"2026-12-01T10:00:00.000Z","name":"alt"}';
  const neuerEntwurf = '{"gespeichertAm":"2026-12-03T10:00:00.000Z","name":"neu"}';
  localEntries.set('draft', alterEntwurf);
  const database = {
    objectStoreNames: { contains: () => true },
    transaction() {
      const transaction = {
        objectStore() {
          return {
            get(key) {
              const request = {};
              queueMicrotask(() => {
                request.result = entries.get(key);
                request.onsuccess();
                transaction.oncomplete();
              });
              return request;
            },
            put(value, key) {
              const request = {};
              queueMicrotask(() => {
                entries.set(key, value);
                request.onsuccess();
                transaction.oncomplete();
              });
              return request;
            }
          };
        }
      };
      return transaction;
    }
  };
  context.window.indexedDB = {
    open() {
      const request = {};
      queueMicrotask(() => {
        request.result = database;
        request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    }
  };
  context.testApi.resetIndexedDb();
  context.testApi.setSpeicherModus('localStorage');
  context.testApi.setLocalStorageAvailable(true);

  await context.testApi.speicherSet('draft', neuerEntwurf);
  assert.equal(await context.testApi.speicherGet('draft'), neuerEntwurf);
});

test('keeps imported appointment text as literal input values', () => {
  class FakeElement {
    constructor(tagName) {
      this.tagName = tagName;
      this.children = [];
      this.dataset = {};
      this.attributes = {};
      this.listeners = {};
      this.value = '';
    }

    appendChild(child) {
      this.children.push(child);
      return child;
    }

    append(...children) {
      children.forEach(child => this.appendChild(child));
    }

    setAttribute(name, value) {
      this.attributes[name] = value;
    }

    addEventListener(name, handler) {
      this.listeners[name] = handler;
    }

    querySelector(selector) {
      const className = selector.slice(1);
      const pending = [...this.children];
      while (pending.length) {
        const element = pending.shift();
        if ((element.className || '').split(/\s+/).includes(className)) return element;
        pending.push(...element.children);
      }
      return null;
    }
  }

  const rows = new FakeElement('tbody');
  const renderContext = {
    document: {
      addEventListener() {},
      createElement(tagName) {
        return new FakeElement(tagName);
      },
      getElementById(id) {
        return id === 'zeilen' ? rows : new FakeElement('select');
      }
    },
    window: { addEventListener() {} }
  };
  vm.runInNewContext(`${script}
globalThis.renderApi = { hinzufuegen, setBerechne(fn) { berechne=fn; } };`, renderContext);

  const payload = '<img src=x onerror=alert(1)>';
  renderContext.renderApi.setBerechne(() => {});
  renderContext.renderApi.hinzufuegen({ ort: payload, anmerkung: payload });

  assert.equal(rows.children[0].querySelector('.fOrt').value, payload);
  assert.equal(rows.children[0].querySelector('.fAnmerkung').value, payload);
});

test('opens print view separately so the form remains available', () => {
  let writtenHtml = '';
  let mainDocumentOpened = false;
  const popupDocument = {
    open() {},
    write(value) {
      writtenHtml = value;
    },
    close() {}
  };
  const yearSelect = { appendChild() {}, value: '' };
  const printContext = {
    document: {
      addEventListener() {},
      createElement() {
        return { value: '', textContent: '' };
      },
      getElementById(id) {
        return id === 'jahr' ? yearSelect : {};
      },
      open() {
        mainDocumentOpened = true;
      }
    },
    window: {
      addEventListener() {},
      open() {
        return { document: popupDocument };
      }
    },
    alert() {}
  };
  vm.runInNewContext(`${script}
globalThis.printApi = {
  druckAnsicht,
  druckBildUrl,
  prepare() {
    sortiereBeiBedarf=()=>{};
    berechne=()=>{};
    sammleDaten=()=>({});
    erstelleDruckHtml=()=>'<html>print view</html>';
  }
};`, printContext);

  printContext.printApi.prepare();
  printContext.printApi.druckAnsicht();

  assert.equal(mainDocumentOpened, false);
  assert.equal(writtenHtml, '<!doctype html><html>print view</html>');
  assert.equal(printContext.printApi.druckBildUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(printContext.printApi.druckBildUrl('data:image/png;base64,AAAA" onerror="alert(1)'), '');
});

test('generates a valid PDF cross-reference and declares JPEG decoding', async () => {
  const jpegDataUrl = 'data:image/jpeg;base64,/9j/2Q==';
  const canvas = () => ({
    width: 560,
    height: 140,
    getContext() {
      return { fillRect() {}, drawImage() {} };
    },
    toDataURL() {
      return jpegDataUrl;
    }
  });
  const yearSelect = { appendChild() {}, value: '' };
  const pdfContext = {
    document: {
      addEventListener() {},
      createElement: canvas,
      getElementById(id) {
        return id === 'jahr' ? yearSelect : canvas();
      }
    },
    window: { addEventListener() {} },
    Blob,
    Uint8Array,
    atob(value) {
      return Buffer.from(value, 'base64').toString('binary');
    }
  };
  vm.runInNewContext(`${script}
globalThis.pdfApi = {
  pdfErzeuge,
  setLogo(value) { pdfLogoCache=value; }
};`, pdfContext);
  pdfContext.pdfApi.setLogo({ url: jpegDataUrl, w: 1, h: 1 });
  const blob = pdfContext.pdfApi.pdfErzeuge({
    name: 'Test',
    zeitraumTyp: 'Q1',
    jahr: '2026',
    termine: [],
    klasse: ''
  });
  const output = Buffer.from(await blob.arrayBuffer()).toString('latin1');
  const startXref = Number(output.match(/startxref\n(\d+)/)?.[1]);
  assert.ok(output.startsWith('%PDF-1.4\n'));
  assert.ok(Number.isInteger(startXref));
  assert.equal(output.slice(startXref, startXref + 4), 'xref');
  assert.match(output, /\/Filter\[\s*\/ASCIIHexDecode\s*\/DCTDecode\s*\]/);
  assert.match(output, /\/Subtype\/Image[^\n]*>>\nstream\n/);
  assert.equal((output.match(/\/Subtype\/Image/g) || []).length, 3);
  assert.match(output, /\/Type\/Page\/Parent 2 0 R/);
  assert.ok(output.includes('(DJK-SSG Bensheim'));

  const xrefLines = output.slice(startXref).split('\n');
  const objectCount = Number(xrefLines[1].split(' ')[1]);
  for (let objectId = 1; objectId < objectCount; objectId++) {
    const offset = Number(xrefLines[2 + objectId].slice(0, 10));
    assert.ok(output.startsWith(`${objectId} 0 obj\n`, offset), `object ${objectId} has a correct xref offset`);
  }
});
