import { MIDIPlayer } from "https://cdn.jsdelivr.net/npm/@marmooo/midi-player@0.1.0/+esm";
import { Modal } from "https://cdn.jsdelivr.net/npm/bootstrap@5.3.8/+esm";
import { MidiLibrary } from "/free-midi/midi-library.js";
import {
  simd as detectSimd,
  threads as detectThreads,
} from "https://cdn.jsdelivr.net/npm/wasm-feature-detect@1.10.1/dist/esm/index.js";

// ---------------------------------------------------------------------------
// Cross-origin isolation is established early via the inline <script> in
// <head> (SW registration + one-time reload). Here we only log the status
// and fall back gracefully if isolation is still missing.
// ---------------------------------------------------------------------------
if (!globalThis.crossOriginIsolated) {
  console.warn(
    "[free-midi] crossOriginIsolated=false — SharedArrayBuffer / wasm-threads may be unavailable. " +
      "If this is the first visit, a reload should have been triggered by the early SW script.",
  );
}

// ---------------------------------------------------------------------------
// Select midy WASM build via wasm-feature-detect
// Priority: threaded-simd > threads > simd > plain wasm
// ---------------------------------------------------------------------------
const MIDY_BASE = "https://cdn.jsdelivr.net/gh/marmooo/midy@0.7.8/dist";
const MIDY_BUILDS = {
  "threaded-simd": `${MIDY_BASE}/midy.wasm-threaded-simd.js`,
  "threads": `${MIDY_BASE}/midy.wasm-threads.js`,
  "simd": `${MIDY_BASE}/midy.wasm-simd.js`,
  "wasm": `${MIDY_BASE}/midy.wasm.js`,
};

async function selectMidyBuild() {
  // threads() also checks SharedArrayBuffer (fails without cross-origin isolation)
  const [hasSimd, hasThreads] = await Promise.all([
    detectSimd(),
    detectThreads(),
  ]);
  let key;
  if (hasThreads && hasSimd) key = "threaded-simd";
  else if (hasThreads) key = "threads";
  else if (hasSimd) key = "simd";
  else key = "wasm";
  console.info(
    `[flip-flap-notes] midy build: ${key} (simd=${hasSimd}, threads=${hasThreads}, crossOriginIsolated=${!!globalThis
      .crossOriginIsolated})`,
  );
  return { key, url: MIDY_BUILDS[key] };
}

const { url: midyUrl } = await selectMidyBuild();
const { Midy } = await import(midyUrl);

function toggleDarkMode() {
  const html = document.documentElement;
  const newTheme = html.getAttribute("data-bs-theme") === "dark"
    ? "light"
    : "dark";
  html.setAttribute("data-bs-theme", newTheme);
  localStorage.setItem("darkMode", newTheme);
}

function changeLang() {
  const langObj = document.getElementById("lang");
  const lang = langObj.options[langObj.selectedIndex].value;
  location.href = `/free-midi/${lang}/`;
}

function getGlobalCSS() {
  const sheet = new CSSStyleSheet();
  let css = "";
  for (const s of document.styleSheets) {
    try {
      for (const r of s.cssRules) css += r.cssText;
    } catch { /* skip cross-origin sheets */ }
  }
  sheet.replaceSync(css);
  return sheet;
}

function getExternalAppLabel() {
  return document.documentElement.lang === "ja"
    ? "外部アプリで開く"
    : "Open in external app";
}

// Reuse the "MIDI Apps" table in the footer as the single source of the app list.
function collectExternalApps() {
  const apps = [];
  const table = document.getElementById("midiApps");
  if (!table) return apps;
  const rows = table.querySelectorAll("tbody tr");
  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i].querySelectorAll("td");
    if (cells.length < 2) continue;
    const anchor = cells[0].querySelector("a");
    if (!anchor) continue;
    // Free MIDI itself cannot be an external app.
    if (new URL(anchor.href).pathname.startsWith("/free-midi/")) continue;
    const img = cells[0].querySelector("img");
    apps.push({
      name: anchor.textContent.trim(),
      url: anchor.href,
      favicon: img ? img.src : "",
      description: cells[1].textContent.trim(),
    });
  }
  return apps;
}

class ExternalAppModal {
  constructor(element, apps, library) {
    this.modal = new Modal(element);
    this.library = library;
    this.titleElement = document.getElementById("externalAppTitle");
    // Each entry: { link, url, urlParam }. Tools are built from the footer
    // table and receive the MIDI as ?url=. Games are written in the modal
    // markup and declare their parameter with data-url-param (?q=).
    this.entries = [];

    const list = document.getElementById("externalAppList");
    for (let i = 0; i < apps.length; i++) {
      const app = apps[i];
      const link = document.createElement("a");
      link.className =
        "list-group-item list-group-item-action d-flex align-items-center gap-2";
      link.href = app.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.addEventListener("click", () => this.modal.hide());

      if (app.favicon) {
        const img = document.createElement("img");
        img.className = "favicon";
        img.alt = "";
        img.src = app.favicon;
        img.width = 16;
        img.height = 16;
        link.appendChild(img);
      }

      const text = document.createElement("div");
      const name = document.createElement("div");
      name.className = "fw-semibold";
      name.textContent = app.name;
      const description = document.createElement("small");
      description.className = "text-body-secondary";
      description.textContent = app.description;
      text.appendChild(name);
      text.appendChild(description);
      link.appendChild(text);

      list.appendChild(link);
      this.entries.push({ link, url: app.url, urlParam: "url" });
    }

    const gameLinks = document.querySelectorAll("#externalGameList a");
    for (let i = 0; i < gameLinks.length; i++) {
      const link = gameLinks[i];
      link.addEventListener("click", () => this.modal.hide());
      this.entries.push({
        link,
        url: link.href,
        urlParam: link.dataset.urlParam ?? "url",
      });
    }
  }

  open(row) {
    let title = row.title ?? "";
    if (row.composer) title = `${row.composer} - ${title}`;
    this.titleElement.textContent = title;
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      entry.link.href = this.library.toExternalAppURL(
        entry.url,
        row,
        entry.urlParam,
      );
    }
    this.modal.show();
  }
}

function setConfigurationEvents() {
  document.getElementById("configuration").addEventListener(
    "change",
    (event) => {
      const target = event.target;
      switch (target.name) {
        case "reverbType":
        case "chorusType":
          configuration[target.name] = Number(target.value);
          break;
        case "reverbAlgorithm":
          configuration[target.name] = target.value;
          break;
      }
    },
  );
}

function setSoundFontLibraryEvents() {
  document.getElementById("sampleSoundFont").addEventListener(
    "change",
    (event) => {
      midiPlayer.soundFontURL = "https://soundfonts.pages.dev/" +
        event.target.value;
    },
  );
}

class FreeMidiLibrary extends MidiLibrary {
  buildColumns() {
    const columns = super.buildColumns();
    const licenseIndex = columns.findIndex((column) => column.id === "license");
    columns.splice(licenseIndex + 1, 0, {
      id: "download",
      name: "Download",
      visible: true,
      searchPlaceholder: "Search download...",
      render: (row, td) => {
        const lang = document.documentElement.lang;
        const midiURL = `${this.midiDB}/${row.file}`;
        const id = row.file.split("/")[0];
        const redistribution = this.collections.get(id)?.redistribution;
        td.innerHTML = toDownload(midiURL, lang, redistribution);
      },
    });
    return columns;
  }
}

function toLink(url, text) {
  if (!url) return text;
  return `<a href="${url}">${text}</a>`;
}

function toDownload(url, lang, redistribution) {
  if (redistribution != undefined) {
    switch (lang) {
      case "ja":
        return "HP からダウンロードしてください。";
      case "en":
      default:
        return "Download from the HP.";
    }
  } else {
    return toLink(url, "MIDI");
  }
}

class PlaybackController {
  constructor(midy, midiPlayer, midiDB, library) {
    this.midy = midy;
    this.midiPlayer = midiPlayer;
    this.midiDB = midiDB;
    this.library = library;
    this.currentRow = null;
    this.generation = 0;

    midy.addEventListener(
      "started",
      () => this.library.setPlayState("playing"),
    );
    midy.addEventListener(
      "resumed",
      () => this.library.setPlayState("playing"),
    );
    midy.addEventListener("paused", () => this.library.setPlayState("paused"));
    midy.addEventListener("stopped", () => this.handleStopped(this.generation));
    midy.addEventListener("ended", () => this.handleEnded(this.generation));
  }

  handleStopped(generation) {
    if (generation !== this.generation) return;
    this.library.setPlayState(null);
    this.currentRow = null;
    this.library.setActiveRow(null);
  }

  async handleEnded(generation) {
    if (generation !== this.generation) return;
    this.library.setPlayState(null);
    const nextRow = this.getNextRow();
    if (!nextRow) {
      this.currentRow = null;
      this.library.setActiveRow(null);
      return;
    }
    await this.play(nextRow);
  }

  getNextRow() {
    if (!this.currentRow) return null;
    const data = this.library.getDisplayData();
    const index = data.indexOf(this.currentRow);
    if (index === -1 || index + 1 >= data.length) return null;
    return data[index + 1];
  }

  async forceStop() {
    if (this.midy.isPaused) {
      const resuming = this.midiPlayer.handleResume();
      await this.midiPlayer.handleStop();
      await resuming;
    } else if (this.midy.isPlaying) {
      await this.midiPlayer.handleStop();
    }
  }

  async play(row) {
    const generation = ++this.generation;

    await this.forceStop();
    if (generation !== this.generation) return;

    this.currentRow = row;
    this.library.setActiveRow(row);

    const url = `${this.midiDB}/${row.file}`;
    let uint8Array;
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      uint8Array = new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      console.error(`Failed to load ${url}:`, error);
      if (generation === this.generation) {
        this.currentRow = null;
        this.library.setActiveRow(null);
      }
      return;
    }

    if (generation !== this.generation) return;
    await this.midiPlayer.loadMIDI(uint8Array);
    if (generation !== this.generation) return;

    this.library.setPlayState("playing");
    await this.midiPlayer.handlePlay();
  }
}

// iOS/Safari suspends (or "interrupts") the AudioContext when the tab goes
// to the background, and calling resume() from a non-user-gesture callback
// (like visibilitychange) is unreliable there. This sets up: (1) an
// automatic resume attempt on return-to-foreground, (2) a UI state sync so
// the player doesn't look "stuck" on playing while actually silent, and (3)
// a one-time tap-to-resume fallback for when the automatic resume is
// rejected by iOS.
function setBackgroundRecoveryEvents(audioContext, midy, midiPlayer, library) {
  let resumeOnGestureAttached = false;

  function attachResumeOnGesture() {
    if (resumeOnGestureAttached) return;
    resumeOnGestureAttached = true;
    const resumeOnce = async () => {
      document.removeEventListener("touchend", resumeOnce);
      document.removeEventListener("mousedown", resumeOnce);
      resumeOnGestureAttached = false;
      try {
        if (audioContext.state !== "running") await audioContext.resume();
      } catch (error) {
        console.error("Failed to resume AudioContext on gesture:", error);
      }
    };
    document.addEventListener("touchend", resumeOnce);
    document.addEventListener("mousedown", resumeOnce);
  }

  audioContext.addEventListener("statechange", () => {
    // "interrupted" is a Safari-only state (e.g. phone call, Siri, another
    // app taking the audio session) that behaves like "suspended" but is
    // not part of the standard AudioContextState type elsewhere.
    if (
      audioContext.state === "suspended" || audioContext.state === "interrupted"
    ) {
      if (midy.isPlaying && !midy.isPaused) {
        library.setPlayState("paused");
      }
    }
  });

  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible") return;
    if (audioContext.state === "closed") {
      // Some iOS versions can hard-close the context after a long
      // background period; it can no longer be resumed.
      console.error(
        "AudioContext was closed while backgrounded; reload required.",
      );
      return;
    }
    if (audioContext.state === "running") return;
    try {
      await audioContext.resume();
    } catch (error) {
      console.error("Automatic AudioContext resume failed:", error);
    }
    if (audioContext.state !== "running") {
      // iOS rejected the gesture-less resume; wait for the next tap/click.
      attachResumeOnGesture();
    } else if (midy.isPlaying) {
      library.setPlayState("playing");
    }
  });
}

async function getSampleSoundFontList() {
  const root = document.getElementById("sampleSoundFont");
  const response = await fetch("https://soundfonts.pages.dev/list.json");
  const list = await response.json();
  let html = "";
  for (let i = 0; i < list.length; i++) {
    const soundFont = list[i];
    const checked = (soundFont.name === "GeneralUser_GS_v2.0.3")
      ? "checked"
      : "";
    const license = (soundFont.license.startsWith("http"))
      ? `<a href="${soundFont.license}">custom</a>`
      : soundFont.license;
    html += `
<div class="form-check">
  <label class="form-check-label">
    <input class="form-check-input" type="radio" name="sampleSoundFont" value="${soundFont.name}" ${checked}>
    ${soundFont.name} (${license})
  </label>
</div>
    `;
  }
  root.innerHTML = html;
}

function setFilterCenturyEvents(library) {
  const root = document.getElementById("centuries");
  if (!root) return;
  const radios = root.querySelectorAll("input[type='radio']");
  let checkedRadio = null;
  radios.forEach((radio) => {
    radio.addEventListener("click", () => {
      if (radio === checkedRadio) {
        radio.checked = false;
        checkedRadio = null;
        library.filterByCentury(null);
      } else {
        checkedRadio = radio;
        library.filterByCentury(Number(radio.value));
      }
      library.table?.resetColumnWidths();
    });
  });
}

function setFilterComposerEvents(library) {
  const root = document.getElementById("composers");
  if (!root) return;
  const radios = root.querySelectorAll("input[type='radio']");
  let checkedRadio = null;
  radios.forEach((radio) => {
    radio.addEventListener("click", () => {
      if (radio === checkedRadio) {
        radio.checked = false;
        checkedRadio = null;
        library.filterByComposer(null);
      } else {
        checkedRadio = radio;
        library.filterByComposer(radio.value);
      }
      library.table?.resetColumnWidths();
    });
  });
}

function setFilterInstrumentsEvents(library) {
  const radios = document.getElementById("filterInstruments")
    .querySelectorAll("input[type='radio']");
  let checkedRadio = null;
  radios.forEach((radio, i) => {
    radio.addEventListener("click", () => {
      if (radio === checkedRadio) {
        radio.checked = false;
        checkedRadio = null;
        library.filterByInstrumentNumbers([]);
      } else {
        checkedRadio = radio;
        library.filterByInstrumentNumbers(library.instrumentGroups[i].numbers);
      }
    });
  });
}

const configuration = {
  reverbAlgorithm: "Schroeder",
  reverbType: 4,
  chorusType: 1,
};
const midiDB = "https://marmooo.github.io/classical-midi-db";

const library = new FreeMidiLibrary({
  table: "table",
  pagination: "pagination",
  columns: "columns",
  collections: "collections",
  midiDB,
  showExternalApps: true,
  excludeNonRedistributable: true,
  externalAppLabel: getExternalAppLabel(),
});

await getSampleSoundFontList();

const audioContext = new AudioContext();
if (audioContext.state === "running") await audioContext.suspend();
const midy = new Midy(audioContext);
midy.cacheMode = "chunk";
const midiPlayer = new MIDIPlayer(midy);
midiPlayer.defaultLayout();
midiPlayer.applyTheme(getGlobalCSS(), {
  "midi-player-btn": "btn bg-light-subtle p-1",
  "midi-player-text": "p-1",
  "midi-player-range": "form-range",
});
document.getElementById("midi-player").appendChild(midiPlayer.root);

const playbackController = new PlaybackController(
  midy,
  midiPlayer,
  midiDB,
  library,
);
library.onSelect = (row) => playbackController.play(row);

const externalAppModal = new ExternalAppModal(
  document.getElementById("externalAppModal"),
  collectExternalApps(),
  library,
);
library.onExternalApp = (row) => externalAppModal.open(row);

await library.load();

setFilterCenturyEvents(library);
setFilterComposerEvents(library);
setFilterInstrumentsEvents(library);
setConfigurationEvents();
setSoundFontLibraryEvents();
setBackgroundRecoveryEvents(audioContext, midy, midiPlayer, library);

new Modal(document.getElementById("soundfontModal"));

document.getElementById("toggleDarkMode").onclick = toggleDarkMode;
document.getElementById("lang").onchange = changeLang;
