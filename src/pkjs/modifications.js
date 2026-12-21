///////modifies the behaviour of the clay settings page
// Shared settings-page framework for astosia's watchfaces (see references/clay-settings-page.md).
// Taken from Tangent's modifications.js (5.5.0), the reference version. Clay serialises this
// whole function into the page, so it can't require() anything: copy this file in as the face's
// src/pkjs/modifications.js and fill in the parts marked  FACE:  below.
// (Phoenix vertical's copy: its preview mirrors main.c, day/night tabs as Phoenix Big, Tangent's place search.)
// This file is the source: edit it directly. Updates to the shared framework are merged into it by
// hand (the FACE: parts are this face's own), never regenerated over it.
//
// What it gives every face:
//   - a live preview pinned to the top of the page (position: sticky), tap or the corner icon to
//     switch it between 60% and full size (remembered), errors drawn on the preview itself
//   - tabs under the pinned preview, one group of settings at a time (remembered)
//   - landscape: the preview moves to a column on the left, the tabs stay pinned beside it
//   - "Preview watch model" (PreviewPlatformOverride) for when the watch isn't known
//   - a guard against web views "restoring" stale control values when the page reopens
//   - Android sliders that don't move when a scroll starts on them
//   - colour helpers: sunlight-corrected palette, Clay colour parsing, preset loading and
//     "My previous custom colours"
// Everything else (what the preview draws, show/hide rules) stays the face's own.

module.exports = function(minified) {
    var config = this;
    var $ = minified.$;
    var HTML = minified.HTML;

    // FACE: a short id for this face's own page storage (preview size, last tab). Never share
    // one between faces.
    var FACE_ID = "phoenixv";

    // =================================================================
    // Settings helpers
    // =================================================================
    var inputOf = function(item) { return item && item.$manipulatorTarget && item.$manipulatorTarget[0]; };
    var setVisible = function(item, visible) {
        if (!item) return;
        if (visible) item.show(); else item.hide();
    };
    var getVal = function(key, fallback) {
        var item = config.getItemByMessageKey(key);
        if (!item) return fallback;
        var v = item.get();
        return (v === undefined || v === null || v === '') ? fallback : v;
    };
    var getIntVal = function(key, fallback) {
        var v = parseInt(getVal(key, fallback), 10);
        return isNaN(v) ? fallback : v;
    };
    var getBoolVal = function(key, fallback) {
        var item = config.getItemByMessageKey(key);
        if (!item) return fallback;
        return !!item.get();
    };

    // =================================================================
    // Colours
    // =================================================================
    // Pebble's reflective LCD shows the 64-colour palette more muted than its nominal RGB. This is
    // the sunlight-corrected table (developer.rebble.io's colour picker): raw hex -> as on the watch.
    var SUNLIGHT_CORRECTED = {
        "000000": "000000", "000055": "001E41", "0000AA": "004387", "0000FF": "0068CA", "005500": "2B4A2C",
        "005555": "27514F", "0055AA": "16638D", "0055FF": "007DCE", "00AA00": "5E9860", "00AA55": "5C9B72",
        "00AAAA": "57A5A2", "00AAFF": "4CB4DB", "00FF00": "8EE391", "00FF55": "8EE69E", "00FFAA": "8AEBC0",
        "00FFFF": "84F5F1", "550000": "4A161B", "550055": "482748", "5500AA": "40488A", "5500FF": "2F6BCC",
        "555500": "564E36", "555555": "545454", "5555AA": "4F6790", "5555FF": "4180D0", "55AA00": "759A64",
        "55AA55": "759D76", "55AAAA": "71A6A4", "55AAFF": "69B5DD", "55FF00": "9EE594", "55FF55": "9DE7A0",
        "55FFAA": "9BECC2", "55FFFF": "95F6F2", "AA0000": "99353F", "AA0055": "983E5A", "AA00AA": "955694",
        "AA00FF": "8F74D2", "AA5500": "9D5B4D", "AA5555": "9D6064", "AA55AA": "9A7099", "AA55FF": "9587D5",
        "AAAA00": "AFA072", "AAAA55": "AEA382", "AAAAAA": "ABABAB", "AAAAFF": "A7BAE2", "AAFF00": "C9E89D",
        "AAFF55": "C9EAA7", "AAFFAA": "C7F0C8", "AAFFFF": "C3F9F7", "FF0000": "E35462", "FF0055": "E25874",
        "FF00AA": "E16AA3", "FF00FF": "DE83DC", "FF5500": "E66E6B", "FF5555": "E6727C", "FF55AA": "E37FA7",
        "FF55FF": "E194DF", "FFAA00": "F1AA86", "FFAA55": "F1AD93", "FFAAAA": "EFB5B8", "FFAAFF": "ECC3EB",
        "FFFF00": "FFEEAB", "FFFF55": "FFF1B5", "FFFFAA": "FFF6D3", "FFFFFF": "FFFFFF"
    };
    var applySunlightCorrection = function(hex) {
        if (!hex) return hex;
        var corrected = SUNLIGHT_CORRECTED[String(hex).replace('#', '').toUpperCase()];
        return corrected ? ('#' + corrected) : hex;
    };
    // A Clay colour value (number, "#RRGGBB" or "0xRRGGBB") -> "#RRGGBB", or fallback
    var parseClayColor = function(value, fallback) {
        if (value === undefined || value === null || value === '') return fallback;
        var hex = typeof value === 'number' ? value.toString(16) : String(value).replace(/^#|^0x/i, '');
        while (hex.length < 6) hex = '0' + hex;
        if (hex.length > 6) hex = hex.slice(-6);   // a stray alpha byte
        if (!/^[0-9a-fA-F]{6}$/.test(hex)) return fallback;
        return '#' + hex.toUpperCase();
    };
    var getColourVal = function(key, fallback) { return parseClayColor(getVal(key), fallback); };

    // FACE: the preset themes, the same as COLOUR_THEMES in the C code (the ids are ThemeSelect's
    // values; "cu" is custom). Field names are the face's own roles.
    // The colour themes: src/pkjs/themes.js, handed to the page by index.js (Clay's userData), so
    // editing themes.js changes the preview, the dropdowns and what the watch gets, all at once
    var PREVIEW_THEMES = (config.meta && config.meta.userData && config.meta.userData.themes) || { colour: [], bw: [] };
    // The watch's colour setting for each theme slot (as THEME_SLOTS in index.js)
    var THEME_SLOTS = {
        hourbg: ["FrameColor"], minbg: ["FrameColor2"], left: ["SideColor2"], right: ["SideColor1"],
        hour: ["HourColor"], min: ["MinColor"], steps: ["Text4Color"], day: ["Text3Color"], date: ["Text6Color"],
        temp: ["Text1Color"], wicon: ["Text5Color"], sun: ["Text2Color"]
    };
    var DAY_COLOUR_KEYS = [];
    Object.keys(THEME_SLOTS).forEach(function(slot) { DAY_COLOUR_KEYS = DAY_COLOUR_KEYS.concat(THEME_SLOTS[slot]); });
    var NIGHT_COLOUR_KEYS = DAY_COLOUR_KEYS.map(function(k) { return k + "N"; });
    var isBWPage = function() { return !!config.getItemByMessageKey("DayThemeBW"); };   // (Clay shows one of the pair)
    var themeKey = function(night) {
        return night ? (isBWPage() ? "NightThemeSelBW" : "NightThemeSel") : (isBWPage() ? "DayThemeBW" : "DayTheme");
    };
    var findTheme = function(bw, id) {
        var list = PREVIEW_THEMES[bw ? "bw" : "colour"] || [];
        for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
        return null;
    };
    // A theme's colours by setting name ("#RRGGBB"), night keys ending in N
    // A slot a theme leaves out borrows another (as index.js): left and right bars default to side
    var THEME_FALLBACKS = { left: "side", right: "side" };
    var themeColours = function(theme, night) {
        var out = {};
        Object.keys(THEME_SLOTS).forEach(function(slot) {
            var value = theme[slot] !== undefined ? theme[slot] : theme[THEME_FALLBACKS[slot]];
            if (value === undefined) return;
            THEME_SLOTS[slot].forEach(function(k) { out[k + (night ? "N" : "")] = "#" + value; });
        });
        return out;
    };

    // ---- Custom colours: this face shows them per day/night (initFaceRules), not with the
    // framework's single theme select
    var THEME_SELECT_KEYS = [];
    var CUSTOM_COLOUR_IDS = [];
    var PRESET_TO_CUSTOM = {};
    var BW_CUSTOM_KEYS = [];
    var CUSTOM_COLOUR_KEYS = [];

    var updateCustomColourVisibility = function() {
        var isCustom = THEME_SELECT_KEYS.some(function(key) {
            var item = config.getItemByMessageKey(key);
            return item && item.get() === "cu";
        });
        CUSTOM_COLOUR_IDS.forEach(function(id) { setVisible(config.getItemById(id), isCustom); });
        CUSTOM_COLOUR_KEYS.forEach(function(key) { setVisible(config.getItemByMessageKey(key), isCustom); });
    };

    // "Load colours from a preset" for day and for night, colour and B&W pages; each set has its own
    // "My previous custom colours"
    var presetLoader = function(id, set, night, bw) {
        return { id: id, set: set, keys: night ? NIGHT_COLOUR_KEYS : DAY_COLOUR_KEYS,
                 colours: function(themeId) { var t = findTheme(bw, themeId); return t ? themeColours(t, night) : null; } };
    };
    var PRESET_LOADERS = [
        presetLoader("DAY_LOAD_PRESET", "day", false, false),
        presetLoader("NIGHT_LOAD_PRESET", "night", true, false),
        presetLoader("DAY_LOAD_PRESET_BW", "daybw", false, true),
        presetLoader("NIGHT_LOAD_PRESET_BW", "nightbw", true, true)
    ];

    // "My previous custom colours": the custom colours as you last set them yourself, kept in the
    // hidden, phone-only CustomColourMemory setting (kept per watch by watch_settings.js), so loading
    // a preset can be undone. Colours set by loading a preset don't count.
    var loadingPreset = false;
    var readColourMemory = function() {
        var item = config.getItemByMessageKey("CustomColourMemory");
        try { return JSON.parse((item && item.get()) || "{}") || {}; } catch (err) { return {}; }
    };
    var rememberCustomColours = function(loader) {
        if (loadingPreset) return;
        var item = config.getItemByMessageKey("CustomColourMemory");
        if (!item) return;
        var memory = readColourMemory(), mine = {};
        loader.keys.forEach(function(k) {
            var it = config.getItemByMessageKey(k);
            if (it) mine[k] = it.get();
        });
        memory[loader.set] = mine;
        item.set(JSON.stringify(memory));
    };
    var loadPreset = function(loader) {
        var pick = config.getItemById(loader.id);
        var choice = pick && pick.get();
        if (!choice) return;
        var values = choice === "mine" ? readColourMemory()[loader.set] : loader.colours(choice);
        if (values) {
            loadingPreset = true;
            try {
                Object.keys(values).forEach(function(k) {
                    var it = config.getItemByMessageKey(k), v = values[k];
                    if (!it || v === undefined || v === null) return;
                    it.set(typeof v === 'number' ? v : parseInt(String(v).replace(/^#|^0x/i, ''), 16));
                });
            } finally {
                loadingPreset = false;
            }
        }
        pick.set("");   // back to "Choose a preset...", ready for another
    };
    var initPresetLoaders = function() {
        var memoryItem = config.getItemByMessageKey("CustomColourMemory");
        if (memoryItem) memoryItem.hide();
        PRESET_LOADERS.forEach(function(loader) {
            var pick = config.getItemById(loader.id);
            if (!pick) return;   // (only one of the two is on any watch's page)
            if (!readColourMemory()[loader.set]) rememberCustomColours(loader);   // last saved = yours
            pick.on('change', function() { loadPreset(loader); });
            loader.keys.forEach(function(k) {
                var it = config.getItemByMessageKey(k);
                if (it) it.on('change', function() { rememberCustomColours(loader); });
            });
        });
    };

    // =================================================================
    // Live preview
    // =================================================================
    // FACE: each watch's screen. geom picks the face's per-platform layout block (UIConfig in C).
    var PREVIEW_SCREENS = {
        aplite:  { w: 144, h: 168, round: false, bw: true,  geom: "rect" },
        basalt:  { w: 144, h: 168, round: false, bw: false, geom: "rect" },
        chalk:   { w: 180, h: 180, round: true,  bw: false, geom: "round" },
        diorite: { w: 144, h: 168, round: false, bw: true,  geom: "rect" },
        emery:   { w: 200, h: 228, round: false, bw: false, geom: "emery", big: true },
        flint:   { w: 144, h: 168, round: false, bw: true,  geom: "rect" },
        gabbro:  { w: 260, h: 260, round: true,  bw: false, geom: "gabbro", big: true }
    };
    // The watch the preview shows: "Preview watch model" if set, else the connected watch
    var getPreviewScreen = function() {
        var override = getVal("PreviewPlatformOverride", "auto");
        if (override !== "auto" && PREVIEW_SCREENS[override]) return PREVIEW_SCREENS[override];
        var info = config.meta && config.meta.activeWatchInfo;
        return PREVIEW_SCREENS[info && info.platform] || PREVIEW_SCREENS.basalt;
    };

    // FACE: everything the preview needs from the page. Keep w, h and round.
    // The colour settings of main.c, day (key) and night (key + "N")
    var COLOUR_ROLES = {
        hourBand: "FrameColor", minuteBand: "FrameColor2", rightBand: "SideColor1", leftBand: "SideColor2",
        hour: "HourColor", minute: "MinColor", weather: "Text1Color", wind: "Text5Color",
        day: "Text3Color", date: "Text6Color", steps: "Text4Color", sun: "Text2Color"
    };
    var DAY_DEFAULTS = { FrameColor: "#000000", FrameColor2: "#000000", SideColor1: "#000000", SideColor2: "#000000",
                         HourColor: "#00FFFF", MinColor: "#FFFFAA" };

    // ---- Day or night in the preview: a Day/Night switch under the preview picks. Opening the
    // Day tab sets it to Day and the Night tab to Night, and it can be flipped there to compare.
    // On the other tabs it's shown only while the night theme is on (otherwise the preview is
    // day). The switch is remembered on this phone.
    var NIGHT_STORE = FACE_ID + "PreviewNight";
    var currentTabName = "";
    var nightPreview = false;
    try { nightPreview = window.localStorage.getItem(NIGHT_STORE) === "1"; } catch (e) { /* day */ }
    var previewSwitch = null;
    var onDayNightTab = function() { return currentTabName === "Day" || currentTabName === "Night"; };
    var previewIsNight = function() {
        if (onDayNightTab()) return nightPreview;   // (the Night tab can show night colours before the theme is on)
        return nightPreview && getBoolVal("NightTheme", false);
    };
    var updateSwitch = function() {
        if (!previewSwitch) return;
        var show = onDayNightTab() || getBoolVal("NightTheme", false);
        previewSwitch.style.display = show ? "flex" : "none";
        var btns = previewSwitch.querySelectorAll("button");
        btns[0].className = FACE_ID + "-sw" + (nightPreview ? "" : " on");
        btns[1].className = FACE_ID + "-sw" + (nightPreview ? " on" : "");
    };

    var getPreviewModel = function() {
        var screen = getPreviewScreen();
        var night = previewIsNight();
        var c = {};
        // The chosen theme's colours, or the pickers' with Custom
        var bw = isBWPage();
        var id = getVal(themeKey(night), night ? (bw ? "wh" : "nr") : (bw ? "bk" : "cs"));
        var theme = id !== "cu" ? findTheme(bw, id) : null;
        var fromTheme = theme ? themeColours(theme, night) : null;
        Object.keys(COLOUR_ROLES).forEach(function(role) {
            var key = COLOUR_ROLES[role] + (night ? "N" : "");
            var fallback = night ? "#000000" : (DAY_DEFAULTS[key] || "#FFFFFF");
            if (night && /^(Frame|Side)/.test(key)) fallback = "#FFFFFF";
            var hex = fromTheme ? fromTheme[key] : getColourVal(key, fallback);
            c[role] = screen.bw ? hex : applySunlightCorrection(hex);
        });
        return { w: screen.w, h: screen.h, round: screen.round, bw: screen.bw, big: !!screen.big, geom: screen.geom,
                 colours: c, night: night,
                 weather: getBoolVal("UseWeather", true),
                 steps: !getBoolVal("HealthOff", true) && screen !== PREVIEW_SCREENS.aplite };
    };

    // main.c's layout: the rect (144x168) or round (180x180) numbers, scaled for emery and gabbro
    // exactly as the C macros LX/LY and R() do (integer division)
    var layoutFor = function(geom) {
        var LX = function(v) { return v; }, LY = LX;
        if (geom === "emery") {
            LX = function(v) { return Math.floor((v * 200 + 72) / 144); };
            LY = function(v) { return Math.floor((v * 228 + 84) / 168); };
        } else if (geom === "gabbro") {
            LX = function(v) { return Math.floor((v * 13 + 4) / 9); };
            LY = LX;
        }
        var R = function(x, y, w, h) { return { x: LX(x), y: LY(y), w: LX(x + w) - LX(x), h: LY(y + h) - LY(y) }; };
        if (geom === "round" || geom === "gabbro") {
            return {
                hourBand: R(56, 0, 68, 90), minuteBand: R(56, 90, 68, 90), rightBand: R(124, 0, 56, 180), leftBand: R(0, 0, 56, 180),
                windKtsNow: R(150, 49, 28, 20), windDirNow: R(150, 67, 28, 20), temp: R(122, 34, 38, 20), iconNow: R(122, 56, 38, 40),
                tempHi: R(122, 78, 38, 20), iconFore: R(122, 100, 38, 40), tempLow: R(122, 122, 38, 20),
                windDirAve: R(150, 93, 28, 20), windKtsAve: R(150, 109, 28, 20),
                date: R(22, 26, 32, 40), date2: R(22, 38, 32, 40), sunset: R(0, 122, 54, 20), sunsetIcon: R(28, 104, 28, 20),
                moon: R(28, 139, 28, 20), steps: R(0, 78, 50, 20), battery: R(22, 66, 32, 20),
                hourX: LX(90), hourY: LY(46), minX: LX(90), minY: LY(131), timeSize: LY(96),
                sunsetAlign: "right", stepsAlign: "right", round: true
            };
        }
        return {
            hourBand: R(38, 0, 68, 84), minuteBand: R(38, 84, 68, 84), rightBand: R(106, 0, 38, 168), leftBand: R(0, 0, 38, 168),
            windKtsNow: R(106, 0, 38, 20), windDirNow: R(106, 16, 38, 20), temp: R(106, 28, 38, 20), iconNow: R(106, 50, 38, 40),
            tempHi: R(106, 72, 38, 20), iconFore: R(106, 94, 38, 40), tempLow: R(106, 116, 38, 20),
            windDirAve: R(106, 134, 38, 20), windKtsAve: R(106, 148, 38, 20),
            date: R(0, 0, 38, 16), date2: R(0, 16, 38, 40), sunset: R(0, 72, 38, 20), sunsetIcon: R(0, 54, 38, 20),
            moon: R(0, 94, 38, 20), steps: R(0, 134, 38, 20), battery: R(0, 152, 38, 20),
            hourX: LX(72), hourY: LY(40), minX: LX(72), minY: LY(125), timeSize: LY(96),
            sunsetAlign: "center", stepsAlign: "center", round: false
        };
    };

    // FACE: draws the face at the watch's own pixel size (ctx is already scaled). Mirror the C
    // drawing procs: same geometry, the same integer maths, fixed sample values (10:08, ...).
    // Fixed sample values, so screenshots compare. Day: 9:08 (09:08 with the leading zero), sunset 17:12, partly cloudy.
    // Night: 2:38 (02:38), sunrise 07:43, partly cloudy at night. Both: Wed 30, 80%, 21 (25 | 12), wind 12 / 9.
    var paintPreview = function(ctx, m, scale) {
        var L = layoutFor(m.geom);
        var c = m.colours;
        var night = m.night;
        // The fonts main.c picks (small watches / emery and gabbro), from PEBBLE_FONTS
        var F = m.big ? { date: "G24B", date2: "G28B", battery: "G18", sunset: "G24B",
                          weather: "G24B", steps: "G24B", wind: "G24", icon: "WI24", moon: "WI24" }
                      : { date: "G18B", date2: "G28B", battery: "G14", sunset: "G18B",
                          weather: "G18B", steps: "G18B", wind: "G18", icon: "WI18", moon: "WI20" };
        var fill = function(r, colour) { ctx.fillStyle = colour; ctx.fillRect(r.x, r.y, r.w, r.h); };
        var text = function(str, font, r, colour, align) { pebbleText(ctx, str, font, r, colour, align || "center"); };

        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, m.w, m.h);
        fill(L.hourBand, c.hourBand);
        fill(L.minuteBand, c.minuteBand);
        fill(L.rightBand, c.rightBand);
        fill(L.leftBand, c.leftBand);

        if (m.weather) {
            text("21", F.weather, L.temp, c.weather);
            text("25", F.weather, L.tempHi, c.weather);
            text("12", F.weather, L.tempLow, c.weather);
            text(night ? NIGHT_ICON : "\uF002", F.icon, L.iconNow, c.weather);
            text("\uF019", F.icon, L.iconFore, c.weather);   // (the forecast always uses the day icon)
            text("\uF088", F.icon, L.windDirNow, c.wind);
            text("12", F.wind, L.windKtsNow, c.wind);
            text("\uF04D", F.icon, L.windDirAve, c.wind);
            text("9", F.wind, L.windKtsAve, c.wind);
        }

        text(night ? "\uF051" : "\uF052", F.icon, L.sunsetIcon, c.sun);
        text(night ? "07:43" : "17:12", F.sunset, L.sunset, c.sun, L.sunsetAlign);
        text("\uF09F", F.moon, L.moon, c.sun);
        text("WED", F.date, L.date, c.day);
        text("80%", F.battery, L.battery, c.day);
        text("30", F.date2, L.date2, c.date);
        if (m.steps) text(L.round ? "5,234" : "5.2k", F.steps, L.steps, c.steps, L.stepsAlign);

        fctxText(ctx, previewHour(night ? 2 : 9), "TIME", L.hourX, L.hourY, L.timeSize, c.hour, "center", "middle");
        fctxText(ctx, night ? "38" : "08", "TIME", L.minX, L.minY, L.timeSize, c.minute, "center", "middle");
    };

    // FACE: every setting that visibly changes the preview
    var PREVIEW_WATCHED_KEYS = ["PreviewPlatformOverride", "NightTheme", "AddZero12h", "UseWeather", "HealthOff", "DayTheme", "DayThemeBW", "NightThemeSel", "NightThemeSelBW"].concat(
        Object.keys(COLOUR_ROLES).map(function(r) { return COLOUR_ROLES[r]; }),
        Object.keys(COLOUR_ROLES).map(function(r) { return COLOUR_ROLES[r] + "N"; }));
    // FACE: text boxes to redraw on as the user types (they only send 'change' on losing focus)
    var PREVIEW_TYPED_KEYS = [];

    // FACE (optional, prefer PEBBLE_FONTS below): phone fonts as base64 woff2 subsets.
    // [{ family: "MyFacePreview", b64: "..." }]. Leave empty to use system fonts.
    var PREVIEW_FONTS = [];
    // ---- The watch's own fonts (references/clay-settings-page.md, "Fonts that match the watch").
    // FACE: paste scripts/preview_fonts.py's output here. Bitmap fonts (system Gothic/LECO and the
    // face's own TTF resources) are drawn with pebbleText, fctx fonts with fctxText. Prefer these to
    // PREVIEW_FONTS: a phone font is never quite the watch's (size, weight, spacing, position).
    // The watch's own glyphs for the preview: src/pkjs/preview_fonts.json, made by
    // tools/preview_fonts.py (see tools/README.md) and handed over by index.js as Clay's userData
    var PEBBLE_FONTS = (config.meta && config.meta.userData && config.meta.userData.fonts) || {};
    // Partly cloudy at night: the standard table's row 106 (OWM 802, night)
    var NIGHT_ICON = "\uF086";

    // Text as graphics_draw_text draws it: the watch's glyph bitmaps, the line's top at the box's
    // top, centred or right-aligned by whole pixels (as text_layout.c's prv_line_justify does).
    // Characters past the box's width aren't drawn: the watch wraps them onto a line the box has
    // no room for. Characters missing from PEBBLE_FONTS are skipped: add them to the spec.
    var pebbleText = function(ctx, str, fontName, r, colour, align) {
        var font = PEBBLE_FONTS[fontName];
        if (!font) return;
        var glyphs = [], width = 0, i;
        for (i = 0; i < str.length; i++) {
            var g = font.glyphs[str[i]];
            if (!g) continue;
            if (width + g[4] > r.w && glyphs.length) break;
            glyphs.push(g);
            width += g[4];
        }
        var x = r.x;
        if (align === "right") x += r.w - width;
        else if (align !== "left") x += Math.floor((r.w - width) / 2);
        ctx.fillStyle = colour;
        glyphs.forEach(function(g) {
            var w = g[0], h = g[1], rowNibbles = Math.ceil(w / 4), bits = g[5];
            for (var y = 0; y < h; y++) {
                for (var gx = 0; gx < w; gx++) {
                    var nib = parseInt(bits.charAt(y * rowNibbles + (gx >> 2)), 16);
                    if (nib & (8 >> (gx & 3))) ctx.fillRect(x + g[2] + gx, r.y + g[3] + y, 1, 1);
                }
            }
            x += g[4];
        });
    };

    // An fctx font at em height px, as fctx_draw_string draws it: centred on x (align "left" /
    // "right" also work) and anchored on y ("middle" = FTextAnchorMiddle, "baseline", "top").
    var fctxText = function(ctx, str, fontName, x, y, px, colour, align, anchor) {
        var font = PEBBLE_FONTS[fontName];
        if (!font) return;
        var width = 0, i, g;
        for (i = 0; i < str.length; i++) { g = font.glyphs[str[i]]; if (g) width += g.adv; }
        var dx = align === "left" ? 0 : align === "right" ? -width : -width / 2;
        var dy = anchor === "baseline" ? 0 : anchor === "top" ? font.ascent : font.ascent / 2;
        ctx.fillStyle = colour;
        if (typeof Path2D === "undefined") {   // (very old web views)
            ctx.font = "bold " + px + "px sans-serif";
            ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
            ctx.fillText(str, x + dx * px, y + dy * px);
            return;
        }
        ctx.save();
        ctx.translate(x + dx * px, y + dy * px);
        ctx.scale(px, px);
        for (i = 0; i < str.length; i++) {
            g = font.glyphs[str[i]];
            if (!g) continue;
            ctx.fill(new Path2D(g.d));
            ctx.translate(g.adv, 0);
        }
        ctx.restore();
    };

    var previewFontsReady = null;
    var loadPreviewFonts = function() {
        if (previewFontsReady) return previewFontsReady;
        if (!PREVIEW_FONTS.length || typeof FontFace === 'undefined' || !document.fonts) {
            previewFontsReady = Promise.resolve();
            return previewFontsReady;
        }
        previewFontsReady = Promise.all(PREVIEW_FONTS.map(function(f) {
            return new FontFace(f.family, "url(data:font/woff2;base64," + f.b64 + ")").load();
        })).then(function(faces) {
            faces.forEach(function(face) { document.fonts.add(face); });
        }).catch(function(err) {
            console.error("Preview font load failed, falling back to system fonts:", err);
        });
        return previewFontsReady;
    };

    // ---- Canvas placement ----
    // Every "text" item in config.js whose id starts with WATCH_PREVIEW becomes a preview canvas.
    // The first is pinned to the top of the page: moved out of its "text" item (whose small box
    // would leave it no room to stay put) to sit directly in Clay's page-long <form>, with
    // position: sticky. If the web view takes that, the other previews are hidden; if not, they
    // stay spread down the page.
    var PREVIEW_ANCHOR_IDS = ["WATCH_PREVIEW", "WATCH_PREVIEW_2", "WATCH_PREVIEW_3", "WATCH_PREVIEW_4"];   // (older Clay)
    var getPreviewAnchorIds = function() {
        if (typeof config.getAllItems !== 'function') return PREVIEW_ANCHOR_IDS;
        var ids = [];
        config.getAllItems().forEach(function(item) {
            if (item.id && /^WATCH_PREVIEW/.test(item.id) && ids.indexOf(item.id) === -1) ids.push(item.id);
        });
        return ids;
    };

    var previewInstances = [];   // [{ id, canvas, ctx, pinned, sizeIcon }]
    var previewBuiltIds = [];
    var stickyPreview = false;
    var PREVIEW_SMALL_PCT = 60;   // the pinned preview's size, folded
    var previewSmall = true;
    try { previewSmall = window.localStorage.getItem(FACE_ID + "PreviewFull") !== "1"; } catch (e) { /* default */ }

    var sizeIconSvg = function(d) {
        return '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="#FFFFFF" stroke-width="2" ' +
               'stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>';
    };
    var SIZE_ICON_EXPAND = sizeIconSvg("M12 3h5v5M17 3l-6 6M8 17H3v-5M3 17l6-6");
    var SIZE_ICON_SHRINK = sizeIconSvg("M16 9h-5V4M11 9l6-6M4 11h5v5M9 11l-6 6");
    var previewCssWidth = function(inst, w) {
        return inst.pinned && previewSmall ? Math.round(w * PREVIEW_SMALL_PCT / 100) : w;
    };

    // Moves the first preview's wrapper to the top of the form and pins it. True if it pinned.
    var pinPreview = function(wrapper, item) {
        var form = document.getElementById ? document.getElementById("main-form") : null;
        if (!form || !wrapper.style || !window.getComputedStyle) return false;
        var top = wrapper;
        while (top && top.parentNode !== form) top = top.parentNode;
        if (!top) return false;
        wrapper.style.position = '-webkit-sticky';
        wrapper.style.position = 'sticky';
        wrapper.style.top = '0';
        wrapper.style.zIndex = '50';   // under the colour picker (100)
        wrapper.style.padding = '8px 0';
        var bodyStyle = window.getComputedStyle(document.body);   // full width, over the body's padding
        wrapper.style.marginLeft = '-' + bodyStyle.paddingLeft;
        wrapper.style.marginRight = '-' + bodyStyle.paddingRight;
        wrapper.style.background = bodyStyle.backgroundColor || '#333333';
        wrapper.style.boxShadow = '0 2px 6px rgba(0, 0, 0, 0.5)';
        form.insertBefore(wrapper, top);
        var pos = window.getComputedStyle(wrapper).position;
        if (pos !== 'sticky' && pos !== '-webkit-sticky') return false;
        if (item) item.hide();   // the anchor's now-empty box
        return true;
    };

    var ensurePreviewCanvases = function() {
        var anchorIds = getPreviewAnchorIds();
        var spares = [];
        for (var i = 0; i < anchorIds.length; i++) {
            var id = anchorIds[i];
            if (previewBuiltIds.indexOf(id) >= 0) continue;
            // A "text" item's id is a ClayItem property, not an HTML id: go through its
            // $manipulatorTarget (the inner <p>)
            var anchor = config.getItemById(id);
            var container = anchor && anchor.$manipulatorTarget ? (anchor.$manipulatorTarget[0] || anchor.$manipulatorTarget) : null;
            if (!container || !container.parentNode) continue;   // not in this watch's page

            var wrapper = document.createElement('div');
            wrapper.style.display = 'flex';
            wrapper.style.justifyContent = 'center';
            wrapper.style.padding = '12px 0';
            var canvas = document.createElement('canvas');
            canvas.style.height = 'auto';
            canvas.style.maxWidth = '100%';
            canvas.style.border = '1px solid #888';
            wrapper.appendChild(canvas);
            container.parentNode.replaceChild(wrapper, container);

            previewBuiltIds.push(id);
            var inst = { id: id, canvas: canvas, ctx: canvas.getContext('2d'), pinned: false };
            if (previewBuiltIds.length === 1) {
                var pinned = false;
                try { pinned = pinPreview(wrapper, anchor); } catch (e) { console.error("Couldn't pin the preview:", e); }
                if (pinned) {
                    stickyPreview = inst.pinned = true;
                    var toggleSize = function() {
                        previewSmall = !previewSmall;
                        try { window.localStorage.setItem(FACE_ID + "PreviewFull", previewSmall ? "0" : "1"); } catch (e) { /* memory only */ }
                        drawPreview();
                    };
                    // The size icon sits just off the canvas's bottom-right corner: beside the face,
                    // not over it (outside the circle on round watches)
                    var holder = document.createElement('div');
                    holder.style.position = 'relative';
                    holder.style.display = 'inline-block';
                    holder.style.lineHeight = '0';
                    wrapper.replaceChild(holder, canvas);
                    holder.appendChild(canvas);
                    var icon = document.createElement('div');
                    icon.style.position = 'absolute';
                    icon.style.left = '100%';
                    icon.style.bottom = '0';
                    icon.style.marginLeft = '6px';
                    icon.style.padding = '4px';
                    icon.style.opacity = '0.7';
                    icon.style.cursor = 'pointer';
                    icon.setAttribute('role', 'button');
                    icon.setAttribute('aria-label', 'Change preview size');
                    holder.appendChild(icon);
                    inst.sizeIcon = icon;
                    canvas.style.cursor = 'pointer';
                    canvas.addEventListener('click', toggleSize);
                    icon.addEventListener('click', toggleSize);
                }
            } else {
                spares.push(anchor);
            }
            previewInstances.push(inst);
        }
        if (stickyPreview) {   // the pinned preview stands in for the rest
            spares.forEach(function(a) { a.hide(); });
            previewInstances = previewInstances.filter(function(p) { return p.pinned; });
        }
        return previewInstances.length > 0;
    };

    // The preview is a nicety: if it fails, say so on the preview (visible on a phone) and leave
    // the rest of the page working
    var drawPreview = function() {
        try {
            drawPreviewUnsafe();
        } catch (err) {
            console.error("Preview failed to draw:", err);
            try {
                previewInstances.forEach(function(inst) {
                    var c = inst.canvas, ctx = c && c.getContext && c.getContext("2d");
                    if (!ctx) return;
                    ctx.save();
                    ctx.setTransform(1, 0, 0, 1, 0, 0);
                    var size = Math.max(10, Math.round(c.width / 22));
                    ctx.font = size + "px sans-serif";
                    ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
                    ctx.fillRect(0, c.height - size * 5, c.width, size * 5);
                    ctx.fillStyle = "#ff6060";
                    var text = "Preview error: " + (err && (err.message || err)) +
                               (err && err.stack ? " @ " + String(err.stack).split("\n").slice(0, 2).join(" ") : "");
                    var words = text.split(" "), line = "", y = c.height - size * 4;
                    words.forEach(function(word) {
                        if (ctx.measureText(line + word).width > c.width - 8 && line) { ctx.fillText(line, 4, y); y += size; line = ""; }
                        line += word + " ";
                    });
                    ctx.fillText(line, 4, y);
                    ctx.restore();
                });
            } catch (e) { /* nothing more to do */ }
        }
    };

    var drawPreviewUnsafe = function() {
        if (!ensurePreviewCanvases()) return;
        var model = getPreviewModel();
        // 2-3x, so shapes stay crisp when the canvas is scaled up
        var dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 2;
        var scale = Math.max(2, Math.min(3, Math.ceil(dpr)));
        previewInstances.forEach(function(inst) {
            inst.canvas.width = model.w * scale;
            inst.canvas.height = model.h * scale;
            inst.canvas.style.width = previewCssWidth(inst, model.w) + 'px';
            if (inst.sizeIcon) inst.sizeIcon.innerHTML = previewSmall ? SIZE_ICON_EXPAND : SIZE_ICON_SHRINK;
            inst.canvas.style.borderRadius = model.round ? '50%' : '4px';
            inst.ctx.save();
            inst.ctx.scale(scale, scale);
            paintPreview(inst.ctx, model, scale);
            inst.ctx.restore();
        });
    };

    var initPreview = function() {
        PREVIEW_WATCHED_KEYS.forEach(function(key) {
            var item = config.getItemByMessageKey(key);
            if (item) item.on('change', drawPreview);
        });
        PREVIEW_TYPED_KEYS.forEach(function(key) {
            var input = inputOf(config.getItemByMessageKey(key));
            if (input && input.addEventListener) input.addEventListener('input', drawPreview);
        });
        drawPreview();                         // system fonts first,
        loadPreviewFonts().then(drawPreview);  // then again with the real ones
    };

    // =================================================================
    // Tabs (and landscape)
    // =================================================================
    // FACE: the tabs and the headings ("heading" items' text) that go in each. Each setting goes
    // with the heading above it; what comes before a section's first heading goes with that
    // heading. Tabs hide with their own class, so Clay's hide/show still works inside a tab.
    // Only the last Save button is kept, at the end of whichever tab is open.
    var TABS = [
        { name: "Layout", heads: ["Layout", "Bluetooth"] },
        { name: "Weather", heads: ["Weather", "Location"] },
        { name: "Day", heads: ["Day colours", "Custom day colours"] },
        { name: "Night", heads: ["Night colours", "Custom night colours"] }
    ];
    // FACE (optional): move items between tabs or sections before they're tagged
    var beforeTabs = function(form, tabOfHeading) { };
    // FACE (optional): controls that sit under the pinned preview, above the tab bar (Phoenix's
    // Day/Night preview switch). `box` is the pinned preview's box (or the tab bar's own holder
    // when the preview couldn't be pinned). They stay with the preview in landscape.
    var underPreview = function(box) {
        var style = document.createElement("style");
        style.textContent =
            "." + FACE_ID + "-switch { justify-content: center; margin: 4px auto 2px; }" +
            "." + FACE_ID + "-switch button." + FACE_ID + "-sw { width: auto !important; min-width: 0 !important; height: auto !important;" +
            " margin: 0 !important; border: 1px solid #ff4700 !important; background: transparent !important; color: #fff !important;" +
            " padding: 3px 16px !important; font-size: 13px !important; line-height: 1.4 !important; border-radius: 0 !important; box-shadow: none !important; }" +
            "." + FACE_ID + "-switch button." + FACE_ID + "-sw:first-child { border-radius: 12px 0 0 12px !important; }" +
            "." + FACE_ID + "-switch button." + FACE_ID + "-sw:last-child { border-radius: 0 12px 12px 0 !important; border-left: 0 !important; }" +
            "." + FACE_ID + "-switch button." + FACE_ID + "-sw.on { background: #ff4700 !important; }";
        document.head.appendChild(style);
        previewSwitch = document.createElement("div");
        previewSwitch.className = FACE_ID + "-switch";
        ["Day", "Night"].forEach(function(label, i) {
            var b = document.createElement("button");
            b.type = "button";
            b.textContent = label;
            b.addEventListener("click", function(e) {
                if (e && e.preventDefault) e.preventDefault();
                nightPreview = i === 1;
                try { window.localStorage.setItem(NIGHT_STORE, nightPreview ? "1" : "0"); } catch (err) { /* memory only */ }
                updateSwitch();
                drawPreview();
            });
            previewSwitch.appendChild(b);
        });
        box.appendChild(previewSwitch);
        updateSwitch();
    };
    // FACE (optional): runs whenever a tab is shown (at the start too), with the tab's name
    // (Phoenix: the preview shows night colours on the Night tab)
    // The sample hour (9 by day, 2 at night): no leading zero, unless "Add leading zero to 12h
    // time" is on
    var previewHour = function(hour) {
        return (getBoolVal("AddZero12h", false) ? "0" : "") + hour;
    };

    var onTabChange = function(tabName, byUser) {
        currentTabName = tabName;
        // The Day and Night tabs set the switch to themselves
        if (tabName === "Day" || tabName === "Night") {
            nightPreview = tabName === "Night";
            try { window.localStorage.setItem(NIGHT_STORE, nightPreview ? "1" : "0"); } catch (e) { /* memory only */ }
        }
        updateSwitch();
        drawPreview();
    };

    var initTabs = function() {
        var form = document.getElementById ? document.getElementById("main-form") : null;
        if (!form || !form.querySelectorAll) return;
        var tabOfHeading = function(el) {
            var text = (el.textContent || "").trim().toLowerCase();
            for (var t = 0; t < TABS.length; t++) {
                for (var h = 0; h < TABS[t].heads.length; h++) {
                    if (TABS[t].heads[h].toLowerCase() === text) return t;
                }
            }
            return -1;
        };
        beforeTabs(form, tabOfHeading);

        var sections = [].slice.call(form.querySelectorAll(".section"));
        var tagged = [];   // [{ el, tab }]
        sections.forEach(function(section) {
            var comps = [].slice.call(section.children);
            var tab = -1;
            comps.some(function(c) {
                if (c.classList.contains("component-heading")) { tab = tabOfHeading(c); return tab >= 0; }
                return false;
            });
            comps.forEach(function(c) {
                if (c.classList.contains("component-heading")) {
                    var t = tabOfHeading(c);
                    if (t >= 0) tab = t;
                }
                if (c.classList.contains("component-submit")) return;
                tagged.push({ el: c, tab: tab });
            });
        });
        if (!tagged.length) return;
        var submits = [].slice.call(form.querySelectorAll(".component-submit"));
        submits.forEach(function(c, k) { if (k < submits.length - 1) c.classList.add(FACE_ID + "-tab-off"); });

        var style = document.createElement("style");
        style.textContent =
            "." + FACE_ID + "-tab-off { display: none !important; }" +
            "." + FACE_ID + "-tabs { display: flex; width: 100%; overflow-x: auto; scrollbar-width: none; margin-top: 8px;" +
            "  border-top: 1px solid #484848; }" +
            "." + FACE_ID + "-tabs::-webkit-scrollbar { display: none; }" +
            "." + FACE_ID + "-tabs button { flex: 1 1 auto; width: auto !important; min-width: 0 !important; height: auto !important;" +
            "  line-height: 1.2 !important; margin: 0 !important; padding: 11px 6px 8px; background: none !important;" +
            "  border: 0; border-radius: 0; border-bottom: 3px solid transparent; box-shadow: none; color: #bbb;" +
            "  font: inherit; font-size: 15px; text-transform: none; white-space: nowrap; }" +
            "." + FACE_ID + "-tabs button.on { color: #fff; border-bottom-color: #ff4700; }";
        document.head.appendChild(style);

        // The bar goes in the pinned preview, so it stays on screen; if the preview couldn't be
        // pinned, it's pinned on its own at the top of the settings
        var pinned = null;
        previewInstances.forEach(function(p) { if (p.pinned) pinned = p.canvas; });
        while (pinned && pinned.parentNode !== form) pinned = pinned.parentNode;
        var bar = document.createElement("div");
        bar.className = FACE_ID + "-tabs";
        bar.setAttribute("role", "tablist");
        var marker = document.createElement("div");   // where the settings start, to scroll back to
        if (pinned) {
            pinned.style.flexDirection = "column";
            pinned.style.alignItems = "center";
            pinned.style.paddingBottom = "0";
            try { underPreview(pinned); } catch (e) { console.log('underPreview: ' + e); }
            pinned.appendChild(bar);
            form.insertBefore(marker, pinned);
        } else {
            var holder = document.createElement("div");
            holder.style.position = "-webkit-sticky";
            holder.style.position = "sticky";
            holder.style.top = "0";
            holder.style.zIndex = "50";
            holder.style.background = "#333333";
            try { underPreview(holder); } catch (e) { console.log('underPreview: ' + e); }
            holder.appendChild(bar);
            form.insertBefore(holder, sections[0]);
            form.insertBefore(marker, holder);
        }

        var buttons = TABS.map(function(t, i) {
            var b = document.createElement("button");
            b.type = "button";
            b.textContent = t.name;
            b.setAttribute("role", "tab");
            b.addEventListener("click", function() { select(i, true); });
            bar.appendChild(b);
            return b;
        });
        var select = function(i, byUser) {
            buttons.forEach(function(b, k) {
                b.classList.toggle("on", k === i);
                b.setAttribute("aria-selected", k === i ? "true" : "false");
            });
            tagged.forEach(function(t) { t.el.classList.toggle(FACE_ID + "-tab-off", t.tab !== i); });
            sections.forEach(function(section) {   // (no empty section boxes)
                var any = tagged.some(function(t) { return t.tab === i && t.el.parentNode === section; });
                section.classList.toggle(FACE_ID + "-tab-off", !any);
            });
            try { window.localStorage.setItem(FACE_ID + "Tab", String(i)); } catch (e) { /* memory only */ }
            try { onTabChange(TABS[i].name, byUser); } catch (e) { console.log('onTabChange: ' + e); }
            if (byUser) {   // back to the start of the tab, if scrolled past it
                var top = marker.getBoundingClientRect().top + (window.pageYOffset || 0);
                if ((window.pageYOffset || 0) > top) window.scrollTo(0, top);
            }
        };
        // A tab with nothing to show on this watch is left out
        var offered = TABS.map(function(t, i) {
            return tagged.some(function(x) {
                return x.tab === i && !x.el.classList.contains("hide") && !x.el.classList.contains("component-heading");
            });
        });
        buttons.forEach(function(b, i) { if (!offered[i]) b.style.display = "none"; });
        var first = offered.indexOf(true);
        if (first < 0) first = 0;
        try {
            var saved = parseInt(window.localStorage.getItem(FACE_ID + "Tab"), 10);
            if (saved >= 0 && saved < TABS.length && offered[saved]) first = saved;
        } catch (e) { /* first tab */ }
        select(first, false);

        // Landscape on a phone (wider than tall, and short): the page has hardly any height, so the
        // pinned preview moves to a column of its own on the left, and the tabs are pinned at the
        // top of the settings beside it. Back as it was when the phone turns upright.
        if (!pinned) return;
        var side = null;
        var landscape = false;
        var toLandscape = function() {
            var body = document.body;
            var box = pinned.firstChild;   // the canvas's box: the preview and its size icon
            var width = Math.min(Math.round(window.innerWidth * 0.4), (box ? box.offsetWidth : 140) + 56);
            pinned.dataset.portraitStyle = pinned.getAttribute("style") || "";
            pinned.style.position = "fixed";
            pinned.style.left = "0";
            pinned.style.top = "0";
            pinned.style.bottom = "0";
            pinned.style.width = width + "px";
            pinned.style.margin = "0";
            pinned.style.padding = "8px 0";
            pinned.style.justifyContent = "center";
            pinned.style.boxShadow = "2px 0 6px rgba(0, 0, 0, 0.5)";
            pinned.style.overflowY = "auto";
            pinned.style.overflowX = "hidden";   // (the size icon sits just outside the canvas)
            body.dataset.portraitPadding = body.style.paddingLeft || "";
            var bodyLeft = parseFloat(window.getComputedStyle(body).paddingLeft) || 0;
            body.style.paddingLeft = (width + bodyLeft) + "px";
            if (!side) {
                side = document.createElement("div");
                side.style.position = "-webkit-sticky";
                side.style.position = "sticky";
                side.style.top = "0";
                side.style.zIndex = "50";
                side.style.background = window.getComputedStyle(body).backgroundColor || "#333333";
                side.style.boxShadow = "0 2px 6px rgba(0, 0, 0, 0.5)";
            }
            side.style.marginLeft = "-" + bodyLeft + "px";
            side.style.marginRight = "-" + (parseFloat(window.getComputedStyle(body).paddingRight) || 0) + "px";
            form.insertBefore(side, pinned);
            side.appendChild(bar);
            bar.style.marginTop = "0";
            bar.style.borderTop = "0";
        };
        var toPortrait = function() {
            pinned.setAttribute("style", pinned.dataset.portraitStyle || "");
            document.body.style.paddingLeft = document.body.dataset.portraitPadding || "";
            pinned.appendChild(bar);
            bar.style.marginTop = "";
            bar.style.borderTop = "";
            if (side && side.parentNode) side.parentNode.removeChild(side);
        };
        var layout = function(force) {
            var want = window.innerWidth > window.innerHeight && window.innerHeight <= 500;
            if (landscape && (!want || force)) { toPortrait(); landscape = false; }   // (force: re-measure)
            if (want && !landscape) { toLandscape(); landscape = true; }
        };
        layout();
        window.addEventListener("resize", function() { layout(); });
        pinned.addEventListener("click", function() { setTimeout(function() { layout(true); }, 50); });   // (size change)
        window.addEventListener("orientationchange", function() { setTimeout(layout, 200); });
    };

    // =================================================================
    // Guard against restored form values
    // =================================================================
    // Some web views (the Pebble Android app's especially) "restore" a page's controls from an
    // earlier visit when settings open again, matching them by position, not by setting: sliders
    // and menus can show stale or other settings' values, and Save then sends them. So every
    // control is autocomplete="off", and until the user first touches, clicks, types or moves
    // focus, any setting that changes without this page's own code setting it is put back.
    // Call acceptPageChanges(['Key']) when the page itself fills a setting in before then.
    var acceptPageChanges = function() {};
    var readItem = function(item) { try { return item.get(); } catch (e) { return undefined; } };
    var guardAgainstFormRestore = function() {
        var controls = document.querySelectorAll('form, input, select, textarea');
        for (var c = 0; c < controls.length; c++) controls[c].setAttribute('autocomplete', 'off');
        if (typeof config.getAllItems !== 'function') return;
        var items = config.getAllItems().filter(function(item) {
            return item.messageKey && typeof item.get === 'function' && typeof item.set === 'function';
        });
        var saved = {};
        items.forEach(function(item) { saved[item.messageKey] = readItem(item); });
        acceptPageChanges = function(keys) {
            keys.forEach(function(key) {
                var item = config.getItemByMessageKey(key);
                if (item && key in saved) saved[key] = readItem(item);
            });
        };
        var active = true;
        var putBack = function(when) {
            if (!active) return;
            items.forEach(function(item) {
                var want = saved[item.messageKey], have = readItem(item);
                if (String(have) !== String(want)) {
                    console.log('Settings page: ' + item.messageKey + ' put back to ' + want + ' (changed to ' + have + ' by itself, ' + when + ')');
                    item.set(want);
                }
            });
            // custom pickers standing in for hidden settings: show those settings again
            var inputs = document.querySelectorAll('input');
            for (var i = 0; i < inputs.length; i++) {
                if (inputs[i].facePicker && inputs[i].facePicker.sync) inputs[i].facePicker.sync();
            }
        };
        var stop = function() {
            if (!active) return;
            active = false;
            acceptPageChanges = function() {};
            ['touchstart', 'mousedown', 'keydown', 'focusin'].forEach(function(type) {
                document.removeEventListener(type, stop, true);
            });
        };
        ['touchstart', 'mousedown', 'keydown', 'focusin'].forEach(function(type) {
            document.addEventListener(type, stop, true);
        });
        window.addEventListener('pageshow', function() { putBack('page shown'); });
        window.addEventListener('load', function() { putBack('page loaded'); });
        [100, 500, 1500, 3000].forEach(function(ms) { setTimeout(function() { putBack('after ' + ms + 'ms'); }, ms); });
        setTimeout(stop, 3100);
    };

    // =================================================================
    // Android sliders
    // =================================================================
    // On Android, Chrome's slider jumps to wherever a finger lands on its track before it can tell
    // a scroll from a tap, so starting a scroll on a slider moved it. iPhones only drag from the
    // thumb. So on Android: the slider takes no touches itself, and its box handles them:
    //  - a touch on the thumb drags it once it moves sideways (up or down scrolls the page)
    //  - a tap on the track moves the slider there when the finger lifts
    //  - anything else (a scroll starting on the track) only scrolls
    var SLIDER_SLOP = 8;   // px a finger may move and still be a tap
    var sliderLikeIOS = function() {
        if (!/Android/i.test(navigator.userAgent || '')) return;
        if (typeof config.getAllItems !== 'function') return;
        var style = document.createElement('style');
        style.textContent = '.component-slider input[type=range] { pointer-events: none; }' +
                            '.component-slider .input { touch-action: pan-y; }';
        document.head.appendChild(style);
        config.getAllItems().forEach(function(item) {
            if (!item || !item.config || item.config.type !== 'slider') return;
            var range = inputOf(item);
            var box = range && range.parentNode;
            if (!box || !box.addEventListener) return;
            var min = parseFloat(range.min) || 0, max = parseFloat(range.max), step = parseFloat(range.step) || 1;
            if (!(max > min)) return;
            var geometry = function() {   // (the thumb is as wide as the slider is tall)
                var r = range.getBoundingClientRect();
                return { left: r.left + r.height / 2, span: Math.max(1, r.width - r.height), half: r.height / 2 };
            };
            var valueAt = function(x) {
                var g = geometry();
                var f = Math.max(0, Math.min(1, (x - g.left) / g.span));
                var v = min + Math.round(f * (max - min) / step) * step;
                return Math.max(min, Math.min(max, parseFloat(v.toFixed(6))));
            };
            var setTo = function(v) { if (item.get() !== v) item.set(v); };
            var touch = null;
            box.addEventListener('touchstart', function(e) {
                var t = e.touches && e.touches.length === 1 ? e.touches[0] : null;
                if (!t) { touch = null; return; }
                var g = geometry();
                var thumb = g.left + g.span * (item.get() - min) / (max - min);
                touch = { x: t.clientX, y: t.clientY, offset: t.clientX - thumb,
                          onThumb: Math.abs(t.clientX - thumb) <= g.half + SLIDER_SLOP, mode: null };
            }, { passive: true });
            box.addEventListener('touchmove', function(e) {
                var t = e.touches && e.touches[0];
                if (!touch || !t || touch.mode === 'scroll') return;
                var dx = Math.abs(t.clientX - touch.x), dy = Math.abs(t.clientY - touch.y);
                if (!touch.mode) {
                    if (dx <= SLIDER_SLOP && dy <= SLIDER_SLOP) return;
                    touch.mode = (touch.onThumb && dx >= dy) ? 'drag' : 'scroll';
                }
                if (touch.mode === 'drag') {
                    if (e.cancelable) e.preventDefault();
                    setTo(valueAt(t.clientX - touch.offset));
                }
            }, { passive: false });
            box.addEventListener('touchend', function(e) {
                if (touch && !touch.mode) {
                    setTo(valueAt(touch.onThumb ? touch.x - touch.offset : touch.x));
                    if (e.cancelable) e.preventDefault();
                }
                touch = null;
            });
            box.addEventListener('touchcancel', function() { touch = null; });
            // (the slider sits in a <label>: a click would focus the number box and open the keyboard)
            box.addEventListener('click', function(e) { e.preventDefault(); });
        });
    };

    // =================================================================
    // FACE: the face's own show/hide rules go here, each run once at build and on 'change'.
    // =================================================================
    // ---- Location search (Tangent's): type a place, pick it from the list; Lat/Long are filled
    // from the pick and never typed. Blank means GPS. Location search data: photon.komoot.io (OpenStreetMap).
    var LOCATION_MIN_QUERY_LENGTH = 2;
    var LOCATION_DEBOUNCE_MS = 300;
    var LOCATION_MAX_SUGGESTIONS = 8;
    var SUGGESTION_BOX_CSS = 'position:absolute;top:100%;left:0;right:0;z-index:1000;list-style:none;' +
        'margin:0;padding:0;background:#fff;color:#222;border:1px solid #ccc;' +
        'max-height:200px;overflow-y:auto;display:none';
    var SUGGESTION_ROW_CSS = 'padding:6px 8px;cursor:pointer;color:#222;background:#fff';
    var locationSuggestionBox = null;
    var locationDebounceTimer = null;
    var locationRequestSeq = 0;           // an older, slower answer never replaces a newer one
    var selectedLocationDisplay = "";     // the text last picked from the list (or saved before)

    var createSuggestionBox = function(inputElement) {
        var parent = inputElement.parentNode;
        parent.style.position = 'relative';
        var box = document.createElement('ul');
        box.style.cssText = SUGGESTION_BOX_CSS;
        parent.insertBefore(box, inputElement.nextSibling);
        return box;
    };
    var hideLocationSuggestions = function() {
        if (locationSuggestionBox) locationSuggestionBox.style.display = 'none';
    };
    var showLocationSuggestions = function(matches, inputElement, item, latItem, longItem) {
        if (!locationSuggestionBox) locationSuggestionBox = createSuggestionBox(inputElement);
        var box = locationSuggestionBox;
        box.innerHTML = '';
        if (!matches.length) { box.style.display = 'none'; return; }
        matches.forEach(function(match) {
            var li = document.createElement('li');
            li.textContent = match.display;
            li.style.cssText = SUGGESTION_ROW_CSS;
            // mousedown (not click) comes before the box's blur, so the pick is in before it's checked
            li.addEventListener('mousedown', function(e) {
                e.preventDefault();
                inputElement.value = match.display;
                item.set(match.display);
                latItem.set(String(match.lat));
                longItem.set(String(match.lon));
                selectedLocationDisplay = match.display;
                hideLocationSuggestions();
            });
            box.appendChild(li);
        });
        box.style.display = 'block';
    };
    var locationMessage = function(message) {
        var debug = config.getItemById("LOCATION_DEBUG");
        if (!debug) return;
        if (message) { debug.set(message); debug.show(); } else { debug.hide(); }
    };
    var geocodeLocation = function(query) {
        var seq = ++locationRequestSeq;
        return new Promise(function(resolve) {
            var xhr = new XMLHttpRequest();
            var timer = setTimeout(function() {
                xhr.abort();
                if (seq === locationRequestSeq) locationMessage("Location search timed out.");
                resolve([]);
            }, 8000);
            xhr.onload = function() {
                clearTimeout(timer);
                if (seq !== locationRequestSeq) { resolve([]); return; }
                if (xhr.status !== 200) { locationMessage("Location search failed (HTTP " + xhr.status + ")."); resolve([]); return; }
                try {
                    var seen = {};
                    var matches = (JSON.parse(xhr.responseText).features || []).map(function(f) {
                        var p = f.properties || {}, xy = (f.geometry && f.geometry.coordinates) || [];
                        var name = p.name || p.city || p.street || 'Unknown';
                        var parts = [name];
                        if (p.state && p.state !== name) parts.push(p.state);
                        if (p.country) parts.push(p.country);
                        return { display: parts.join(', '), lat: parseFloat(xy[1]), lon: parseFloat(xy[0]) };   // GeoJSON is [lon, lat]
                    }).filter(function(m) { return !isNaN(m.lat) && !isNaN(m.lon); });
                    matches.forEach(function(m) { seen[m.display] = (seen[m.display] || 0) + 1; });
                    matches.forEach(function(m) {   // the same name twice: tell them apart by position
                        if (seen[m.display] > 1) m.display += ' [' + m.lat.toFixed(3) + ', ' + m.lon.toFixed(3) + ']';
                    });
                    locationMessage("");
                    resolve(matches);
                } catch (e) { locationMessage("Location search error: " + e.message); resolve([]); }
            };
            xhr.onerror = function() {
                clearTimeout(timer);
                if (seq === locationRequestSeq) locationMessage("Location search network error.");
                resolve([]);
            };
            xhr.open('GET', 'https://photon.komoot.io/api/?q=' + encodeURIComponent(query) +
                     '&limit=' + LOCATION_MAX_SUGGESTIONS + '&lang=en');
            xhr.send();
        });
    };
    var initLocationSearch = function() {
        var item = config.getItemByMessageKey("LocationQuery");
        var latItem = config.getItemByMessageKey("Lat");
        var longItem = config.getItemByMessageKey("Long");
        if (!item || !latItem || !longItem) return;
        latItem.hide();
        longItem.hide();
        locationMessage("");
        // What was saved last time is trusted: its Lat/Long were filled in with it
        selectedLocationDisplay = item.get() || "";
        var input = inputOf(item);
        if (!input || !input.addEventListener) return;
        input.setAttribute('autocomplete', 'off');
        input.addEventListener('input', function() {
            if (locationDebounceTimer) { clearTimeout(locationDebounceTimer); locationDebounceTimer = null; }
            var query = input.value;
            if (query.length < LOCATION_MIN_QUERY_LENGTH) { hideLocationSuggestions(); return; }
            locationDebounceTimer = setTimeout(function() {
                geocodeLocation(query).then(function(matches) {
                    showLocationSuggestions(matches, input, item, latItem, longItem);
                });
            }, LOCATION_DEBOUNCE_MS);
        });
        // Leaving the box: anything that isn't a picked place is cleared, with its Lat/Long
        // (blank is always fine: it means GPS)
        input.addEventListener('blur', function() {
            setTimeout(function() {
                if (input.value === '' || input.value !== selectedLocationDisplay) {
                    input.value = '';
                    item.set('');
                    latItem.set('');
                    longItem.set('');
                    selectedLocationDisplay = '';
                }
                hideLocationSuggestions();
            }, 150);
        });
    };

    // Weather options only while "Show weather" is on (the location stays: sunrise and sunset use it)
    var WEATHER_OPTION_KEYS = ["WeatherProv", "APIKEY_User", "WeatherUnit", "WindUnit", "UpSlider",
                               "RefreshWeatherOnLaunch", "ShakeToRefreshWeather"];
    var updateWeatherVisibility = function() {
        var on = getBoolVal("UseWeather", true);
        WEATHER_OPTION_KEYS.forEach(function(key) { setVisible(config.getItemByMessageKey(key), on); });
        // The API key only for OpenWeatherMap
        var prov = getVal("WeatherProv", "ds");
        setVisible(config.getItemByMessageKey("APIKEY_User"), on && (prov === "owm" || prov === "owm4"));
    };
    // The custom colours (heading, preset loader, pickers) only with "Custom colours"; everything
    // night only while the night theme is on; the steps colours only with steps on
    var updateColourVisibility = function() {
        var nightOn = getBoolVal("NightTheme", false);
        var stepsOn = !!config.getItemByMessageKey("HealthOff") && !getBoolVal("HealthOff", true);
        [false, true].forEach(function(night) {
            var on = !night || nightOn;
            var custom = on && getVal(themeKey(night), "") === "cu";
            var W = night ? "NIGHT" : "DAY";
            setVisible(config.getItemByMessageKey(themeKey(night)), on);
            [W + "_CUSTOM_HEADING", W + "_LOAD_PRESET", W + "_LOAD_PRESET_BW"].forEach(function(id) {
                setVisible(config.getItemById(id), custom);
            });
            (night ? NIGHT_COLOUR_KEYS : DAY_COLOUR_KEYS).forEach(function(k) {
                var steps = /^Text4Color/.test(k);
                setVisible(config.getItemByMessageKey(k), custom && (!steps || stepsOn));
            });
        });
        updateSwitch();
    };

    var initFaceRules = function() {
        var rules = [
            [["UseWeather", "WeatherProv"], updateWeatherVisibility],
            // "Buzz when the phone reconnects" only while the watch vibrates for Bluetooth at all
            [["VibeMode"], function() { setVisible(config.getItemByMessageKey("ReconnectBuzz"), getVal("VibeMode", "0") !== "2"); }],
            [["NightTheme", "HealthOff", "DayTheme", "DayThemeBW", "NightThemeSel", "NightThemeSelBW"], updateColourVisibility]
        ];
        rules.forEach(function(rule) {
            try {
                rule[0].forEach(function(key) {
                    var item = config.getItemByMessageKey(key);
                    if (item) item.on('change', rule[1]);
                });
                rule[1]();
            } catch (e) { console.log('rule: ' + e); }
        });
        try { initLocationSearch(); } catch (e) { console.log('location search: ' + e); }
    };

    config.on(config.EVENTS.AFTER_BUILD, function() {
        try { sliderLikeIOS(); } catch (e) { console.log('sliders: ' + e); }
        initFaceRules();
        THEME_SELECT_KEYS.forEach(function(key) {
            var item = config.getItemByMessageKey(key);
            if (item) item.on('change', updateCustomColourVisibility);
        });
        updateCustomColourVisibility();
        initPresetLoaders();
        initPreview();
        try { initTabs(); } catch (e) { console.error("Couldn't add the tabs:", e); }   // after the preview: the bar goes in it
        guardAgainstFormRestore();   // last: what the page shows now is what it keeps
    });
};
