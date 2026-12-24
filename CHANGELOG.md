# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.3.0] - 2026-12-24

Reworked and tested for Home Assistant 2026.12. Existing configurations keep working.

### Added
- Hint when a handle entity is missing or unavailable.
- Card picker: preview with real entities, and suggestions for entities that belong to a min/max pair.
- Grid sizes for sections views: one row for the inline layout, two for the bottom layout.
- Colors accept hex values and CSS color names in addition to theme colors.
- Accessible name and state for the override button, spoken values for the handles.
- MIT license.

### Changed
- Values snap to the entity's grid starting at its minimum (previously at 0). The maximum always stays reachable.
- Arrow keys move by the step of the respective entity.
- Values, state of charge and charging time use the language and number format of the user, including units.
- The bottom layout is slightly more compact to fit the dashboard grid.
- Locked handles act as a wall while dragging and can no longer be passed.

### Fixed
- An unavailable entity caused `NaN` values and invalid service calls for all handles.
- Locked handles could be moved with the keyboard.
- The card stayed empty if an entity only appeared after loading.
- Changes from Home Assistant during a drag were lost or overwritten.
- The editor wrote default values without being asked, which changed the color of the charging time.
- The right mouse button started a drag.
- The tooltip of the override button was always German.
- The editor did not show the descriptions of the layouts.
- If Home Assistant rejects a value, the card returns to the actual value.

## [1.2.0] - 2026-04-24

### Added
- Icons inside the handles (`handle_icons`).
- Animated state-of-charge bar depending on the charging power (`entities.charging_power`, `charging_power_max`).

### Changed
- Configuration editor with collapsible sections.

## [1.1.0] - 2026-04-06

### Added
- **Override entity** (`entities.override_entity`): optional `switch`, `input_boolean` or `binary_sensor` that disables and dims certain handles. A lightning bolt icon in the card header toggles the entity.
- New configuration keys: `override_ignore` (`'ideal'` | `'min'` | `'min_ideal'`, default: `'ideal'`) and `colors.override` for the icon color.
- Visual editor UI for all new override fields (entity picker, selection of ignored handles, color picker).

## [1.0.1] - 2026-03-29

### Added
- Charging time entity (`entities.charging_time`) and text color (`charging_time_color`).

## [1.0.0] - 2026-03-28

### Added
- Initial release with min/ideal/max handles, state-of-charge display, inline and bottom layout.

[Unreleased]: https://github.com/bjoernhardegen/charging-slider-card/compare/v1.3.0...HEAD
[1.3.0]: https://github.com/bjoernhardegen/charging-slider-card/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/bjoernhardegen/charging-slider-card/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/bjoernhardegen/charging-slider-card/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/bjoernhardegen/charging-slider-card/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/bjoernhardegen/charging-slider-card/releases/tag/v1.0.0
