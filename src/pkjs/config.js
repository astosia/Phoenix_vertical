// Clay Config: see https://github.com/pebble/clay
// Settings are inside sections: the tabs under the preview group them by the heading above them
// (TABS in modifications.js).

// The theme dropdowns list src/pkjs/themes.js, so a theme added, renamed or changed there shows here
var THEMES = require('./themes.js');
function themeOptions(set, kind) {
  var list = THEMES[set].map(function(t) { return { "label": t.name, "value": t.id }; });
  if (kind === 'load') {   // "Load colours from a preset"
    return [{ "label": "Choose a preset...", "value": "" }].concat(list, [{ "label": "My previous custom colours", "value": "mine" }]);
  }
  return list.concat([{ "label": "Custom colours", "value": "cu" }]);
}

module.exports = [
  {
    "type": "select",
    "messageKey": "PreviewPlatformOverride",
    "label": "Preview watch model<br>(if preview looks wrong)",
    "defaultValue": "auto",
    "options": [
      { "label": "Auto-detect", "value": "auto" },
      { "label": "Pebble / Steel", "value": "aplite" },
      { "label": "Time / Time Steel", "value": "basalt" },
      { "label": "Time Round", "value": "chalk" },
      { "label": "P2 HR/SE", "value": "diorite" },
      { "label": "Time 2", "value": "emery" },
      { "label": "P2 Duo", "value": "flint" },
      { "label": "Round 2", "value": "gabbro" }
    ]
  },
  {
    "type": "section",
    "items": [
      { "type": "text", "id": "WATCH_PREVIEW", "defaultValue": "" },
      {
        "type": "heading",
        "defaultValue": "Layout"
      },
      {
        "type": "toggle",
        "messageKey": "HealthOff",
        "label": "Switch off Steps",
        "defaultValue": true,
        "capabilities": ["HEALTH"]
      },
      {
        "type": "toggle",
        "messageKey": "AddZero12h",
        "label": "Add leading zero to 12h time",
        "defaultValue": false
      },
      {
        "type": "toggle",
        "messageKey": "RemoveZero24h",
        "label": "Remove leading zero from 24h time",
        "defaultValue": false
      }
    ]
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Bluetooth"
      },
      {
        "type": "select",
        "messageKey": "VibeMode",
        "label": "Vibrate when the phone disconnects",
        "defaultValue": "0",
        "options": [
          { "label": "Respects Quiet Time", "value": "0" },
          { "label": "Always", "value": "1" },
          { "label": "Never", "value": "2" }
        ]
      },
      {
        "type": "toggle",
        "messageKey": "ReconnectBuzz",
        "label": "Buzz when the phone reconnects",
        "description": "A short buzz when it comes back after being away for 10 seconds or more (follows the vibration setting above)",
        "defaultValue": true
      },
      {
        "type": "toggle",
        "messageKey": "ShowBTQTIcons",
        "label": "Bluetooth & Quiet Time icons visible",
        "description": "Off hides both the disconnected and Quiet Time icons whenever they'd otherwise appear",
        "defaultValue": true
      }
    ]
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Day colours"
      },
      {
        "type": "select",
        "messageKey": "DayTheme",
        "label": "Day theme",
        "defaultValue": "cs",
        "capabilities": [
          "COLOR"
        ],
        "options": themeOptions('colour', 'select')
      },
      {
        "type": "select",
        "messageKey": "DayThemeBW",
        "label": "Day theme",
        "defaultValue": "bk",
        "capabilities": [
          "BW"
        ],
        "options": themeOptions('bw', 'select')
      },
      {
        "type": "heading",
        "id": "DAY_CUSTOM_HEADING",
        "defaultValue": "Custom day colours",
        "size": 5
      },
      {
        "type": "select",
        "id": "DAY_LOAD_PRESET",
        "label": "Load colours from a preset",
        "defaultValue": "",
        "capabilities": [
          "COLOR"
        ],
        "description": "Copies a theme's colours into the pickers below, ready to change.",
        "options": themeOptions('colour', 'load')
      },
      {
        "type": "select",
        "id": "DAY_LOAD_PRESET_BW",
        "label": "Load colours from a preset",
        "defaultValue": "",
        "capabilities": [
          "BW"
        ],
        "description": "Copies a theme's colours into the pickers below, ready to change.",
        "options": themeOptions('bw', 'load')
      },
      { "type": "color", "messageKey": "FrameColor", "defaultValue": "0x000000", "label": "Hour Background Colour" },
      { "type": "color", "messageKey": "FrameColor2", "defaultValue": "0x000000", "label": "Minute Background Colour" },
      { "type": "color", "messageKey": "SideColor1", "defaultValue": "0x000000", "label": "Right Background Colour" },
      { "type": "color", "messageKey": "SideColor2", "defaultValue": "0x000000", "label": "Left Background Colour" },
      { "type": "color", "messageKey": "HourColor", "defaultValue": "0x00FFFF", "label": "Hour Text Colour" },
      { "type": "color", "messageKey": "MinColor", "defaultValue": "0xFFFFAA", "label": "Minute Text Colour" },
      { "type": "color", "messageKey": "Text1Color", "defaultValue": "0xFFFFFF", "label": "Weather Colour" },
      { "type": "color", "messageKey": "Text5Color", "defaultValue": "0xFFFFFF", "label": "Wind Colour" },
      { "type": "color", "messageKey": "Text3Color", "defaultValue": "0xFFFFFF", "label": "Day & Battery Colour" },
      { "type": "color", "messageKey": "Text6Color", "defaultValue": "0xFFFFFF", "label": "Date Colour" },
      { "type": "color", "messageKey": "Text4Color", "defaultValue": "0xFFFFFF", "label": "Steps Colour", "allowGray": true, "capabilities": ["HEALTH"] },
      { "type": "color", "messageKey": "Text2Color", "defaultValue": "0xFFFFFF", "label": "Sunset & Moon Colour" }
    ]
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Night colours"
      },
      {
        "type": "toggle",
        "messageKey": "NightTheme",
        "label": "Use a night theme",
        "description": "Uses these colours between sunset and sunrise where you are (from GPS, or the place in the Weather tab). Until the phone has worked those out, or if it can't find your location, night runs from 22:00 to 7:00.",
        "defaultValue": false
      },
      {
        "type": "select",
        "messageKey": "NightThemeSel",
        "label": "Night theme",
        "defaultValue": "nr",
        "capabilities": [
          "COLOR"
        ],
        "options": themeOptions('colour', 'select')
      },
      {
        "type": "select",
        "messageKey": "NightThemeSelBW",
        "label": "Night theme",
        "defaultValue": "wh",
        "capabilities": [
          "BW"
        ],
        "options": themeOptions('bw', 'select')
      },
      {
        "type": "heading",
        "id": "NIGHT_CUSTOM_HEADING",
        "defaultValue": "Custom night colours",
        "size": 5
      },
      {
        "type": "select",
        "id": "NIGHT_LOAD_PRESET",
        "label": "Load colours from a preset",
        "defaultValue": "",
        "capabilities": [
          "COLOR"
        ],
        "description": "Copies a theme's colours into the pickers below, ready to change.",
        "options": themeOptions('colour', 'load')
      },
      {
        "type": "select",
        "id": "NIGHT_LOAD_PRESET_BW",
        "label": "Load colours from a preset",
        "defaultValue": "",
        "capabilities": [
          "BW"
        ],
        "description": "Copies a theme's colours into the pickers below, ready to change.",
        "options": themeOptions('bw', 'load')
      },
      { "type": "color", "messageKey": "FrameColorN", "defaultValue": "0xFFFFFF", "label": "Hour Background Colour" },
      { "type": "color", "messageKey": "FrameColor2N", "defaultValue": "0xFFFFFF", "label": "Minute Background Colour" },
      { "type": "color", "messageKey": "SideColor1N", "defaultValue": "0xFFFFFF", "label": "Right Background Colour" },
      { "type": "color", "messageKey": "SideColor2N", "defaultValue": "0xFFFFFF", "label": "Left Background Colour" },
      { "type": "color", "messageKey": "HourColorN", "defaultValue": "0x000000", "label": "Hour Text Colour" },
      { "type": "color", "messageKey": "MinColorN", "defaultValue": "0x000000", "label": "Minute Text Colour" },
      { "type": "color", "messageKey": "Text1ColorN", "defaultValue": "0x000000", "label": "Weather Colour" },
      { "type": "color", "messageKey": "Text5ColorN", "defaultValue": "0x000000", "label": "Wind Colour" },
      { "type": "color", "messageKey": "Text3ColorN", "defaultValue": "0x000000", "label": "Day & Battery Colour" },
      { "type": "color", "messageKey": "Text6ColorN", "defaultValue": "0x000000", "label": "Date Colour" },
      { "type": "color", "messageKey": "Text4ColorN", "defaultValue": "0x000000", "label": "Steps Colour", "allowGray": true, "capabilities": ["HEALTH"] },
      { "type": "color", "messageKey": "Text2ColorN", "defaultValue": "0x000000", "label": "Sunset & Moon Colour" }
    ]
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Weather"
      },
      {
        "type": "toggle",
        "messageKey": "UseWeather",
        "label": "Show weather",
        "description": "Off: the right-hand column stays empty. Sunrise, sunset and the moon still show.",
        "defaultValue": true
      },
      {
        "type": "select",
        "messageKey": "WeatherProv",
        "defaultValue": "ds",
        "label": "Weather Provider",
        "options": [
          { "label": "Open-Meteo (no key needed)", "value": "ds" },
          { "label": "OpenWeatherMap One Call 3.0 (your key)", "value": "owm" },
          { "label": "OpenWeatherMap One Call 4.0 (your key)", "value": "owm4" }
        ]
      },
      {
        "type": "input",
        "messageKey": "APIKEY_User",
        "defaultValue": "",
        "label": "OpenWeatherMap API Key",
        "description": "One Call needs its own (free) subscription on your OpenWeatherMap account: <a href=https://home.openweathermap.org/users/sign_up>sign up here</a>",
        "attributes": {
          "placeholder": "Paste your API Key here"
        }
      },
      {
        "type": "toggle",
        "messageKey": "WeatherUnit",
        "label": "Temperature in Fahrenheit",
        "defaultValue": false
      },
      {
        "type": "select",
        "messageKey": "WindUnit",
        "label": "Wind speed",
        "defaultValue": "kts",
        "options": [
          { "label": "knots", "value": "kts" },
          { "label": "miles per hour", "value": "mph" },
          { "label": "metres per second", "value": "ms" },
          { "label": "kilometres per hour", "value": "kph" }
        ]
      },
      {
        "type": "slider",
        "messageKey": "UpSlider",
        "defaultValue": 30,
        "label": "Update frequency (minutes)",
        "description": "More frequent requests will drain your phone battery faster",
        "min": 15,
        "max": 120,
        "step": 15
      },
      {
        "type": "toggle",
        "messageKey": "RefreshWeatherOnLaunch",
        "label": "Refresh weather on relaunch",
        "description": "Ask for fresh weather every time the watchface opens. Off: only when the last weather is older than the update frequency above",
        "defaultValue": false
      },
      {
        "type": "toggle",
        "messageKey": "ShakeToRefreshWeather",
        "label": "Shake to refresh weather",
        "description": "Shake twice within 2 seconds to ask for fresh weather now (at most once a minute). The refresh icon shows until it arrives",
        "defaultValue": true
      },
      {
        "type": "heading",
        "defaultValue": "Location"
      },
      {
        "type": "input",
        "messageKey": "LocationQuery",
        "defaultValue": "",
        "label": "Location: you may have to wait a few seconds for the list to appear",
        "description": "Start typing a city, place name or postcode/zipcode, then pick from the list. Leave blank to use GPS. Used for the weather, sunrise and sunset. Location search data uses ©OpenStreetMap.",
        "attributes": {
          "placeholder": "e.g. London, UK (leave empty to use GPS)"
        }
      },
      { "type": "input", "messageKey": "Lat", "defaultValue": "" },
      { "type": "input", "messageKey": "Long", "defaultValue": "" },
      { "type": "text", "id": "LOCATION_DEBUG", "defaultValue": "" },
      { "type": "input", "messageKey": "CustomColourMemory", "defaultValue": "", "id": "CUSTOM_COLOUR_MEMORY" }
    ]
  },
  {
    "type": "submit",
    "defaultValue": "SAVE"
  },
  {
    "type": "heading",
    "defaultValue": "version v3.0",
    "size": 6
  },
  {
    "type": "heading",
    "defaultValue": "Made in UK",
    "size": 6
  }
];
