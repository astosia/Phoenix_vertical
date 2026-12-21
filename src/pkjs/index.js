// Phoenix vertical (phoenix too): the phone's side.
// Settings go to the watch after Save; weather, sunrise/sunset and moon go in their own message,
// whenever the watch asks (it asks when they're due), when the face opens and after Save.
// The weather, suncalc, per-watch settings and sending code is shared with astosia's other faces.

var Clay = require('@rebble/clay');
var clayConfig = require('./config');
var customClay = require('./modifications');
var messageKeys = require('message_keys');
var messages = require('./messages.js')(messageKeys);
var weather = require('./weather.js');
var THEMES = require('./themes.js');

// The settings page gets the themes (themes.js) and the watch's own glyphs for its preview
// (preview_fonts.json, from tools/preview_fonts.py) as Clay's userData: the page can't require files
var clay = new Clay(clayConfig, customClay, { autoHandleEvents: false,
    userData: { themes: require('./themes.js'), fonts: require('./preview_fonts.json') } });

// ---- Colour themes (shared/pkjs/colour_themes.js): themes.js is the only place theme colours
// are written; the page's preview and dropdowns read it too ----
var THEMES = require('./themes.js');
var themes;   // (set up below, once watchSettings exists)

// Settings 2.x saved that mean something else now
function migrate(s) {
    // Colours chosen before themes existed are kept: those watches open on Custom
    if (themes) themes.migrate(s, 'HourColor');
    // 2.x only offered OpenWeatherMap, which needs your own key: without one there was no weather.
    // Open-Meteo needs no key, so those installs get weather now.
    if ((s.WeatherProv === 'owm' || s.WeatherProv === undefined) && !s.APIKEY_User) s.WeatherProv = 'ds';
    // 2.x's default for the wind speed wasn't one of its own choices
    if (s.WindUnit === 'knots' || !s.WindUnit) s.WindUnit = 'kts';
    // Coordinates typed in by hand (2.x): show them in the place search box, so they're kept
    if (s.Lat !== undefined && s.Lat !== '' && s.Long !== undefined && s.Long !== '' && !s.LocationQuery) {
        s.LocationQuery = String(s.Lat).trim() + ', ' + String(s.Long).trim();
    }
    return s;
}

var watchSettings = require('./watch_settings.js')(clay, {
    prefix: 'phoenixv-watch-settings:',
    sharedKeys: ['APIKEY_User', 'WeatherProv', 'LocationQuery', 'Lat', 'Long', 'WeatherUnit', 'WindUnit'],
    firstTimeDrop: ['CustomColourMemory'],   // "My previous custom colours" are each watch's own
    migrate: migrate
});

themes = require('./colour_themes.js')({
    themes: THEMES,
    // Phoenix vertical's settings for each themes.js slot
    slots: { hourbg: ['FrameColor'], minbg: ['FrameColor2'], left: ['SideColor2'], right: ['SideColor1'],
             hour: ['HourColor'], min: ['MinColor'], steps: ['Text4Color'], day: ['Text3Color'], date: ['Text6Color'],
             temp: ['Text1Color'], wicon: ['Text5Color'], sun: ['Text2Color'] },
    fallbacks: { left: 'side', right: 'side' },   // a theme without left/right colours uses side for both bars
    select: { day: 'DayTheme', dayBW: 'DayThemeBW', night: 'NightThemeSel', nightBW: 'NightThemeSelBW' },
    defaults: { day: 'cs', dayBW: 'bk', night: 'nr', nightBW: 'wh' },
    messageKeys: messageKeys,
    watchSettings: watchSettings,
    prefix: 'phoenixv-theme-sent:'
});

// Used on the phone only: never sent to the watch (long place names would also overflow aplite's inbox)
var PHONE_ONLY_KEYS = ['APIKEY_User', 'WeatherProv', 'Lat', 'Long', 'LocationQuery', 'WeatherUnit', 'WindUnit',
                       'PreviewPlatformOverride', 'EmailPMKEY', 'PINPMKEY'].concat(themes.phoneOnlyKeys());

// Wind speed, or "--" if the provider didn't give one
function windText(v) { return v >= 0 ? String(v) : '--'; }
// "06:36" -> 636, as the watch compares times
function hhmm(minutes) { return Math.floor(minutes / 60) * 100 + minutes % 60; }

// What this face shows, under its message keys
var WEATHER_KEYS = {
    WeatherTemp: 'temp',
    TempFore: 'high',
    TempForeLow: 'low',
    IconNow: 'icon',
    IconFore: 'forecastIcon',
    WeatherWind: function(r) { return windText(r.wind); },
    WindFore: function(r) { return windText(r.windAvg); },
    WindIconNow: 'windDir',
    WindIconAve: 'windAvgDir'
};
var SUN_KEYS = {
    HourSunrise: function(r) { return hhmm(r.sunrise); },
    HourSunset: function(r) { return hhmm(r.sunset); },
    WEATHER_SUNRISE_KEY: 'sunriseStr',
    WEATHER_SUNSET_KEY: 'sunsetStr',
    WEATHER_SUNRISE_KEY_12H: 'sunriseStr12h',
    WEATHER_SUNSET_KEY_12H: 'sunsetStr12h',
    MoonPhase: 'moonPhase'
};

// Weather when it came (a failed fetch sends nothing, so the watch keeps the last), and
// sunrise/sunset/moon whenever the location is known, also with weather off.
function weatherMessage(r) {
    var msg = {};
    if (r.ok) weather.toMessage(r, WEATHER_KEYS, messageKeys, msg);
    if (r.sunrise >= 0 && r.sunset >= 0) weather.toMessage(r, SUN_KEYS, messageKeys, msg);
    return msg;
}

function sendWeather() {
    var settings = watchSettings.current() || {};
    var opts = { windUnit: settings.WindUnit || 'kts' };
    weather.get(settings, opts).then(function(r) {
        messages.send(weatherMessage(r));
        // A failed first try is often the phone still asking to allow internet or location access
        if (!r.ok && weather.weatherOn(settings)) {
            weather.retrySoon(function() {
                var s = watchSettings.current() || {};
                return weather.get(s, { windUnit: s.WindUnit || 'kts' });
            }, function(r2) { messages.send(weatherMessage(r2)); });
        }
    });
}

// (No weather on 'ready': the watch asks 3 s after opening if the weather is due, or always with
// "Refresh weather on relaunch", so going in and out of menus doesn't fetch it each time.)
Pebble.addEventListener('ready', function() {
    console.log('Phoenix vertical ready');
    // Theme colours changed since this watch got them (themes.js edited in an update), or never
    // sent (settings not saved yet: the default themes): send them now, without a re-save
    themes.sendIfChanged(messages.send);
});

// The watch asks for weather when it's due, at launch, after Bluetooth comes back and on a double shake
Pebble.addEventListener('appmessage', function() {
    sendWeather();
});

Pebble.addEventListener('showConfiguration', function() {
    watchSettings.beforeOpen();   // this watch's settings, empty values removed, watch details re-read
    Pebble.openURL(clay.generateUrl());
});

Pebble.addEventListener('webviewclosed', function(e) {
    if (!e || !e.response) return;   // closed without saving
    var dict = watchSettings.afterSave(e.response);
    // The day and night themes' colours in place of the pickers' (Custom sends the pickers')
    themes.applyTo(dict);
    messages.strip(dict, PHONE_ONLY_KEYS);
    // Settings first, then the weather for the (maybe new) place, provider or units
    messages.send(dict, function() { sendWeather(); });
});
