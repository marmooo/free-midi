import {
  defaultColumnSelector,
  defaultPagination,
  Resizable,
  Sortable,
  Table,
} from "https://cdn.jsdelivr.net/npm/@marmooo/table@0.0.6/+esm";

const DEFAULT_MIDI_DB = "https://midi-db.pages.dev";
const DEFAULT_INSTRUMENT_GROUPS = [
  { label: "Piano", numbers: [0, 1, 2, 3, 4, 5] },
  { label: "Accordion", numbers: [21, 23] },
  { label: "Violin", numbers: [40] },
  { label: "Guitar", numbers: [24, 25, 26, 27, 28, 29, 30, 31] },
  { label: "Trumpet", numbers: [56, 59] },
  { label: "Sax", numbers: [64, 65, 66, 67] },
];
const ICON_SELECT =
  `<svg viewBox="0 0 24 24" width="1rem" height="1rem" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;
const ICON_PLAYING =
  `<svg viewBox="0 0 24 24" width="1rem" height="1rem" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>`;
const ICON_PAUSED =
  `<svg viewBox="0 0 24 24" width="1rem" height="1rem" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>`;
const ICON_EXTERNAL =
  `<svg viewBox="0 0 16 16" width="1rem" height="1rem" fill="currentColor"><path fill-rule="evenodd" d="M8.636 3.5a.5.5 0 0 0-.5-.5H1.5A1.5 1.5 0 0 0 0 4.5v10A1.5 1.5 0 0 0 1.5 16h10a1.5 1.5 0 0 0 1.5-1.5V7.864a.5.5 0 0 0-1 0V14.5a.5.5 0 0 1-.5.5h-10a.5.5 0 0 1-.5-.5v-10a.5.5 0 0 1 .5-.5h6.636a.5.5 0 0 0 .5-.5"/><path fill-rule="evenodd" d="M16 .5a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h3.793L6.146 9.146a.5.5 0 1 0 .708.708L15 1.707V5.5a.5.5 0 0 0 1 0z"/></svg>`;
const ICON_DATALIST =
  `<svg viewBox="0 0 16 16" width="1rem" height="1rem" fill="currentColor"><path d="M0 2a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2zm4 4a.5.5 0 0 0-.374.832l4 4.5a.5.5 0 0 0 .748 0l4-4.5A.5.5 0 0 0 12 6z"></path></svg>`;

function resolveElement(target) {
  if (!target) return null;
  return typeof target === "string" ? document.getElementById(target) : target;
}

function shuffle(array) {
  for (let i = array.length; 1 < i; i--) {
    const k = Math.floor(Math.random() * i);
    [array[k], array[i - 1]] = [array[i - 1], array[k]];
  }
  return array;
}

function toLink(url, text) {
  if (!url) return text;
  return `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
}

function parseInstrumentNumbers(raw) {
  if (raw == null || raw === "") return [];
  const parts = Array.isArray(raw) ? raw : String(raw).split(/[,\s]+/);
  return parts.map((part) => Number(part)).filter((n) => Number.isInteger(n));
}

/** Century from birth year (e.g. 1685 → 17). Returns null if unknown. */
function centuryFromBorn(born) {
  if (born == null || born === "") return null;
  const m = String(born).match(/(\d{3,4})/);
  if (!m) return null;
  const year = Number(m[1]);
  if (!Number.isFinite(year) || year < 100) return null;
  return Math.floor((year - 1) / 100) + 1;
}

export class MidiLibrary {
  /**
   * @param {object} options
   * @param {string|HTMLElement} options.table - Container to render the table itself (required)
   * @param {string|HTMLElement} [options.pagination] - Container to render pagination
   * @param {string|HTMLElement} [options.columns] - Container to render the column selection UI
   * @param {string|HTMLElement} [options.collections] - Container for collection filter buttons
   * @param {string|HTMLElement} [options.instruments] - Container for instrument filter buttons
   * @param {string} [options.midiDB] - Base URL for the MIDI list database
   * @param {string} [options.lang] - Language for song titles, etc. (e.g., "ja", "en")
   * @param {number} [options.pageSize]
   * @param {Array}  [options.instrumentGroups] - Override definitions for instrument filter buttons
   * @param {(row: object) => (void|Promise<void>)} options.onSelect
   *        Called when the row selection button is clicked. `row` contains
   *        column data such as file, title, and composer.
   * @param {boolean} [options.showExternalApps=false] - Show the external app
   *        button next to the select button (default: hidden)
   * @param {(row: object) => (void|Promise<void>)} [options.onExternalApp]
   *        Called when the external app button is clicked.
   * @param {string} [options.externalAppLabel] - Tooltip / aria-label of the
   *        external app button
   * @param {boolean} [options.excludeNonRedistributable=false]
   *        true のとき redistribution === false のコレクションを表示対象から除外する
   */
  constructor(options = {}) {
    if (!options.table) {
      throw new Error("MidiLibrary: options.table is required");
    }

    this.midiDB = options.midiDB ?? DEFAULT_MIDI_DB;
    this.lang = options.lang ?? document.documentElement.lang ?? "en";
    this.pageSize = options.pageSize ?? 10;
    this.instrumentGroups = options.instrumentGroups ??
      DEFAULT_INSTRUMENT_GROUPS;
    this.onSelect = options.onSelect ?? (() => {});
    this.showExternalApps = options.showExternalApps ?? false;
    this.onExternalApp = options.onExternalApp ?? (() => {});
    this.externalAppLabel = options.externalAppLabel ?? "Open in external app";
    this.excludeNonRedistributable = options.excludeNonRedistributable ?? false;

    this.tableContainer = resolveElement(options.table);
    this.paginationContainer = resolveElement(options.pagination);
    this.columnsContainer = resolveElement(options.columns);
    this.collectionsContainer = resolveElement(options.collections);
    this.instrumentsContainer = resolveElement(options.instruments);

    this.collections = new Map();
    this.fullData = null;
    this.table = null;
    this.activeRow = null;
    this.activeButton = null;

    // Combined filter state (instrument + century + composer)
    this.filterInstrumentNumbers = [];
    this.filterCentury = null;
    this.filterComposerMatch = null;
  }

  async load() {
    let data = await this.fetchCollections();
    if (this.excludeNonRedistributable) {
      data = data.filter((datum) => datum.redistribution !== false);
    }
    data.forEach((datum) => this.collections.set(datum.id, datum));
    if (this.collectionsContainer) this.renderCollectionSelector();
    if (this.instrumentsContainer) this.renderInstrumentButtons();
    await this.fetchPlayList();
  }

  async fetchCollections() {
    const response = await fetch(`${this.midiDB}/collections.json`);
    return response.json();
  }

  complementTable(info, data) {
    const { id, name, country, composer, maintainer, web, license } = info;
    data.forEach((datum, index) => {
      // 共有URL短縮用: コレクション内の安定した連番（JSON配列順）
      datum.index = index;
      datum.collectionId = id;
      if (!datum.collection) datum.collection = name;
      if (!datum.country && country) datum.country = country;
      if (!datum.composer && composer) datum.composer = composer;
      if (!datum.maintainer && maintainer) datum.maintainer = maintainer;
      if (!datum.web) datum.web = web;
      if (!datum.license) datum.license = license;
    });
  }

  async fetchPlayList() {
    const infos = shuffle(Array.from(this.collections.values()));
    const first = await (await fetch(
      `${this.midiDB}/json/${infos[0].id}/${this.lang}.json`,
    )).json();
    this.complementTable(infos[0], first);
    this.setTable(first);

    const midiList = first;
    const rest = infos.slice(1).map(async (info) => {
      const data = await (await fetch(
        `${this.midiDB}/json/${info.id}/${this.lang}.json`,
      )).json();
      this.complementTable(info, data);
      return data;
    });
    Promise.all(rest).then((dataset) => {
      for (const data of dataset) midiList.push(...data);
      this.setTable(midiList);
    });
  }

  filterTable(columnId, keyword) {
    this.table?.setFilter(columnId, keyword);
  }

  filterByInstrumentNumbers(numbers) {
    this.filterInstrumentNumbers = numbers ?? [];
    this.applyFilters();
  }

  filterByCentury(century) {
    this.filterCentury = century ?? null;
    this.applyFilters();
  }

  filterByComposer(match) {
    this.filterComposerMatch = match ?? null;
    this.applyFilters();
  }

  /**
   * Apply instrument + century + composer filters together.
   * Century is derived from the composer's birth year (`born`).
   */
  applyFilters() {
    if (!this.table || !this.fullData) return;
    const targetNumbers = this.filterInstrumentNumbers.length > 0
      ? new Set(this.filterInstrumentNumbers)
      : null;
    const century = this.filterCentury;
    const composerMatch = this.filterComposerMatch;

    if (!targetNumbers && century == null && !composerMatch) {
      this.table.setData(this.fullData);
      return;
    }

    const filtered = this.fullData.filter((row) => {
      if (composerMatch) {
        const c = row.composer || "";
        if (!c.includes(composerMatch) && c !== composerMatch) return false;
      }
      if (century != null) {
        const rowCentury = centuryFromBorn(row.born);
        if (rowCentury !== century) return false;
      }
      if (targetNumbers) {
        const rowNumbers = parseInstrumentNumbers(row.instruments);
        if (!rowNumbers.some((n) => targetNumbers.has(n))) return false;
      }
      return true;
    });
    this.table.setData(filtered);
  }

  renderCollectionSelector() {
    const root = this.collectionsContainer;
    root.innerHTML = "";
    let checkedRadio = null;
    this.collections.forEach((collection) => {
      const id = `midiLibraryCollection-${collection.id}`;

      const radio = document.createElement("input");
      radio.type = "radio";
      radio.className = "btn-check";
      radio.name = "midi-library-collection-filter";
      radio.id = id;
      radio.autocomplete = "off";

      const label = document.createElement("label");
      switch (collection.status) {
        case "CLOSED":
          label.className = "btn btn-sm btn-outline-secondary";
          break;
        case "MOVED":
          label.className = "btn btn-sm btn-outline-danger";
          break;
        default:
          if (collection.web.startsWith("https")) {
            label.className = "btn btn-sm btn-outline-primary";
          } else {
            label.className = "btn btn-sm btn-outline-info";
          }
      }
      label.htmlFor = id;
      label.textContent = collection.name;

      radio.addEventListener("click", () => {
        if (radio === checkedRadio) {
          radio.checked = false;
          checkedRadio = null;
          this.filterTable("collection", "");
        } else {
          checkedRadio = radio;
          this.filterTable("collection", collection.name);
        }
        this.table?.resetColumnWidths();
      });

      root.appendChild(radio);
      root.appendChild(label);
    });
  }

  renderInstrumentButtons() {
    const root = this.instrumentsContainer;
    root.innerHTML = "";
    let checkedRadio = null;
    this.instrumentGroups.forEach((group, i) => {
      const id = `midiLibraryInstrument-${i}`;

      const radio = document.createElement("input");
      radio.type = "radio";
      radio.className = "btn-check";
      radio.name = "midi-library-instrument-filter";
      radio.id = id;
      radio.autocomplete = "off";

      const label = document.createElement("label");
      label.className = "btn btn-sm btn-outline-info";
      label.htmlFor = id;
      label.textContent = group.label;

      radio.addEventListener("click", () => {
        if (radio === checkedRadio) {
          radio.checked = false;
          checkedRadio = null;
          this.filterByInstrumentNumbers([]);
        } else {
          checkedRadio = radio;
          this.filterByInstrumentNumbers(group.numbers);
        }
        this.table?.resetColumnWidths();
      });

      root.appendChild(radio);
      root.appendChild(label);
    });
  }

  renderToolbar(row, td) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-sm p-0 midi-library-select-button";
    button.innerHTML = ICON_SELECT;
    button.addEventListener("click", () => this.handleSelect(row, button));
    td.appendChild(button);

    if (this.showExternalApps) {
      const externalButton = document.createElement("button");
      externalButton.type = "button";
      externalButton.className =
        "btn btn-sm p-0 ms-1 midi-library-external-button";
      externalButton.title = this.externalAppLabel;
      externalButton.setAttribute("aria-label", this.externalAppLabel);
      externalButton.innerHTML = ICON_EXTERNAL;
      externalButton.addEventListener("click", () => this.onExternalApp(row));
      td.appendChild(externalButton);
    }
  }

  /**
   * Build the URL used to open `row` in an external app.
   * 短縮形式: ?c=<collectionId>&i=<index>&title=... を共通で付ける。
   * ファイル本体の URL は呼び出し側（ExternalAppModal.buildHref）が
   * url / q / mxl など受け側が期待するパラメータ名で別途セットする。
   * classical など別 DB のときだけ &db=c を付ける。
   *
   * @param {string} appURL - Base URL of the external app
   * @param {object} row - Table row of the selected MIDI/score
   * @param {string} [_urlParam] - 互換のため残す（未使用）
   */
  toExternalAppURL(appURL, row, _urlParam = "url") {
    const url = new URL(appURL, globalThis.location.href);
    const collectionId = row.collectionId ||
      String(row.file || "").split("/")[0] || "";
    const index = Number.isInteger(row.index) ? row.index : 0;
    url.searchParams.set("c", collectionId);
    url.searchParams.set("i", String(index));
    if (this.midiDB && !this.midiDB.includes("midi-db.pages.dev")) {
      url.searchParams.set("db", "c");
    }
    if (row.title) url.searchParams.set("title", row.title);
    return url.href;
  }

  async handleSelect(row) {
    this.setActiveRow(row);
    await this.onSelect(row);
  }

  setActiveRow(row) {
    if (this.activeButton) {
      this.activeButton.innerHTML = ICON_SELECT;
      this.activeButton.closest("tr")?.classList.remove(
        "midi-library-row-active",
      );
    }
    this.activeRow = row;
    this.activeButton = row ? this.findButton(row) : null;
    this.activeButton?.closest("tr")?.classList.add("midi-library-row-active");
  }

  setPlayState(state) {
    const use = this.activeButton;
    if (!use) return;
    use.innerHTML = state === "playing"
      ? ICON_PLAYING
      : state === "paused"
      ? ICON_PAUSED
      : ICON_SELECT;
  }

  findButton(row) {
    if (!this.table) return null;
    const data = this.table.getDisplayData();
    const index = data.indexOf(row);
    if (index === -1) return null;
    const page = this.table.getPageForIndex(index);
    if (this.table.pagination && this.table.pagination.currentPage !== page) {
      this.table.pagination.goToPage(page);
    }
    const tr = this.table.getRowElement(index);
    return tr?.querySelector(".midi-library-select-button") ?? null;
  }

  getDisplayData() {
    return this.table?.getDisplayData() ?? [];
  }

  toLicense(text, filePath) {
    if (!text) {
      const id = filePath.split("/")[0];
      text = this.collections.get(id)?.license;
    }
    if (!text) return "";
    try {
      new URL(text);
      return toLink(text, "Custom");
    } catch {
      return text;
    }
  }

  toWeb(filePath) {
    const id = filePath.split("/")[0];
    const collection = this.collections.get(id);
    return toLink(collection?.web, collection?.name ?? filePath);
  }

  buildColumns() {
    return [
      {
        id: "_toolbar",
        name: "",
        visible: true,
        width: this.showExternalApps ? 52 : 28,
        searchPlaceholder: false,
        render: (row, td) => this.renderToolbar(row, td),
      },
      {
        id: "composer",
        name: "Composer",
        visible: true,
        searchPlaceholder: "Search composer...",
      },
      { id: "born", name: "Born", visible: false, searchPlaceholder: "1950" },
      { id: "died", name: "Died", visible: false, searchPlaceholder: "1990" },
      { id: "date", name: "Date", visible: false, searchPlaceholder: "2020" },
      {
        id: "country",
        name: "Country",
        visible: false,
        searchPlaceholder: "Search country...",
      },
      {
        id: "title",
        name: "Title",
        visible: true,
        searchPlaceholder: "Search title...",
      },
      {
        id: "opus",
        name: "Opus",
        visible: false,
        searchPlaceholder: "Search opus...",
      },
      {
        id: "lyricist",
        name: "Lyricist",
        visible: false,
        searchPlaceholder: "Search lyricist...",
      },
      {
        id: "instruments",
        name: "Instruments",
        visible: false,
        searchPlaceholder: "Search instruments...",
      },
      {
        id: "style",
        name: "Style",
        visible: false,
        searchPlaceholder: "Search style...",
      },
      {
        id: "arranger",
        name: "Arranger",
        visible: false,
        searchPlaceholder: "Search arranger...",
      },
      {
        id: "source",
        name: "Source",
        visible: false,
        searchPlaceholder: "Search source...",
      },
      {
        id: "maintainer",
        name: "Maintainer",
        visible: false,
        searchPlaceholder: "Search maintainer...",
      },
      {
        id: "file",
        name: "ID",
        visible: false,
        searchPlaceholder: "Search ID...",
      },
      { id: "time", name: "Time", visible: true, searchPlaceholder: "00:00" },
      {
        id: "difficulty",
        name: "Difficulty",
        visible: false,
        searchPlaceholder: "50",
      },
      { id: "bpm", name: "BPM", visible: false, searchPlaceholder: "120" },
      {
        id: "license",
        name: "License",
        visible: true,
        searchPlaceholder: "Search license...",
        render: (row, td) => {
          td.innerHTML = this.toLicense(row.license, row.file);
        },
      },
      {
        id: "email",
        name: "Email",
        visible: false,
        searchPlaceholder: "Search e-mail...",
      },
      {
        id: "collection",
        name: "HP",
        visible: true,
        searchPlaceholder: "Search HP...",
        datalist: true,
        render: (row, td) => {
          td.innerHTML = this.toWeb(row.file);
        },
      },
    ];
  }

  /**
   * On tablets the native datalist dropdown indicator is often hidden.
   * Add an explicit button that opens a simple selectable list so users can
   * see the collection (HP) suggestions list.
   */
  enhanceDatalistSearchInputs() {
    if (!this.tableContainer) return;
    const inputs = this.tableContainer.querySelectorAll(
      "thead input[data-column-id][list]",
    );
    inputs.forEach((input) => {
      if (input.dataset.midiLibraryPickerEnhanced) return;
      input.dataset.midiLibraryPickerEnhanced = "1";

      const th = input.closest("th");
      if (!th) return;

      const wrapper = document.createElement("div");
      wrapper.className = "d-flex align-items-center gap-1";
      wrapper.style.minWidth = "0";

      input.classList.add("flex-grow-1");
      input.style.minWidth = "0";
      th.insertBefore(wrapper, input);
      wrapper.appendChild(input);

      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-sm p-0 midi-library-datalist-picker";
      button.title = "Show suggestions";
      button.setAttribute("aria-label", "Show suggestions");
      button.innerHTML = ICON_DATALIST;
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        input.value = "";
        // TODO: iOS is not supported, and it's difficult to use on other OS as well.
        // input.showPicker();
        this.showDatalist(input);
      });
      wrapper.appendChild(button);
    });
  }

  closeDatalist() {
    if (this.datalistMenu) {
      this.datalistMenu.remove();
      this.datalistMenu = null;
    }
    if (this.handleDatalistOutsideClick) {
      document.removeEventListener("click", this.handleDatalistOutsideClick);
      this.handleDatalistOutsideClick = null;
    }
  }

  /**
   * Simple dropdown for selecting a value from the input's associated
   * <datalist>. Used instead of input.showPicker(), which is unreliable
   * on iOS and inconsistent across other browsers too.
   */
  showDatalist(input) {
    this.closeDatalist();

    const datalist = input.list;
    if (!datalist) return;

    const options = [];
    for (let i = 0; i < datalist.options.length; i++) {
      const value = datalist.options[i].value;
      if (value) options.push(value);
    }
    if (options.length === 0) return;

    const viewportWidth = document.documentElement.clientWidth;
    const menuMargin = 8;
    const maxMenuWidth = viewportWidth - menuMargin * 2;
    const minMenuWidth = 200;
    const menuWidth = Math.min(
      Math.max(input.offsetWidth, minMenuWidth),
      maxMenuWidth,
    );

    const menu = document.createElement("div");
    menu.className = "list-group midi-library-datalist-menu shadow-sm";
    menu.style.position = "absolute";
    menu.style.zIndex = "10000";
    menu.style.maxHeight = "240px";
    menu.style.overflowY = "auto";
    menu.style.width = `${menuWidth}px`;

    for (let i = 0; i < options.length; i++) {
      const value = options[i];
      const item = document.createElement("button");
      item.type = "button";
      item.className = "list-group-item list-group-item-action py-1 px-2";
      item.style.whiteSpace = "normal";
      item.style.wordBreak = "break-word";
      item.style.textAlign = "left";
      item.textContent = value;
      item.addEventListener("click", () => {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        this.closeDatalist();
      });
      menu.appendChild(item);
    }

    document.body.appendChild(menu);
    const rect = input.getBoundingClientRect();
    const maxLeft = viewportWidth - menuWidth - menuMargin;
    const left = Math.min(
      Math.max(rect.left, menuMargin),
      Math.max(maxLeft, menuMargin),
    );
    menu.style.top = `${rect.bottom + globalThis.scrollY}px`;
    menu.style.left = `${left + globalThis.scrollX}px`;

    this.datalistMenu = menu;
    this.handleDatalistOutsideClick = (event) => {
      if (!menu.contains(event.target) && event.target !== input) {
        this.closeDatalist();
      }
    };
    // Defer so the click that opened the menu doesn't immediately close it.
    setTimeout(() => {
      document.addEventListener("click", this.handleDatalistOutsideClick);
    }, 0);
  }

  setTable(data) {
    this.fullData = data;
    const columns = this.buildColumns();
    const table = new Table({
      data,
      columns,
      components: {
        columnSearch: { placeholder: "Search..." },
        columnSelector: this.columnsContainer
          ? { container: this.columnsContainer, render: defaultColumnSelector }
          : undefined,
        pagination: {
          pageSize: this.pageSize,
          maxPageButtons: 5,
          container: this.paginationContainer,
          render: defaultPagination,
        },
      },
    });
    const resizable = new Resizable(table);
    table.options.plugins = [
      resizable,
      new Sortable(table, { resizable }),
    ];
    table.render(this.tableContainer);
    this.table = table;

    // Re-run after full re-renders (column toggle rebuilds thead and drops
    // the datalist picker buttons that were injected into the old DOM).
    const originalUpdate = table.update.bind(table);
    table.update = () => {
      const result = originalUpdate();
      this.enhanceDatalistSearchInputs();
      return result;
    };

    this.enhanceDatalistSearchInputs();
    if (this.activeRow) this.setActiveRow(this.activeRow);
  }

  destroy() {
    this.closeDatalist();
    this.tableContainer.innerHTML = "";
    if (this.paginationContainer) this.paginationContainer.innerHTML = "";
    if (this.columnsContainer) this.columnsContainer.innerHTML = "";
    if (this.collectionsContainer) this.collectionsContainer.innerHTML = "";
    if (this.instrumentsContainer) this.instrumentsContainer.innerHTML = "";
    this.table = null;
    this.activeRow = null;
    this.activeButton = null;
  }
}
