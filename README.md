# Charging Slider Card

A dashboard card for Home Assistant with one slider for 2–3 linked `number` or `input_number` entities, designed to match the look of the built-in tile card.

**Use case:** wallbox and EV charging – set the minimum charge, an optional ideal target and the maximum charge in a single card.

![Dragging handles and locking one with the override](assets/recording_charging-slider.gif)

## Features

- **Two or three handles** (min / optional ideal / max) that always stay in order: dragging one handle pushes its neighbors along
- **State of charge** as a colored bar on the track, animated while charging – the higher the charging power, the faster
- **Remaining charging time** as secondary text
- **Override:** a `switch`, `input_boolean` or `binary_sensor` locks selected handles
- **Two layouts:** slider next to the title or below it with value labels
- **Custom colors and icons** for every handle
- **Visual editor** in English and German
- **Suggested in the card picker** when you select an entity that belongs to a min/max pair, such as `number.car_minimum_percentage` and `number.car_maximum_percentage`. Recognized words: `min` / `minimum`, `max` / `maximum`, and optionally `ideal` / `target` / `optimal`; the rest of the names and the unit must match
- Works with mouse, touch and keyboard

<!-- ha-marketplace:exclude-start -->

## Installation

### Marketplace (Home Assistant 2026.11 or newer)

[![Open this repository in the Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=bjoernhardegen&repository=charging-slider-card&category=plugin)

Or by hand:

1. Go to **Settings** > **Marketplace** and select **Add from link**
2. Enter `https://github.com/bjoernhardegen/charging-slider-card` and select **Add**; if asked for a type, choose **Dashboard**
3. Open the repository in the list and select **Install**
4. Reload your browser

Home Assistant asks you to connect a GitHub account when you add a repository this way.

### HACS (older Home Assistant versions)

The button above opens HACS as well. By hand: **HACS** > three-dot menu > **Custom repositories**, enter the URL above with the type **Dashboard**, then download the card and reload your browser.

### Manual

1. Download `charging-slider-card.js` from the [latest release](https://github.com/bjoernhardegen/charging-slider-card/releases/latest)
2. Copy it to `/config/www/` in your Home Assistant installation
3. Add `/local/charging-slider-card.js` as a dashboard resource of type **JavaScript module**
4. Reload your browser

Browsers cache this file for up to 31 days. After updating it by hand, change the resource URL as well, for example to `/local/charging-slider-card.js?v=1.3.0`.

<!-- ha-marketplace:exclude-end -->

## Layouts

### Inline (default)

The title takes one half of the card, the slider the other.

![Inline layout](assets/screenshot-inline.png)

### Bottom

The slider spans the full width below the title, with the value below each handle.

![Bottom layout](assets/screenshot-bottom.png)

## Behavior

- **Order:** handles keep a distance of at least one step. Dragging a handle past its neighbor pushes the neighbor along.
- **Steps:** values snap to the `min`, `max` and `step` of the respective entity.
- **Keyboard:** arrow keys move the focused handle by one step, with Shift by five.
- **Override:** while the override entity is on, the handles selected with `override_ignore` are dimmed and locked. They cannot be moved and stop the other handles. The lightning bolt toggles a `switch` or `input_boolean`; a `binary_sensor` is read-only.
- **Size:** in sections views, the inline layout is one grid row high and the bottom layout two. An inline card with a charging time adapts its height to the content.
- **Unavailable entities:** the affected handle is hidden and the card shows a hint. The other handles keep working.

![Active override with custom icons and colors](assets/screenshot-override.png)

## Configuration

All options are available in the visual editor. YAML works as well.

![Visual editor](assets/screenshot-editor.png)

### Minimal (YAML)

```yaml
type: custom:charging-slider-card
entities:
  min: number.charging_min
  max: number.charging_max
```

### Full example

```yaml
type: custom:charging-slider-card
title: Charge settings
icon: mdi:ev-station
icon_color: primary
layout: inline                # "inline" (default) | "bottom"
show_state: true              # show SoC value below title
hide_state_when_zero: true    # hide state text when value is 0
charging_time_color: primary  # text color for charging time
charging_power_max: 11000     # max power in watts for animation scaling (default: 11000)
entities:
  min:              number.charging_min
  ideal:            number.charging_ideal           # optional
  max:              number.charging_max
  soc:              sensor.car_battery              # optional, read-only
  charging_time:    sensor.charging_time_remaining  # optional, read-only
  charging_power:   sensor.charging_power           # optional, read-only
  override_entity:  switch.charging_override        # optional
override_ignore: ideal        # "ideal" (default) | "min" | "min_ideal"
handle_icons:
  min:   mdi:play
  ideal: mdi:pause
  max:   mdi:stop
colors:
  min:      blue
  ideal:    green
  max:      orange
  soc:      cyan
  override: orange
```

### Options

| Key | Type | Default | Description |
|---|---|---|---|
| `title` | string | — | Card title (optional) |
| `icon` | string | — | MDI icon, e.g. `mdi:ev-station` (optional) |
| `icon_color` | string | — | Icon color — any HA `ui-color` value (`primary`, `red`, `blue`, …) |
| `layout` | `inline` \| `bottom` | `inline` | Inline: slider next to title. Bottom: slider below title with value legend. |
| `show_state` | boolean | `false` | Show the SoC value as secondary text below the title |
| `hide_state_when_zero` | boolean | `false` | Hide the state text when the SoC value is 0 |
| `charging_time_color` | string | — | Text color for charging time — any HA `ui-color` value |
| `charging_power_max` | number | `11000` | Maximum charging power in watts — used to scale SoC bar animation speed |
| `entities.min` | string | **required** | Entity ID for minimum value (`number` or `input_number`) |
| `entities.ideal` | string | — | Entity ID for ideal/target value (optional) |
| `entities.max` | string | **required** | Entity ID for maximum value (`number` or `input_number`) |
| `entities.soc` | string | — | Entity ID for state of charge — displayed as read-only bar (`sensor`, `number`, `input_number`) |
| `entities.charging_time` | string | — | Entity ID for charging time remaining — displayed as secondary text (`sensor`, `input_text`) |
| `entities.charging_power` | string | — | Entity ID for current charging power — animates the SoC bar, speed scales with power (`sensor`, `number`, `input_number`) |
| `entities.override_entity` | string | — | Entity ID for override toggle (`switch`, `input_boolean`, `binary_sensor`) |
| `override_ignore` | `ideal` \| `min` \| `min_ideal` | `ideal` | Which handles to dim and lock when override entity is active |
| `handle_icons.min` | string | — | MDI icon inside the minimum handle, e.g. `mdi:play` |
| `handle_icons.ideal` | string | — | MDI icon inside the ideal handle, e.g. `mdi:pause` |
| `handle_icons.max` | string | — | MDI icon inside the maximum handle, e.g. `mdi:stop` |
| `colors.min` | string | — | Handle and legend color for min |
| `colors.ideal` | string | — | Handle and legend color for ideal |
| `colors.max` | string | — | Handle and legend color for max |
| `colors.soc` | string | — | Color of the SoC bar |
| `colors.override` | string | — | Color of the override icon button when active |

Colors can be any CSS color such as `#ff8800`, or one of Home Assistant's theme colors: `primary`, `accent`, `red`, `pink`, `purple`, `deep-purple`, `indigo`, `blue`, `light-blue`, `cyan`, `teal`, `green`, `light-green`, `lime`, `yellow`, `amber`, `orange`, `deep-orange`, `brown`, `light-grey`, `grey`, `dark-grey`, `blue-grey`, `black`, `white`.

<!-- ha-marketplace:exclude-start -->

## Development

```bash
npm install
npm run build       # build dist/charging-slider-card.js
npm run watch       # rebuild on changes
npm run typecheck
```

| File | Content |
|---|---|
| `src/charging-slider-card.ts` | The card |
| `src/editor.ts` | Visual editor |
| `src/ordering.ts` | Handle ordering and step grid (pure functions) |
| `src/suggestions.ts` | Entity selection for the card picker (pure functions) |
| `src/styles.ts` | CSS, based on Home Assistant's CSS variables |
| `src/types.ts` | TypeScript interfaces |

### Demo and tests

The demo and the Playwright tests run the built card inside a real, disposable Home Assistant container without a login. They need a running Docker and Node.js 22.18 or newer.

```bash
npx playwright install chromium       # once
npm test                              # build, start Home Assistant, run all tests, clean up
npm test -- ordering                  # only the ordering and step logic
HA_VERSION=2026.12.3 npm test         # test against a specific Home Assistant version
npm run ha -- dev                     # demo dashboard, rebuilds the card on changes
npm run ha -- demo                    # demo dashboard with the current build
npm run ha -- up                      # keep an instance running for faster test runs
npm run ha -- down                    # remove the instance again
npm run screenshots                   # regenerate the images in assets/ (needs ffmpeg)
```

In [T3 Code](https://t3.codes), the same commands can be imported from `t3.json`.

### Releasing a new version

Everything is part of the pull request: add a version to [CHANGELOG.md](CHANGELOG.md), for example `## [1.4.0] - 2027-01-31`. Once it is merged and the tests on `main` pass, GitHub Actions publishes the release `v1.4.0` with the built card and this section as release notes. Merging without a new version publishes nothing.

Home Assistant shows these notes before an update. The demo has a preview of that dialog under **Next release**, and the tests check it.

<!-- ha-marketplace:exclude-end -->

## License

[MIT](LICENSE)
