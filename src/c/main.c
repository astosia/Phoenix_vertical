#include <pebble.h>
#include "main.h"
#include "weekday.h"
#include "weather_icons.h"
#include "messages.h"
#include <pebble-fctx/fctx.h>
#include <pebble-fctx/fpath.h>
#include <pebble-fctx/ffont.h>

#if defined(PBL_PLATFORM_APLITE)
// The prebuilt pebble-fctx library calls gcolor_equal on aplite, but the link only finds it when
// the app's own code calls it too (the old effects.c did). Keep this while using the npm fctx.
bool prv_fctx_needs_gcolor_equal(GColor a, GColor b) { return gcolor_equal(a, b); }
#endif

//////////////////////////////////////////////
//// Layout: one block per screen geometry ////
//////////////////////////////////////////////
// Every position is written once, in the 144x168 (rect) or 180x180 (round) layout the face was
// designed in. Time 2 (emery, 200x228) scales the rect layout up and Round 2 (gabbro, 260x260)
// scales the round one by 260/180 = 13/9, so the older watches keep exactly the numbers they had.
#if defined(PBL_PLATFORM_EMERY)
  #define LX(v) (((v) * 200 + 72) / 144)
  #define LY(v) (((v) * 228 + 84) / 168)
#elif defined(PBL_PLATFORM_GABBRO)
  #define LX(v) (((v) * 13 + 4) / 9)
  #define LY(v) LX(v)
#else
  #define LX(v) (v)
  #define LY(v) (v)
#endif
// A rect scaled edge by edge, so neighbouring boxes still meet exactly
#define R(x, y, w, h) {{LX(x), LY(y)}, {LX((x) + (w)) - LX(x), LY((y) + (h)) - LY(y)}}

#if defined(PBL_PLATFORM_EMERY) || defined(PBL_PLATFORM_GABBRO)
  #define BIG_SCREEN 1   // bigger system fonts and icon fonts
#endif

typedef struct {
  GRect HourBand, MinuteBand, RightBand, LeftBand;
  // right column: weather
  GRect WindKtsNow, WindDirNow, Temp, IconNow, TempHi, IconFore, TempLow, WindDirAve, WindKtsAve;
  // left column: date, sunrise/sunset, moon, steps, battery
  GRect Date, Date2, Sunset, SunsetIcon, Moon, Steps, Battery, BTIcon, QTIcon;
  int16_t hour_x, hour_y, min_x, min_y, time_size;   // the big digits (fctx), centred on x, y
} UIConfig;

static const UIConfig config = {
#ifdef PBL_ROUND   // chalk, gabbro
  .HourBand   = R(56, 0, 68, 90),
  .MinuteBand = R(56, 90, 68, 90),
  .RightBand  = R(124, 0, 56, 180),
  .LeftBand   = R(0, 0, 56, 180),

  .WindKtsNow = R(150, 49, 28, 20),
  .WindDirNow = R(150, 67, 28, 20),
  .Temp       = R(122, 34, 38, 20),
  .IconNow    = R(122, 56, 38, 40),
  .TempHi     = R(122, 78, 38, 20),
  .IconFore   = R(122, 100, 38, 40),
  .TempLow    = R(122, 122, 38, 20),
  .WindDirAve = R(150, 93, 28, 20),
  .WindKtsAve = R(150, 109, 28, 20),

  .Date       = R(22, 26, 32, 40),
  .Date2      = R(22, 38, 32, 40),
  .Sunset     = R(0, 122, 54, 20),
  .SunsetIcon = R(28, 104, 28, 20),
  .Moon       = R(28, 139, 28, 20),
  .Steps      = R(0, 78, 50, 20),
  .Battery    = R(22, 66, 32, 20),
  .BTIcon     = R(122, 144, 38, 20),
  .QTIcon     = R(122, 22, 38, 20),

  .hour_x = LX(90), .hour_y = LY(46),
  .min_x  = LX(90), .min_y  = LY(131),
  .time_size = LY(96),
#else              // aplite, basalt, diorite, flint, emery
  .HourBand   = R(38, 0, 68, 84),
  .MinuteBand = R(38, 84, 68, 84),
  .RightBand  = R(106, 0, 38, 168),
  .LeftBand   = R(0, 0, 38, 168),

  .WindKtsNow = R(106, 0, 38, 20),
  .WindDirNow = R(106, 16, 38, 20),
  .Temp       = R(106, 28, 38, 20),
  .IconNow    = R(106, 50, 38, 40),
  .TempHi     = R(106, 72, 38, 20),
  .IconFore   = R(106, 94, 38, 40),
  .TempLow    = R(106, 116, 38, 20),
  .WindDirAve = R(106, 134, 38, 20),
  .WindKtsAve = R(106, 148, 38, 20),

  .Date       = R(0, 0, 38, 16),
  .Date2      = R(0, 16, 38, 40),
  .Sunset     = R(0, 72, 38, 20),
  .SunsetIcon = R(0, 54, 38, 20),
  .Moon       = R(0, 94, 38, 20),
  .Steps      = R(0, 134, 38, 20),
  .Battery    = R(0, 152, 38, 20),
  .BTIcon     = R(0, 120, 19, 20),
  .QTIcon     = R(18, 120, 19, 20),

  .hour_x = LX(72), .hour_y = LY(40),
  .min_x  = LX(72), .min_y  = LY(125),
  .time_size = LY(96),
#endif
};

//Static and initial vars
static GFont FontDate, FontDate2, FontSunset, FontWeather, FontBattery, FontSteps,
  FontIcon, FontIcon2, FontWeatherIcons, FontWind;

FFont* time_font;

static Window * s_window;

static Layer * s_canvas_to_be_rotated;
static Layer * s_canvas;
static Layer * s_canvas_sunset_icon;
static Layer * s_canvas_bt_icon;
static Layer * s_canvas_qt_icon;

Layer * hour_area_layer;
Layer * minute_area_layer;
static TextLayer *s_step_layer;

static int s_hours, s_minutes, s_weekday, s_day;

/////////////////////////////////////////
//// Weather and sun times from the phone
/////////////////////////////////////////
// Kept in persistent storage under their own keys (not in the settings), so the face shows the last
// weather straight away when it opens, and a settings reset doesn't lose them.
#define WEATHER_CACHE_KEY 100
#define WEATHER_TIME_KEY  101
// Weather older than this isn't shown (the phone has been out of reach for a long time)
#define WEATHER_MAX_AGE_SEC (12 * 60 * 60)
// With weather off, only sunrise/sunset/moon are needed: they change slowly
#define SUNCALC_UPDATE_MINUTES 180
// After asking, wait at least this long before asking again (no reply: no phone, no GPS...)
#define WEATHER_RETRY_SEC (10 * 60)
// Ask this long after Bluetooth comes back (the phone's JavaScript isn't ready straight away)
#define RECONNECT_REQUEST_MS 3000
// Shake to refresh: two shakes within 2 s (one flick of the wrist can register twice, so taps
// closer than 0.4 s count as one), at most once a minute so arm movement can't keep asking
#define WEATHER_DOUBLE_SHAKE_WINDOW_MS 2000
#define WEATHER_DOUBLE_SHAKE_MIN_GAP_MS 400
#define WEATHER_MANUAL_REFRESH_COOLDOWN_SEC 60
// The refresh icon shows for at least this long, and gives up if no reply comes
#define WEATHER_REFRESH_MIN_DISPLAY_MS 1000
#define WEATHER_REFRESH_TIMEOUT_MS 30000
// At launch the watch asks after this long (the phone's JavaScript starts with the face)
#define LAUNCH_REQUEST_MS 3000
// The accelerometer ignores the watch's own buzz for this long
#define VIBE_SHAKE_IGNORE_MS 1000

// Bluetooth: drops shorter than this don't count as an outage (no reconnect buzz)
#define TETHER_MIN_GAP_SEC 10
#define TETHER_DROP_KEY 102            // when the phone went away (0: it's here)

// The night theme's times until the phone sends today's sunrise and sunset (a new install, or no
// location: GPS refused and no place set). Only for the colours: these are never shown as times.
#define NIGHT_FALLBACK_SUNRISE 700
#define NIGHT_FALLBACK_SUNSET  2200

typedef struct __attribute__((__packed__)) WeatherCache {
  char temp[8], temp_hi[8], temp_low[8], wind[6], wind_ave[6];
  uint8_t icon, icon_fore, wind_dir, wind_dir_ave;
  bool has_weather;                     // the fields above have been received
  int16_t sunrise_hhmm, sunset_hhmm;    // e.g. 636 and 1712, location time
  char sunrise24[8], sunset24[8], sunrise12[8], sunset12[8];
  uint8_t moon;
  bool has_sun;                         // sunrise/sunset/moon have been received
  int32_t weather_at;                   // when the weather fields arrived (sun times alone don't count)
} WeatherCache;

static WeatherCache s_weather;
static time_t s_weather_time = 0;       // when weather or sun times last arrived (the next request is due from here)
static time_t s_request_time = 0;       // when the watch last asked for it
static AppTimer *s_reconnect_timer = NULL;
static AppTimer *s_launch_timer = NULL;
static AppTimer *s_refresh_min_timer = NULL;      // the refresh icon's minimum time
static AppTimer *s_refresh_timeout_timer = NULL;  // no reply: stop showing it
static AppTimer *s_vibe_shake_timer = NULL;
static bool s_refresh_min_showing = false, s_awaiting_reply = false;
static bool s_accel_subscribed = false;
static int64_t s_last_shake_ms = 0;
static time_t s_last_manual_request = 0;
static bool IsNightNow = false;

//////Init Configuration///
//Init Clay
ClaySettings settings;
// Initialize the default settings
static void prv_default_settings(){
  // The default themes (themes.js: Cream & Sky, Night Red; Black, White), for the first seconds
  // of a new install: the phone sends the themes' current colours when it starts, so these don't
  // need updating when themes.js changes
#ifdef PBL_COLOR
  // Cream & Sky by day, Night Red at night (themes.js)
  settings.FrameColor = GColorFromHEX(0x000000);
  settings.FrameColor2 = GColorFromHEX(0x000000);
  settings.SideColor1 = GColorFromHEX(0x000000);
  settings.SideColor2 = GColorFromHEX(0x000000);
  settings.HourColor = GColorFromHEX(0xFFFFAA);
  settings.MinColor = GColorFromHEX(0x00AAFF);
  settings.Text4Color = GColorFromHEX(0xFF0000);
  settings.Text3Color = GColorFromHEX(0xFFFFFF);
  settings.Text6Color = GColorFromHEX(0xFFFFFF);
  settings.Text1Color = GColorFromHEX(0xFFFFFF);
  settings.Text5Color = GColorFromHEX(0xFFFF55);
  settings.Text2Color = GColorFromHEX(0xFFFFAA);
  settings.FrameColorN = GColorFromHEX(0x000000);
  settings.FrameColor2N = GColorFromHEX(0x000000);
  settings.SideColor1N = GColorFromHEX(0x000000);
  settings.SideColor2N = GColorFromHEX(0x000000);
  settings.HourColorN = GColorFromHEX(0xFF0000);
  settings.MinColorN = GColorFromHEX(0xFF0000);
  settings.Text4ColorN = GColorFromHEX(0xFF5555);
  settings.Text3ColorN = GColorFromHEX(0xFF5555);
  settings.Text6ColorN = GColorFromHEX(0xFF5555);
  settings.Text1ColorN = GColorFromHEX(0xFF5555);
  settings.Text5ColorN = GColorFromHEX(0xAA0000);
  settings.Text2ColorN = GColorFromHEX(0xAA0000);
#else
  // Black by day, White at night (themes.js)
  settings.FrameColor = GColorFromHEX(0x000000);
  settings.FrameColor2 = GColorFromHEX(0x000000);
  settings.SideColor1 = GColorFromHEX(0x000000);
  settings.SideColor2 = GColorFromHEX(0x000000);
  settings.HourColor = GColorFromHEX(0xFFFFFF);
  settings.MinColor = GColorFromHEX(0xFFFFFF);
  settings.Text4Color = GColorFromHEX(0xFFFFFF);
  settings.Text3Color = GColorFromHEX(0xFFFFFF);
  settings.Text6Color = GColorFromHEX(0xFFFFFF);
  settings.Text1Color = GColorFromHEX(0xFFFFFF);
  settings.Text5Color = GColorFromHEX(0xFFFFFF);
  settings.Text2Color = GColorFromHEX(0xFFFFFF);
  settings.FrameColorN = GColorFromHEX(0xFFFFFF);
  settings.FrameColor2N = GColorFromHEX(0xFFFFFF);
  settings.SideColor1N = GColorFromHEX(0xFFFFFF);
  settings.SideColor2N = GColorFromHEX(0xFFFFFF);
  settings.HourColorN = GColorFromHEX(0x000000);
  settings.MinColorN = GColorFromHEX(0x000000);
  settings.Text4ColorN = GColorFromHEX(0x000000);
  settings.Text3ColorN = GColorFromHEX(0x000000);
  settings.Text6ColorN = GColorFromHEX(0x000000);
  settings.Text1ColorN = GColorFromHEX(0x000000);
  settings.Text5ColorN = GColorFromHEX(0x000000);
  settings.Text2ColorN = GColorFromHEX(0x000000);
#endif

  settings.FrameColor1 = PBL_IF_COLOR_ELSE(GColorCobaltBlue, GColorBlack);   // (not drawn)
  settings.FrameColor1N = GColorWhite;
  settings.WeatherUnit = 0;
  settings.WindUnit = 0;
  settings.UpSlider = 30;
  settings.NightTheme = false;    // (off, as on the settings page)
  settings.HealthOff = true;
  settings.AddZero12h = false;
  settings.RemoveZero24h = false;
  settings.UseWeather = true;
  snprintf(settings.VibeMode, sizeof(settings.VibeMode), "%s", "0");
  settings.ShowBTQTIcons = true;
  settings.RefreshWeatherOnLaunch = false;
  settings.ShakeToRefreshWeather = true;
  settings.ReconnectBuzz = true;
}
//////End Configuration///
///////////////////////////

static GColor ColorSelect(GColor ColorDay, GColor ColorNight){
  // Between sunset and sunrise: the phone's times once they've come, 7:00 and 22:00 until then
  if (settings.NightTheme && IsNightNow){
    return ColorNight;
  }
  else{
    return ColorDay;
  }
}

// Night is before sunrise or after sunset, by the watch's clock
static void prv_update_night(){
  int nowthehouris = s_hours * 100 + s_minutes;
  IsNightNow = !(s_weather.sunrise_hhmm <= nowthehouris && nowthehouris <= s_weather.sunset_hhmm);
}

static bool prv_weather_shown(){
  return settings.UseWeather && s_weather.has_weather &&
         time(NULL) - (time_t)s_weather.weather_at < WEATHER_MAX_AGE_SEC;
}

static void prv_mark_all_dirty(){
  layer_mark_dirty(s_canvas_to_be_rotated);
  layer_mark_dirty(s_canvas);
  layer_mark_dirty(s_canvas_sunset_icon);
  layer_mark_dirty(s_canvas_bt_icon);
  layer_mark_dirty(s_canvas_qt_icon);
  layer_mark_dirty(hour_area_layer);
  layer_mark_dirty(minute_area_layer);
}

// Asks the phone for weather (and sunrise/sunset/moon). messages_request skips it if the outbox is
// busy or not open yet, rather than writing through a stray pointer.
static void prv_refresh_min_done(void *data){
  s_refresh_min_timer = NULL;
  s_refresh_min_showing = false;
  layer_mark_dirty(s_canvas_to_be_rotated);
}

static void prv_refresh_timeout(void *data){
  s_refresh_timeout_timer = NULL;
  s_awaiting_reply = false;
  layer_mark_dirty(s_canvas_to_be_rotated);
}

// The refresh icon shows (in place of the weather icon) from a request until the reply, for at
// least WEATHER_REFRESH_MIN_DISPLAY_MS, and never longer than WEATHER_REFRESH_TIMEOUT_MS
static bool prv_refreshing(){
  return settings.UseWeather && (s_refresh_min_showing || s_awaiting_reply);
}

static void request_watchjs(){
  if (messages_request(0, 0)) {
    s_request_time = time(NULL);
    s_awaiting_reply = true;
    s_refresh_min_showing = true;
    if (s_refresh_min_timer) app_timer_cancel(s_refresh_min_timer);
    s_refresh_min_timer = app_timer_register(WEATHER_REFRESH_MIN_DISPLAY_MS, prv_refresh_min_done, NULL);
    if (s_refresh_timeout_timer) app_timer_cancel(s_refresh_timeout_timer);
    s_refresh_timeout_timer = app_timer_register(WEATHER_REFRESH_TIMEOUT_MS, prv_refresh_timeout, NULL);
    layer_mark_dirty(s_canvas_to_be_rotated);
  }
}

// On the minute: ask when the last weather is older than the update frequency (weather off: every
// few hours, for sunrise/sunset), and not again within a few minutes of an unanswered request.
// 30 s of slack, so the reply arriving a few seconds after the minute doesn't push every update a minute later.
static void prv_request_if_due(){
  time_t now = time(NULL);
  int minutes = settings.UseWeather ? settings.UpSlider : SUNCALC_UPDATE_MINUTES;
  if (minutes < 15) minutes = 15;
  bool due = (now - s_weather_time) >= (minutes * 60 - 30);
  bool asked_recently = (now - s_request_time) < WEATHER_RETRY_SEC;
  if (due && !asked_recently) {
    APP_LOG(APP_LOG_LEVEL_DEBUG, "Weather due, asking the phone");
    request_watchjs();
  }
}

static void prv_reconnect_request(void *data){
  s_reconnect_timer = NULL;
  request_watchjs();
}

// At launch: always with "Refresh weather on relaunch", otherwise only if it's due
static void prv_launch_request(void *data){
  s_launch_timer = NULL;
  if (settings.UseWeather && settings.RefreshWeatherOnLaunch) {
    request_watchjs();
  } else {
    prv_request_if_due();
  }
}

//// Shake to refresh the weather
static void accel_tap_handler(AccelAxisType axis, int32_t direction){
  if (!(settings.UseWeather && settings.ShakeToRefreshWeather)) {
    return;
  }
  time_t sec;
  uint16_t ms;
  time_ms(&sec, &ms);
  int64_t now_ms = (int64_t)sec * 1000 + ms;
  int64_t gap = now_ms - s_last_shake_ms;
  if (s_last_shake_ms != 0 && gap < WEATHER_DOUBLE_SHAKE_MIN_GAP_MS) {
    return;                        // the same shake registering twice
  }
  if (s_last_shake_ms == 0 || gap > WEATHER_DOUBLE_SHAKE_WINDOW_MS) {
    s_last_shake_ms = now_ms;      // a first shake: wait for the second
    return;
  }
  s_last_shake_ms = 0;             // the second shake
  if (s_last_manual_request == 0 || sec - s_last_manual_request >= WEATHER_MANUAL_REFRESH_COOLDOWN_SEC) {
    s_last_manual_request = sec;
    request_watchjs();
  }
}

// The accelerometer only while shake to refresh is on (it costs battery)
static void prv_update_accel_subscription(){
  bool need = settings.UseWeather && settings.ShakeToRefreshWeather;
  if (need && !s_accel_subscribed) {
    accel_tap_service_subscribe(accel_tap_handler);
  } else if (!need && s_accel_subscribed) {
    accel_tap_service_unsubscribe();
  }
  s_accel_subscribed = need;
}

static void prv_vibe_shake_timer_callback(void *data){
  s_vibe_shake_timer = NULL;
  prv_update_accel_subscription();
}

// A buzz, with the accelerometer off for a second so the buzz isn't read as a shake
static void prv_vibe_ignoring_shake(bool short_pulse){
  if (s_accel_subscribed) {
    accel_tap_service_unsubscribe();
    s_accel_subscribed = false;
  }
  if (short_pulse) { vibes_short_pulse(); } else { vibes_double_pulse(); }
  if (s_vibe_shake_timer) app_timer_cancel(s_vibe_shake_timer);
  s_vibe_shake_timer = app_timer_register(VIBE_SHAKE_IGNORE_MS, prv_vibe_shake_timer_callback, NULL);
}

// Buzz now? "0" respects Quiet Time, "1" always, "2" never
static bool prv_vibe_allowed(){
  if (strcmp(settings.VibeMode, "2") == 0) return false;
  if (strcmp(settings.VibeMode, "1") == 0) return true;
  return !quiet_time_is_active();
}

///BT Connection
// Remembers when the phone went away; on its return, true if it was gone for a real outage
// (at least TETHER_MIN_GAP_SEC: a blip doesn't count)
static bool prv_tether_changed(bool connected){
  time_t now = time(NULL);
  time_t dropped = persist_exists(TETHER_DROP_KEY) ? (time_t)persist_read_int(TETHER_DROP_KEY) : 0;
  if (!connected) {
    if (dropped == 0) persist_write_int(TETHER_DROP_KEY, (int32_t)now);   // keep the first drop
    return false;
  }
  if (dropped == 0) return false;
  persist_write_int(TETHER_DROP_KEY, 0);
  return now - dropped >= TETHER_MIN_GAP_SEC;
}

static void bluetooth_vibe_icon (bool connected) {
  layer_set_hidden(s_canvas_bt_icon, !settings.ShowBTQTIcons || connected);
  bool outage_over = prv_tether_changed(connected);

  if (!connected && prv_vibe_allowed()) {
    // Disconnected: a double pulse (a short one on the Pebble 2s)
#if defined(PBL_PLATFORM_DIORITE) || defined(PBL_PLATFORM_FLINT)
    prv_vibe_ignoring_shake(true);
#else
    prv_vibe_ignoring_shake(false);
#endif
  }
  if (outage_over && settings.ReconnectBuzz && prv_vibe_allowed()) {
    prv_vibe_ignoring_shake(true);   // back after a real outage: a short pulse ("Buzz when the phone reconnects")
  }
  if (connected) {
    // Back in touch: ask for weather once the phone's side is ready
    if (s_reconnect_timer) app_timer_cancel(s_reconnect_timer);
    s_reconnect_timer = app_timer_register(RECONNECT_REQUEST_MS, prv_reconnect_request, NULL);
  }
}

// The quiet time icon shows while Quiet Time is on (checked every minute)
static void quiet_time_icon () {
  layer_set_hidden(s_canvas_qt_icon, !settings.ShowBTQTIcons || !quiet_time_is_active());
}


//Add in HEALTH to the watchface
static char s_current_steps_buffer[16];
static int s_step_count = 0, s_step_goal = 0, s_step_average = 0;

// Is step data available?
bool step_data_is_available() {
  return HealthServiceAccessibilityMaskAvailable &
    health_service_metric_accessible(HealthMetricStepCount,
      time_start_of_today(), time(NULL));
}

// Daily step goal
static void get_step_goal() {
  const time_t start = time_start_of_today();
  const time_t end = start + SECONDS_PER_DAY;
  s_step_goal = (int)health_service_sum_averaged(HealthMetricStepCount,
    start, end, HealthServiceTimeScopeDaily);
}

// Todays current step count
static void get_step_count() {
    s_step_count = (int)health_service_sum_today(HealthMetricStepCount);
}

// Average daily step count for this time of day
static void get_step_average() {
  const time_t start = time_start_of_today();
  const time_t end = time(NULL);
  s_step_average = (int)health_service_sum_averaged(HealthMetricStepCount,
    start, end, HealthServiceTimeScopeDaily);
}

static void display_step_count() {
  int thousands = s_step_count / 1000;
  int hundreds = (s_step_count % 1000)/100;
  int hundreds2 = (s_step_count % 1000);
  (void)hundreds;   // (round watches show the full count)

  text_layer_set_text_color(s_step_layer, ColorSelect(settings.Text4Color, settings.Text4ColorN));

  if(thousands > 0) {
    PBL_IF_ROUND_ELSE(
      snprintf(s_current_steps_buffer,sizeof(s_current_steps_buffer),
              "%d,%03d",thousands,hundreds2),
      snprintf(s_current_steps_buffer, sizeof(s_current_steps_buffer),
      "%d.%d%s", thousands, hundreds, "k"));
  } else {
    snprintf(s_current_steps_buffer, sizeof(s_current_steps_buffer),
      "%d", hundreds2);
  }
  text_layer_set_text(s_step_layer, s_current_steps_buffer);
}

static void health_handler(HealthEventType event, void *context) {
  if(event == HealthEventSignificantUpdate) {
    get_step_goal();
  }

  if(event != HealthEventSleepUpdate) {
    get_step_count();
    get_step_average();
    display_step_count();
  }
}

// The big digits, drawn with fctx so they can be any size
static void prv_draw_digits(GContext *ctx, const char *text, GColor color, int16_t x, int16_t y){
  FContext fctx;
  fctx_init_context(&fctx, ctx);
  fctx_set_color_bias(&fctx, 0);
  fctx_set_fill_color(&fctx, color);
  #ifdef PBL_COLOR
    fctx_enable_aa(true);
  #endif

  FPoint time_pos;
  fctx_begin_fill(&fctx);
  fctx_set_text_em_height(&fctx, time_font, config.time_size);
  time_pos.x = INT_TO_FIXED(x);
  time_pos.y = INT_TO_FIXED(y);
  fctx_set_offset(&fctx, time_pos);
  fctx_draw_string(&fctx, text, time_font, GTextAlignmentCenter, FTextAnchorMiddle);
  fctx_end_fill(&fctx);

  fctx_deinit_context(&fctx);
}

void update_hour_area_layer(Layer *l, GContext* ctx7) {
  time_t temp = time(NULL);
  struct tm *time_now = localtime(&temp);

  char hourdraw[8];
  if(clock_is_24h_style() && settings.RemoveZero24h){
      strftime(hourdraw, sizeof(hourdraw),"%k",time_now);
  } else if (clock_is_24h_style() && !settings.RemoveZero24h) {
      strftime(hourdraw, sizeof(hourdraw),"%H",time_now);
  } else if (settings.AddZero12h) {
    strftime(hourdraw, sizeof(hourdraw),"%I",time_now);
  } else {
    strftime(hourdraw, sizeof(hourdraw),"%l",time_now);
  }

  prv_draw_digits(ctx7, hourdraw, ColorSelect(settings.HourColor, settings.HourColorN), config.hour_x, config.hour_y);
}

void update_minute_area_layer(Layer *a, GContext* ctx8) {
  time_t temp = time(NULL);
  struct tm *time_now = localtime(&temp);

  char mindraw[8];
  strftime(mindraw, sizeof(mindraw),"%M",time_now);

  prv_draw_digits(ctx8, mindraw, ColorSelect(settings.MinColor, settings.MinColorN), config.min_x, config.min_y);
}

//Update main layer: the four bands and the weather column
static void layer_update_proc_pre_rotate(Layer * layer1, GContext * ctx1){
  graphics_context_set_fill_color(ctx1, ColorSelect(settings.FrameColor, settings.FrameColorN));
  graphics_fill_rect(ctx1, config.HourBand, 0, GCornersAll);
  graphics_context_set_fill_color(ctx1, ColorSelect(settings.FrameColor2, settings.FrameColor2N));
  graphics_fill_rect(ctx1, config.MinuteBand, 0, GCornersAll);

  graphics_context_set_fill_color(ctx1, ColorSelect(settings.SideColor1, settings.SideColor1N));
  graphics_fill_rect(ctx1, config.RightBand, 0, GCornersAll);
  graphics_context_set_fill_color(ctx1, ColorSelect(settings.SideColor2, settings.SideColor2N));
  graphics_fill_rect(ctx1, config.LeftBand, 0, GCornersAll);

  // Asking the phone for weather: the refresh icon where the weather icon goes
  if (prv_refreshing()) {
    graphics_context_set_text_color(ctx1, ColorSelect(settings.Text1Color, settings.Text1ColorN));
    graphics_draw_text(ctx1, "\U0000F04C", FontWeatherIcons, config.IconNow, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
  }

  // Weather off, or none yet: the column stays empty
  if (!prv_weather_shown()) {
    return;
  }

  char IconNowToDraw[4], IconForeToDraw[4];
  strncpy(IconNowToDraw, safe_weather_condition(s_weather.icon), sizeof(IconNowToDraw));
  strncpy(IconForeToDraw, safe_weather_condition(s_weather.icon_fore), sizeof(IconForeToDraw));

  graphics_context_set_text_color(ctx1, ColorSelect(settings.Text1Color, settings.Text1ColorN));
  graphics_draw_text(ctx1, s_weather.temp, FontWeather, config.Temp, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
  graphics_draw_text(ctx1, s_weather.temp_hi, FontWeather, config.TempHi, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
  graphics_draw_text(ctx1, s_weather.temp_low, FontWeather, config.TempLow, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
  if (!prv_refreshing()) {
    graphics_draw_text(ctx1, IconNowToDraw, FontWeatherIcons, config.IconNow, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
  }
  graphics_draw_text(ctx1, IconForeToDraw, FontWeatherIcons, config.IconFore, GTextOverflowModeFill, GTextAlignmentCenter, NULL);

  graphics_context_set_text_color(ctx1, ColorSelect(settings.Text5Color, settings.Text5ColorN));
  graphics_draw_text(ctx1, safe_wind_direction(s_weather.wind_dir), FontWeatherIcons, config.WindDirNow, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
  graphics_draw_text(ctx1, s_weather.wind, FontWind, config.WindKtsNow, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
  graphics_draw_text(ctx1, safe_wind_direction(s_weather.wind_dir_ave), FontWeatherIcons, config.WindDirAve, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
  graphics_draw_text(ctx1, s_weather.wind_ave, FontWind, config.WindKtsAve, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
}

// Is it between sunrise and sunset now? (sunset shows by day, sunrise by night)
static bool prv_sun_is_up(){
  int nowthehouris = s_hours * 100 + s_minutes;
  return s_weather.sunrise_hhmm <= nowthehouris && nowthehouris <= s_weather.sunset_hhmm;
}

//The left column: day, date, battery, sunrise/sunset, moon
static void layer_update_proc(Layer * layer, GContext * ctx){
  //Date
  // Local language
  const char * sys_locale = i18n_get_system_locale();
  char datedraw[10];
  fetchwday(s_weekday, sys_locale, datedraw);
  char datenow[10];
  snprintf(datenow, sizeof(datenow), "%s", datedraw);

  char daynow[8];
  snprintf(daynow, sizeof(daynow), "%02d", s_day);

  //Battery
  int battery_level = battery_state_service_peek().charge_percent;
  char battperc[8];
  snprintf(battperc, sizeof(battperc), "%d%%", battery_level);

  if (s_weather.has_sun) {
    // The 12h times on a 12h watch
    const char *sunset = clock_is_24h_style() ? s_weather.sunset24 : s_weather.sunset12;
    const char *sunrise = clock_is_24h_style() ? s_weather.sunrise24 : s_weather.sunrise12;
    graphics_context_set_text_color(ctx, ColorSelect(settings.Text2Color, settings.Text2ColorN));
    graphics_draw_text(ctx, prv_sun_is_up() ? sunset : sunrise, FontSunset, config.Sunset, GTextOverflowModeFill, PBL_IF_ROUND_ELSE(GTextAlignmentRight,GTextAlignmentCenter), NULL);
    graphics_draw_text(ctx, safe_moon_phase(s_weather.moon), FontIcon, config.Moon, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
  }

  graphics_context_set_text_color(ctx, ColorSelect(settings.Text3Color, settings.Text3ColorN));
  graphics_draw_text(ctx, datenow, FontDate, config.Date, GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
  graphics_draw_text(ctx, battperc, FontBattery, config.Battery, GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);

  graphics_context_set_text_color(ctx, ColorSelect(settings.Text6Color, settings.Text6ColorN));
  graphics_draw_text(ctx, daynow, FontDate2, config.Date2, GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
}


static void layer_update_proc_sunset(Layer * layer2, GContext * ctx2){
  if (!s_weather.has_sun) {
    return;
  }
  // Sunset icon by day, sunrise icon by night
  const char *SunsetIconToDraw = prv_sun_is_up() ? "\U0000F052" : "\U0000F051";

  graphics_context_set_text_color(ctx2, ColorSelect(settings.Text2Color, settings.Text2ColorN));
  graphics_draw_text(ctx2, SunsetIconToDraw, FontWeatherIcons, config.SunsetIcon, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
}

static void layer_update_proc_bt(Layer * layer3, GContext * ctx3){
  graphics_context_set_text_color(ctx3, ColorSelect(settings.Text3Color, settings.Text3ColorN));
  graphics_draw_text(ctx3, "z", FontIcon2, config.BTIcon, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
}

static void layer_update_proc_qt(Layer * layer4, GContext * ctx4){
  graphics_context_set_text_color(ctx4, ColorSelect(settings.Text3Color, settings.Text3ColorN));
  graphics_draw_text(ctx4, "\U0000E061", FontIcon2, config.QTIcon, GTextOverflowModeFill, GTextAlignmentCenter, NULL);
}

/////////////////////////////////////////
////Init: Handle Settings and Weather////
/////////////////////////////////////////
// Read settings from persistent storage
static void prv_load_settings(){
  // Load the default settings
  prv_default_settings();
  // Read settings from persistent storage, if they exist
  int bytes_read = persist_read_data(SETTINGS_KEY, & settings, sizeof(settings));
  // Settings saved by 2.x are shorter: fields added since keep their defaults
  if (bytes_read <= (int)offsetof(ClaySettings, UseWeather)) {
    settings.UseWeather = true;   // saved before weather could be switched off
  }
  if (bytes_read <= (int)offsetof(ClaySettings, ShakeToRefreshWeather)) {
    // saved before the Bluetooth and weather-refresh options: as 2.x behaved, plus shake to refresh
    snprintf(settings.VibeMode, sizeof(settings.VibeMode), "%s", "0");
    settings.ShowBTQTIcons = true;
    settings.RefreshWeatherOnLaunch = false;
    settings.ShakeToRefreshWeather = true;
  }
  if (bytes_read <= (int)offsetof(ClaySettings, ReconnectBuzz)) {
    settings.ReconnectBuzz = true;   // saved before it could be switched off
  }
  settings.VibeMode[sizeof(settings.VibeMode) - 1] = '\0';
}
// Save the settings to persistent storage
static void prv_save_settings(){
  persist_write_data(SETTINGS_KEY, & settings, sizeof(settings));
}

static void prv_load_weather(){
  memset(&s_weather, 0, sizeof(s_weather));
  if (persist_exists(WEATHER_CACHE_KEY) &&
      persist_read_data(WEATHER_CACHE_KEY, &s_weather, sizeof(s_weather)) != (int)sizeof(s_weather)) {
    // Something else was saved under this key: start again
    memset(&s_weather, 0, sizeof(s_weather));
  }
  if (!s_weather.has_sun) {
    // No sunrise/sunset from the phone yet: the night theme uses the fallback times
    s_weather.sunrise_hhmm = NIGHT_FALLBACK_SUNRISE;
    s_weather.sunset_hhmm = NIGHT_FALLBACK_SUNSET;
  }
  s_weather_time = persist_exists(WEATHER_TIME_KEY) ? (time_t)persist_read_int(WEATHER_TIME_KEY) : 0;
}

static void prv_save_weather(){
  persist_write_data(WEATHER_CACHE_KEY, &s_weather, sizeof(s_weather));
  persist_write_int(WEATHER_TIME_KEY, (int32_t)s_weather_time);
}

// A colour setting, if this message has it
static void prv_read_colour(DictionaryIterator *iter, uint32_t key, GColor *out){
  Tuple *t = dict_find(iter, key);
  if (t) {
    *out = GColorFromHEX(messages_tuple_int(t));
  }
}

// A toggle setting, if this message has it
static void prv_read_bool(DictionaryIterator *iter, uint32_t key, bool *out){
  Tuple *t = dict_find(iter, key);
  if (t) {
    *out = messages_tuple_int(t) != 0;
  }
}

// A text value from the phone, if this message has it
static bool prv_read_text(DictionaryIterator *iter, uint32_t key, char *out, size_t size){
  Tuple *t = dict_find(iter, key);
  if (t) {
    messages_tuple_text(t, out, size);
    return true;
  }
  return false;
}

// Handle the response from AppMessage: settings (after Save) and weather arrive as separate messages
static void prv_inbox_received_handler(DictionaryIterator * iter, void * context){
  bool got_settings = false, got_weather = false, got_sun = false;

  //// Settings
  // (every settings message carries NightTheme, so it marks the message as settings)
  got_settings = dict_find(iter, MESSAGE_KEY_NightTheme) != NULL;
  prv_read_colour(iter, MESSAGE_KEY_FrameColor, &settings.FrameColor);
  prv_read_colour(iter, MESSAGE_KEY_FrameColorN, &settings.FrameColorN);
  prv_read_colour(iter, MESSAGE_KEY_FrameColor1, &settings.FrameColor1);
  prv_read_colour(iter, MESSAGE_KEY_FrameColor1N, &settings.FrameColor1N);
  prv_read_colour(iter, MESSAGE_KEY_FrameColor2, &settings.FrameColor2);
  prv_read_colour(iter, MESSAGE_KEY_FrameColor2N, &settings.FrameColor2N);
  prv_read_colour(iter, MESSAGE_KEY_SideColor1, &settings.SideColor1);
  prv_read_colour(iter, MESSAGE_KEY_SideColor1N, &settings.SideColor1N);
  prv_read_colour(iter, MESSAGE_KEY_SideColor2, &settings.SideColor2);
  prv_read_colour(iter, MESSAGE_KEY_SideColor2N, &settings.SideColor2N);
  prv_read_colour(iter, MESSAGE_KEY_Text1Color, &settings.Text1Color);
  prv_read_colour(iter, MESSAGE_KEY_Text1ColorN, &settings.Text1ColorN);
  prv_read_colour(iter, MESSAGE_KEY_HourColor, &settings.HourColor);
  prv_read_colour(iter, MESSAGE_KEY_HourColorN, &settings.HourColorN);
  prv_read_colour(iter, MESSAGE_KEY_MinColor, &settings.MinColor);
  prv_read_colour(iter, MESSAGE_KEY_MinColorN, &settings.MinColorN);
  prv_read_colour(iter, MESSAGE_KEY_Text2Color, &settings.Text2Color);
  prv_read_colour(iter, MESSAGE_KEY_Text2ColorN, &settings.Text2ColorN);
  prv_read_colour(iter, MESSAGE_KEY_Text3Color, &settings.Text3Color);
  prv_read_colour(iter, MESSAGE_KEY_Text3ColorN, &settings.Text3ColorN);
  prv_read_colour(iter, MESSAGE_KEY_Text4Color, &settings.Text4Color);
  prv_read_colour(iter, MESSAGE_KEY_Text4ColorN, &settings.Text4ColorN);
  prv_read_colour(iter, MESSAGE_KEY_Text5Color, &settings.Text5Color);
  prv_read_colour(iter, MESSAGE_KEY_Text5ColorN, &settings.Text5ColorN);
  prv_read_colour(iter, MESSAGE_KEY_Text6Color, &settings.Text6Color);
  prv_read_colour(iter, MESSAGE_KEY_Text6ColorN, &settings.Text6ColorN);

  Tuple * frequpdate = dict_find(iter, MESSAGE_KEY_UpSlider);
  if (frequpdate){
    settings.UpSlider = messages_tuple_int(frequpdate);
  }
  prv_read_bool(iter, MESSAGE_KEY_NightTheme, &settings.NightTheme);
  prv_read_bool(iter, MESSAGE_KEY_AddZero12h, &settings.AddZero12h);
  prv_read_bool(iter, MESSAGE_KEY_RemoveZero24h, &settings.RemoveZero24h);
  prv_read_bool(iter, MESSAGE_KEY_UseWeather, &settings.UseWeather);
  prv_read_bool(iter, MESSAGE_KEY_ShowBTQTIcons, &settings.ShowBTQTIcons);
  prv_read_bool(iter, MESSAGE_KEY_RefreshWeatherOnLaunch, &settings.RefreshWeatherOnLaunch);
  prv_read_bool(iter, MESSAGE_KEY_ShakeToRefreshWeather, &settings.ShakeToRefreshWeather);
  prv_read_bool(iter, MESSAGE_KEY_ReconnectBuzz, &settings.ReconnectBuzz);
  prv_read_text(iter, MESSAGE_KEY_VibeMode, settings.VibeMode, sizeof(settings.VibeMode));

  Tuple * health_t = dict_find(iter, MESSAGE_KEY_HealthOff);
  if (health_t){
    settings.HealthOff = messages_tuple_int(health_t) != 0;
    if (!settings.HealthOff) {
      APP_LOG(APP_LOG_LEVEL_DEBUG, "Health on");
      if (step_data_is_available()) {
        health_service_events_subscribe(health_handler, NULL);
      }
      get_step_count();
      get_step_average();
      display_step_count();
    } else {
      APP_LOG(APP_LOG_LEVEL_DEBUG, "Health off");
      health_service_events_unsubscribe();
      s_current_steps_buffer[0] = '\0';
      text_layer_set_text(s_step_layer, s_current_steps_buffer);
    }
  }
  if (got_settings) {
    text_layer_set_text_color(s_step_layer, ColorSelect(settings.Text4Color, settings.Text4ColorN));
    prv_update_accel_subscription();
    layer_set_hidden(s_canvas_bt_icon, !settings.ShowBTQTIcons || connection_service_peek_pebble_app_connection());
    quiet_time_icon();
    prv_save_settings();
  }

  //// Weather (only sent when the phone got it)
  got_weather |= prv_read_text(iter, MESSAGE_KEY_WeatherTemp, s_weather.temp, sizeof(s_weather.temp));
  got_weather |= prv_read_text(iter, MESSAGE_KEY_TempFore, s_weather.temp_hi, sizeof(s_weather.temp_hi));
  got_weather |= prv_read_text(iter, MESSAGE_KEY_TempForeLow, s_weather.temp_low, sizeof(s_weather.temp_low));
  got_weather |= prv_read_text(iter, MESSAGE_KEY_WeatherWind, s_weather.wind, sizeof(s_weather.wind));
  got_weather |= prv_read_text(iter, MESSAGE_KEY_WindFore, s_weather.wind_ave, sizeof(s_weather.wind_ave));
  Tuple *t;
  if ((t = dict_find(iter, MESSAGE_KEY_IconNow))) { s_weather.icon = (uint8_t)messages_tuple_int(t); got_weather = true; }
  if ((t = dict_find(iter, MESSAGE_KEY_IconFore))) { s_weather.icon_fore = (uint8_t)messages_tuple_int(t); got_weather = true; }
  if ((t = dict_find(iter, MESSAGE_KEY_WindIconNow))) { s_weather.wind_dir = (uint8_t)messages_tuple_int(t); got_weather = true; }
  if ((t = dict_find(iter, MESSAGE_KEY_WindIconAve))) { s_weather.wind_dir_ave = (uint8_t)messages_tuple_int(t); got_weather = true; }

  //// Sunrise, sunset and moon (sent whenever the phone knows the location, weather on or off)
  if ((t = dict_find(iter, MESSAGE_KEY_HourSunrise))) { s_weather.sunrise_hhmm = (int16_t)messages_tuple_int(t); got_sun = true; }
  if ((t = dict_find(iter, MESSAGE_KEY_HourSunset))) { s_weather.sunset_hhmm = (int16_t)messages_tuple_int(t); got_sun = true; }
  got_sun |= prv_read_text(iter, MESSAGE_KEY_WEATHER_SUNRISE_KEY, s_weather.sunrise24, sizeof(s_weather.sunrise24));
  got_sun |= prv_read_text(iter, MESSAGE_KEY_WEATHER_SUNSET_KEY, s_weather.sunset24, sizeof(s_weather.sunset24));
  got_sun |= prv_read_text(iter, MESSAGE_KEY_WEATHER_SUNRISE_KEY_12H, s_weather.sunrise12, sizeof(s_weather.sunrise12));
  got_sun |= prv_read_text(iter, MESSAGE_KEY_WEATHER_SUNSET_KEY_12H, s_weather.sunset12, sizeof(s_weather.sunset12));
  if ((t = dict_find(iter, MESSAGE_KEY_MoonPhase))) { s_weather.moon = (uint8_t)messages_tuple_int(t); got_sun = true; }

  if (got_weather || got_sun) {
    // The phone answered: the refresh icon goes once its minimum time is up
    s_awaiting_reply = false;
    if (s_refresh_timeout_timer) {
      app_timer_cancel(s_refresh_timeout_timer);
      s_refresh_timeout_timer = NULL;
    }
    if (got_weather) {
      s_weather.has_weather = true;
      s_weather.weather_at = (int32_t)time(NULL);
    }
    if (got_sun) s_weather.has_sun = true;
    s_weather_time = time(NULL);
    prv_save_weather();
    APP_LOG(APP_LOG_LEVEL_DEBUG, "Weather %s, sun %s-%s", got_weather ? s_weather.temp : "-", s_weather.sunrise24, s_weather.sunset24);
  }

  prv_update_night();
  prv_mark_all_dirty();
}



//Load main layer
static void window_load(Window * window){
  Layer * window_layer = window_get_root_layer(window);
  GRect bounds4 = layer_get_bounds(window_layer);
  s_canvas_to_be_rotated = layer_create(bounds4);
  layer_set_update_proc(s_canvas_to_be_rotated, layer_update_proc_pre_rotate);
  layer_add_child(window_layer, s_canvas_to_be_rotated);

  s_canvas = layer_create(bounds4);
    layer_set_update_proc(s_canvas, layer_update_proc);
    layer_add_child(window_layer, s_canvas);

  s_canvas_sunset_icon = layer_create(bounds4);
    layer_set_update_proc (s_canvas_sunset_icon, layer_update_proc_sunset);
    layer_add_child(window_layer, s_canvas_sunset_icon);

  s_canvas_bt_icon = layer_create(bounds4);
    layer_set_update_proc (s_canvas_bt_icon, layer_update_proc_bt);
    layer_add_child(window_layer, s_canvas_bt_icon);

  s_canvas_qt_icon = layer_create(bounds4);
    layer_set_update_proc (s_canvas_qt_icon, layer_update_proc_qt);
    layer_add_child(window_layer, s_canvas_qt_icon);

  s_step_layer = text_layer_create(config.Steps);
    text_layer_set_background_color(s_step_layer, GColorClear);
    text_layer_set_font(s_step_layer, FontSteps);
    text_layer_set_text_alignment(s_step_layer, (PBL_IF_ROUND_ELSE(GTextAlignmentRight, GTextAlignmentCenter)));
    text_layer_set_text_color(s_step_layer, ColorSelect(settings.Text4Color, settings.Text4ColorN));
    layer_add_child(window_layer, text_layer_get_layer(s_step_layer));

 hour_area_layer = layer_create(bounds4);
    layer_add_child(window_layer, hour_area_layer);
    layer_set_update_proc(hour_area_layer, update_hour_area_layer);

  minute_area_layer = layer_create(bounds4);
    layer_add_child(window_layer, minute_area_layer);
    layer_set_update_proc(minute_area_layer, update_minute_area_layer);
}


static void window_unload(Window * window){
  layer_destroy(s_canvas_to_be_rotated);
  text_layer_destroy(s_step_layer);
  layer_destroy(s_canvas);
  layer_destroy(hour_area_layer);
  layer_destroy(minute_area_layer);
  layer_destroy(s_canvas_sunset_icon);
  layer_destroy(s_canvas_bt_icon);
  layer_destroy(s_canvas_qt_icon);
}
void main_window_push(){
  s_window = window_create();
  window_set_window_handlers(s_window, (WindowHandlers){
    .load = window_load,
    .unload = window_unload,
  });
  window_stack_push(s_window, true);
}
void main_window_update(int hours, int minutes, int weekday, int day){
  s_hours = hours;
  s_minutes = minutes;
  s_day = day;
  s_weekday = weekday;
  prv_update_night();
  prv_mark_all_dirty();
}

static void tick_handler(struct tm * time_now, TimeUnits changed){
  main_window_update(time_now -> tm_hour, time_now -> tm_min, time_now -> tm_wday, time_now -> tm_mday);
  quiet_time_icon();
  prv_request_if_due();
}

static void init(){
  prv_load_settings();
  prv_load_weather();

  time_t now = time(NULL);
  struct tm *t = localtime(&now);
  s_hours=t->tm_hour;
  s_minutes=t->tm_min;
  s_day=t->tm_mday;
  s_weekday=t->tm_wday;
  prv_update_night();

  //Register and open
  // Inbox: the biggest message is the settings (about 34 values, ~400 bytes once the phone-only
  // settings are stripped); weather goes in its own, smaller message. Outbox: one "weather please" byte.
  app_message_register_inbox_received(prv_inbox_received_handler);
#ifdef PBL_PLATFORM_APLITE
  messages_open(640, MESSAGES_OUTBOX_INT32S(1));
#else
  messages_open(1024, MESSAGES_OUTBOX_INT32S(1));
#endif

  // Load Fonts
  time_font =  ffont_create_from_resource(RESOURCE_ID_FONT_STEELFISH);
#ifdef BIG_SCREEN
  // Gothic stops at 28, so the date number stays at 28
  FontDate = fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
  FontDate2 = fonts_get_system_font(FONT_KEY_GOTHIC_28_BOLD);
  FontBattery= fonts_get_system_font(FONT_KEY_GOTHIC_18);
  FontSunset = fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
  FontWeather = fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
  FontSteps = fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
  FontWind = fonts_get_system_font(FONT_KEY_GOTHIC_24);
  FontIcon = fonts_load_custom_font(resource_get_handle(RESOURCE_ID_FONT_WEATHERICONS_24));
  FontWeatherIcons = FontIcon;
  FontIcon2 = fonts_load_custom_font(resource_get_handle(RESOURCE_ID_FONT_DRIPICONS_21));
#else
  FontDate = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
  FontDate2 = fonts_get_system_font(FONT_KEY_GOTHIC_28_BOLD);
  FontBattery= fonts_get_system_font(FONT_KEY_GOTHIC_14);
  FontSunset = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
  FontWeather = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
  FontSteps = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
  FontWind = fonts_get_system_font(FONT_KEY_GOTHIC_18);
  FontIcon = fonts_load_custom_font(resource_get_handle(RESOURCE_ID_FONT_WEATHERICONS_20));
  FontWeatherIcons = fonts_load_custom_font(resource_get_handle(RESOURCE_ID_FONT_WEATHERICONS_18));
  FontIcon2 = fonts_load_custom_font(resource_get_handle(RESOURCE_ID_FONT_DRIPICONS_16));
#endif

  main_window_push();
  // Register with Event Services
  tick_timer_service_subscribe(MINUTE_UNIT, tick_handler);
  if (!settings.HealthOff && step_data_is_available())  {
    health_service_events_subscribe(health_handler,NULL);
    APP_LOG(APP_LOG_LEVEL_DEBUG, "health is on, and steps data is subscribed");
  }
  connection_service_subscribe((ConnectionHandlers){
    .pebble_app_connection_handler = bluetooth_vibe_icon
  });
  // Bluetooth icon now, without a buzz. An outage that ended while another app was open is
  // forgotten (no buzz for it); if the phone is away now, the outage starts now.
  bool connected = connection_service_peek_pebble_app_connection();
  layer_set_hidden(s_canvas_bt_icon, !settings.ShowBTQTIcons || connected);
  if (connected) {
    persist_write_int(TETHER_DROP_KEY, 0);
  } else if (!persist_exists(TETHER_DROP_KEY) || persist_read_int(TETHER_DROP_KEY) == 0) {
    persist_write_int(TETHER_DROP_KEY, (int32_t)time(NULL));
  }
  quiet_time_icon();
  prv_update_accel_subscription();
  // Weather at launch only if asked for, or due (going in and out of menus doesn't fetch it again)
  s_launch_timer = app_timer_register(LAUNCH_REQUEST_MS, prv_launch_request, NULL);
}
static void deinit(){
  tick_timer_service_unsubscribe();
  app_message_deregister_callbacks(); //Destroy the callbacks for clean up
  connection_service_unsubscribe();
  health_service_events_unsubscribe();
  if (s_accel_subscribed) accel_tap_service_unsubscribe();
  // Every timer is cancelled before the window goes
  if (s_reconnect_timer) { app_timer_cancel(s_reconnect_timer); s_reconnect_timer = NULL; }
  if (s_launch_timer) { app_timer_cancel(s_launch_timer); s_launch_timer = NULL; }
  if (s_refresh_min_timer) { app_timer_cancel(s_refresh_min_timer); s_refresh_min_timer = NULL; }
  if (s_refresh_timeout_timer) { app_timer_cancel(s_refresh_timeout_timer); s_refresh_timeout_timer = NULL; }
  if (s_vibe_shake_timer) { app_timer_cancel(s_vibe_shake_timer); s_vibe_shake_timer = NULL; }
  window_destroy(s_window);
  fonts_unload_custom_font(FontIcon);
#ifndef BIG_SCREEN
  fonts_unload_custom_font(FontWeatherIcons);
#endif
  fonts_unload_custom_font(FontIcon2);
  ffont_destroy(time_font);
}
int main(){
  init();
  app_event_loop();
  deinit();
}
