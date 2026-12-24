import { LitElement, html, PropertyValues } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { cardStyles } from './styles.js';
import { gridDecimals, moveHandle } from './ordering.js';
import { findRelatedEntities, pickStubEntities } from './suggestions.js';
import type { ChargingSliderCardConfig, EntityState, GridOptions, Hass, HandleDef, HandleKey } from './types.js';
import './editor.js';

// Register card with HA's card picker
declare global {
  interface Window {
    customCards?: Array<Record<string, unknown>>;
  }
}
window.customCards ??= [];
window.customCards.push({
  type: 'charging-slider-card',
  name: 'Charging Slider Card',
  description: 'Multi-handle slider for min / ideal / max number entities',
  preview: true,
  documentationURL: 'https://github.com/bjoernhardegen/charging-slider-card',
  // Suggests the card in the picker for entities that come as a min/max pair
  getEntitySuggestion: (hass: Hass, entityId: string) => {
    const entities = findRelatedEntities(hass, entityId);
    if (!entities) return null;
    // HA 2026.12 assumes that `entities` is a list and crashes in buildPreview()
    // (hui-suggestion-card.ts). With a length it leaves the object alone. The
    // property is not enumerable, so it never ends up in the saved config.
    Object.defineProperty(entities, 'length', { value: 0 });
    return { config: { type: 'custom:charging-slider-card', layout: 'bottom', entities } };
  },
});

/** Theme color names become HA's CSS variables, anything else (#hex, rgb()) is used as is. */
function uiColorToCss(color: string | undefined): string | null {
  if (!color || ['state-color', 'state', 'none'].includes(color)) return null;
  return /^[a-z]+(-[a-z]+)*$/.test(color) ? `var(--${color}-color, ${color})` : color;
}

@customElement('charging-slider-card')
export class ChargingSliderCard extends LitElement {
  static styles = cardStyles;

  // ─── Private state ────────────────────────────────────────────────────────

  /** HA hass object — NOT reactive, managed manually to avoid drag conflicts */
  private _hass?: Hass;

  @state() private _config?: ChargingSliderCardConfig;

  /** Handle definitions derived from entity attributes */
  private _handles: HandleDef[] = [];
  /** Current values in entity units, parallel to _handles */
  private _values: number[] = [];

  private _globalMin = 0;
  private _globalMax = 100;
  private _globalStep = 1;

  private _socValue: number | null = null;
  private _chargingPower: number | null = null;

  @state() private _overrideActive = false;
  /** Hint about missing or unavailable handle entities */
  @state() private _notice = '';

  private _isDragging = false;
  private _hasBuiltHandles = false;


  // ─── HA Card Interface ────────────────────────────────────────────────────

  set hass(hass: Hass) {
    const old = this._hass;
    this._hass = hass;

    if (!this._config) return;

    if (!this._hasBuiltHandles) {
      // Trigger updated() which will build the slider once the DOM is ready
      this.requestUpdate();
      return;
    }

    // The real formatters arrive only after the first render or when the language changes
    const localeChanged =
      old?.formatEntityState !== hass.formatEntityState || old?.localize !== hass.localize;
    if (localeChanged) this.requestUpdate();

    if (this._isDragging) return; // caught up in _commit()

    // Watch configured IDs, not _handles: missing entities may show up later
    const entityIds = Object.values(this._config.entities).filter((id): id is string => !!id);
    if (localeChanged || entityIds.some((id) => old?.states[id] !== hass.states[id])) this._refresh();
  }

  get hass(): Hass | undefined {
    return this._hass;
  }

  setConfig(config: ChargingSliderCardConfig): void {
    if (!config.entities?.min) {
      throw new Error('charging-slider-card: entities.min is required');
    }
    if (!config.entities?.max) {
      throw new Error('charging-slider-card: entities.max is required');
    }
    if (config.layout && !['inline', 'bottom'].includes(config.layout)) {
      throw new Error('charging-slider-card: layout must be "inline" or "bottom"');
    }
    this._hasBuiltHandles = false;
    this._config = { layout: 'inline', ...config };
  }

  /** Height in units of 50 px, for masonry views. */
  getCardSize(): number {
    if (this._config?.layout === 'bottom') return 3;
    return this._config?.entities.charging_time ? 2 : 1;
  }

  /** Size in sections views: rows of 56 px with 8 px gap. */
  getGridOptions(): GridOptions {
    const base = { columns: 12, min_columns: 6 };
    if (this._config?.layout === 'bottom') return { ...base, rows: 2, min_rows: 2 };
    // The extra line needs more than one row but would look lost in two
    if (this._config?.entities.charging_time) return { ...base, rows: 'auto', min_rows: 2 };
    return { ...base, rows: 1, min_rows: 1 };
  }

  static getConfigElement(): HTMLElement {
    return document.createElement('charging-slider-card-editor');
  }

  static getStubConfig(
    hass: Hass,
    entities: string[],
    entitiesFallback: string[]
  ): Partial<ChargingSliderCardConfig> {
    return {
      // Without suitable entities setConfig() throws, and HA shows the description instead
      entities: pickStubEntities(hass, [...entities, ...entitiesFallback]) ?? { min: '', max: '' },
      layout: 'bottom',
    };
  }

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  protected updated(changed: PropertyValues): void {
    if (!this._hass || !this._config) return;

    // Rebuild when config changes or on first arrival of hass
    if (!this._hasBuiltHandles || changed.has('_config')) {
      this._syncFromHass();
      this._buildHandles();
      this._updateDOM();
      this._hasBuiltHandles = true;
    } else if (changed.has('_notice')) {
      // The notice takes the place of elements that _updateDOM() fills
      this._updateDOM();
    }
  }

  // ─── Render (card shell only — slider is built imperatively) ──────────────

  protected render() {
    if (!this._config) return html``;
    const { layout = 'inline', title, icon, icon_color, show_state, entities, colors } = this._config;
    const iconColorCss = uiColorToCss(icon_color);
    const hasChargingTime = !!entities?.charging_time;
    const isBottom = layout === 'bottom';
    const overrideEntityId = entities?.override_entity;
    const overrideDomain = overrideEntityId?.split('.')[0];
    const canToggle = overrideDomain === 'switch' || overrideDomain === 'input_boolean';
    const overrideColorCss = uiColorToCss(colors?.override);
    const overrideState = overrideEntityId ? this._hass?.states[overrideEntityId] : undefined;
    const overrideName = overrideState?.attributes.friendly_name ?? overrideEntityId;
    const notice = this._notice
      ? html`<div class="csc-notice" title=${this._notice}>${this._notice}</div>`
      : '';
    // Inline cards with a charging time have a full-width line, otherwise the space next to the title is used
    const hasBottomLine = hasChargingTime && !isBottom;
    const headerNotice = hasBottomLine ? '' : notice;
    const showHeader = !!(title || icon || overrideEntityId || headerNotice);

    return html`
      <ha-card class="layout-${layout}${hasBottomLine ? ' has-bottom-line' : ''}">
        <div class="card-content">
          ${showHeader
            ? html`
                <div class="csc-header-row">
                  ${icon ? html`<ha-icon class="csc-icon" .icon=${icon} style=${iconColorCss ? `color:${iconColorCss}` : ''}></ha-icon>` : ''}
                  <div class="csc-info">
                    ${title ? html`<div class="csc-title">${title}</div>` : ''}
                    ${headerNotice || (show_state || (hasChargingTime && isBottom) ? html`
                      <div class="csc-secondary-info">
                        ${show_state ? html`<div class="csc-state"></div>` : ''}
                        ${hasChargingTime && isBottom ? html`<div class="csc-charging-time"></div>` : ''}
                      </div>
                    ` : '')}
                  </div>
                  ${overrideEntityId ? html`
                    <button
                      class="csc-override-toggle${this._overrideActive ? ' is-active' : ''}"
                      style=${this._overrideActive && overrideColorCss ? `--csc-override-color:${overrideColorCss}` : ''}
                      ?disabled=${!canToggle}
                      @click=${this._toggleOverride}
                      title=${overrideState ? `${overrideName}: ${this._formatState(overrideState)}` : overrideName}
                      aria-label=${overrideName}
                      aria-pressed=${this._overrideActive}
                    ><ha-icon .icon=${this._overrideActive ? 'mdi:lightning-bolt' : 'mdi:lightning-bolt-outline'}></ha-icon></button>
                  ` : ''}
                </div>
              `
            : ''}
          <div class="csc-slider-wrap">
            <div class="csc-track-container">
              <div class="csc-track">
                <div class="csc-fill"></div>
              </div>
            </div>
            <div class="csc-legend"></div>
          </div>
          ${hasBottomLine ? notice || html`<div class="csc-charging-time"></div>` : ''}
        </div>
      </ha-card>
    `;
  }

  // ─── Sync values from HA entity state ────────────────────────────────────

  private _refresh(): void {
    const before = JSON.stringify(this._handles);
    this._syncFromHass();
    if (JSON.stringify(this._handles) !== before) this._buildHandles();
    this._updateDOM();
  }

  private _syncFromHass(): void {
    if (!this._hass || !this._config) return;
    const { entities } = this._config;

    let handles: HandleDef[] = [];
    const notices: string[] = [];
    const addNotice = (key: string, entity: string): void => {
      notices.push(this._hass!.localize(`ui.panel.lovelace.warning.${key}`, { entity }) || entity);
    };

    const addHandle = (key: HandleKey, entityId: string): boolean => {
      const st = this._hass!.states[entityId];
      if (!st) {
        addNotice('entity_not_found', entityId);
        return false;
      }
      handles.push({
        key,
        entityId,
        entityMin: st.attributes.min ?? 0,
        entityMax: st.attributes.max ?? 100,
        step: st.attributes.step || 1,
        label: st.attributes.friendly_name ?? entityId,
        unit: st.attributes.unit_of_measurement ?? '',
      });
      return true;
    };

    const hasMin = addHandle('min', entities.min);
    if (entities.ideal) addHandle('ideal', entities.ideal);
    const hasMax = addHandle('max', entities.max);
    if (!hasMin || !hasMax) handles = [];

    this._handles = handles;
    // NaN while an entity is unavailable or unknown
    this._values = handles.map((h) => parseFloat(this._hass!.states[h.entityId].state));
    handles.forEach((h, i) => {
      if (isNaN(this._values[i])) addNotice('entity_unavailable', h.label);
    });
    this._notice = notices.join(' · ');

    if (handles.length > 0) {
      this._globalMin = Math.min(...handles.map((h) => h.entityMin));
      this._globalMax = Math.max(...handles.map((h) => h.entityMax));
      this._globalStep = Math.min(...handles.map((h) => h.step));
    }

    const socId = entities.soc;
    if (socId) {
      const st = this._hass!.states[socId];
      this._socValue = st ? parseFloat(st.state) : null;
    } else {
      this._socValue = null;
    }

    const cpId = entities.charging_power;
    if (cpId) {
      const st = this._hass!.states[cpId];
      this._chargingPower = st ? parseFloat(st.state) : null;
    } else {
      this._chargingPower = null;
    }

    const overrideId = entities.override_entity;
    if (overrideId) {
      const st = this._hass!.states[overrideId];
      this._overrideActive = st ? st.state === 'on' : false;
    } else {
      this._overrideActive = false;
    }
  }

  // ─── Imperative DOM: build handle elements ────────────────────────────────

  private _buildHandles(): void {
    const container = this.shadowRoot?.querySelector('.csc-track-container');
    if (!container) return;

    // Remove existing handles (keep .csc-track)
    container.querySelectorAll('.csc-handle').forEach((el) => el.remove());

    // SoC element inside the track
    const track = container.querySelector('.csc-track');
    if (track) {
      let socEl = track.querySelector<HTMLElement>('.csc-soc');
      if (!socEl) {
        socEl = document.createElement('div');
        socEl.className = 'csc-soc';
        track.insertBefore(socEl, track.firstChild);
      }
      const socColor = uiColorToCss(this._config?.colors?.soc);
      if (socColor) socEl.style.setProperty('--csc-soc-color', socColor);
      else socEl.style.removeProperty('--csc-soc-color');
    }

    this._handles.forEach((h, i) => {
      const el = document.createElement('div');
      el.className = 'csc-handle';
      el.dataset.handle = h.key;
      el.setAttribute('role', 'slider');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', h.label);
      el.setAttribute('aria-valuemin', String(h.entityMin));
      el.setAttribute('aria-valuemax', String(h.entityMax));
      el.innerHTML =
        '<div class="csc-handle-inner"></div><div class="csc-tooltip"></div>';

      // Inject optional MDI icon
      const iconName = this._config?.handle_icons?.[h.key];
      if (iconName) {
        const inner = el.querySelector('.csc-handle-inner')!;
        const icon = document.createElement('ha-icon') as HTMLElement & { icon: string };
        icon.setAttribute('icon', iconName);
        inner.appendChild(icon);
      }

      // Apply custom color if configured
      const colorCss = uiColorToCss(this._config?.colors?.[h.key]);
      if (colorCss) {
        el.style.setProperty('--csc-handle-color', colorCss);
      }

      el.addEventListener('pointerdown', (e) =>
        this._onPointerDown(e as PointerEvent, i)
      );
      el.addEventListener('keydown', (e) =>
        this._onKeyDown(e as KeyboardEvent, i)
      );

      container.appendChild(el);
    });

    // Build legend items
    const legend = this.shadowRoot?.querySelector('.csc-legend');
    if (legend) {
      legend.innerHTML = '';
      this._handles.forEach((h) => {
        const item = document.createElement('div');
        item.className = 'csc-legend-item';
        item.dataset.handle = h.key;
        item.textContent = h.label;
        const colorCss = uiColorToCss(this._config?.colors?.[h.key]);
        if (colorCss) item.style.color = colorCss;
        legend.appendChild(item);
      });
    }
  }

  // ─── Imperative DOM: update positions and labels ──────────────────────────

  private _updateDOM(): void {
    if (!this.shadowRoot) return;

    const handles =
      this.shadowRoot.querySelectorAll<HTMLElement>('.csc-handle');
    const fill = this.shadowRoot.querySelector<HTMLElement>('.csc-fill');
    const socEl = this.shadowRoot.querySelector<HTMLElement>('.csc-soc');
    const stateEl = this.shadowRoot.querySelector<HTMLElement>('.csc-state');
    const chargingTimeEl = this.shadowRoot.querySelector<HTMLElement>('.csc-charging-time');

    if (socEl) {
      if (this._socValue !== null && !isNaN(this._socValue)) {
        const pct = Math.max(0, Math.min(100, this._valueToPct(this._socValue)));
        socEl.style.width = `${pct}%`;
        socEl.style.display = '';
      } else {
        socEl.style.display = 'none';
      }

      const power = this._chargingPower;
      if (power !== null && !isNaN(power) && power > 0) {
        const maxPower = this._config?.charging_power_max ?? 11000;
        const ratio = Math.min(power / maxPower, 1);
        const duration = 5.0 - ratio * 3.8;
        socEl.style.setProperty('--csc-charging-speed', `${duration.toFixed(2)}s`);
        socEl.classList.add('is-charging');
      } else {
        socEl.classList.remove('is-charging');
        socEl.style.removeProperty('--csc-charging-speed');
      }
    }

    if (stateEl) {
      const hideWhenZero = this._config?.hide_state_when_zero;
      if (this._socValue !== null && !isNaN(this._socValue) && !(hideWhenZero && this._socValue === 0)) {
        const soc = this._hass?.states[this._config!.entities.soc!];
        stateEl.textContent = soc ? this._formatState(soc) : '';
      } else {
        stateEl.textContent = '';
      }
    }

    if (chargingTimeEl) {
      const ctId = this._config?.entities?.charging_time;
      const st = ctId ? this._hass?.states[ctId] : undefined;
      const hasTime = st?.state && st.state !== 'unavailable' && st.state !== 'unknown';
      chargingTimeEl.textContent = hasTime ? this._formatState(st) : '';
      const ctColorCss = uiColorToCss(this._config?.charging_time_color);
      chargingTimeEl.style.color = ctColorCss ?? 'var(--primary-text-color)';
    }

    const ignoredKeys = this._overrideIgnoredKeys();
    this._values.forEach((val, i) => {
      const el = handles[i];
      if (!el) return;
      const isLocked = ignoredKeys.has(this._handles[i].key);
      el.classList.toggle('is-overridden', isLocked);
      el.setAttribute('aria-disabled', String(isLocked));
      el.setAttribute('tabindex', isLocked ? '-1' : '0');
      el.hidden = isNaN(val);
      if (el.hidden) return;
      el.style.left = `${this._valueToPct(val)}%`;
      el.setAttribute('aria-valuenow', String(val));

      const text = this._formatValue(val, this._handles[i]);
      el.setAttribute('aria-valuetext', text);
      const tooltip = el.querySelector<HTMLElement>('.csc-tooltip');
      if (tooltip) tooltip.textContent = text;
    });

    // Fill spans from first (min) to last (max) handle
    // If SoC is set, fill only starts where SoC ends to avoid color mixing
    if (fill) {
      const minPct = this._valueToPct(this._values[0]);
      const maxPct = this._valueToPct(this._values[this._values.length - 1]);
      fill.hidden = this._values.length < 2 || isNaN(minPct) || isNaN(maxPct);
      if (!fill.hidden) {
        const socPct = this._socValue !== null && !isNaN(this._socValue)
          ? Math.max(0, Math.min(100, this._valueToPct(this._socValue)))
          : null;
        const fillStart = socPct !== null ? Math.min(Math.max(minPct, socPct), maxPct) : minPct;
        fill.style.left = `${fillStart}%`;
        fill.style.width = `${maxPct - fillStart}%`;
      }
    }

    // Update legend positions
    const legend = this.shadowRoot.querySelector('.csc-legend');
    if (legend) {
      const items = legend.querySelectorAll<HTMLElement>('.csc-legend-item');
      items.forEach((item, i) => {
        const isUnknown = isNaN(this._values[i]);
        item.textContent = isUnknown ? '' : this._formatValue(this._values[i], this._handles[i]);
        if (!isUnknown) item.style.left = `${this._valueToPct(this._values[i])}%`;
        item.classList.toggle('is-overridden', ignoredKeys.has(this._handles[i].key));
      });
    }
  }

  // ─── Drag logic ───────────────────────────────────────────────────────────

  private _onPointerDown(e: PointerEvent, idx: number): void {
    if (e.button !== 0 || this._isDragging || this._isLocked(idx)) return;
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    const pointerId = e.pointerId;

    const startValues = this._values;
    this._isDragging = true;
    handle.classList.add('is-dragging');

    const onMove = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== pointerId) return;
      this._move(idx, this._pointerToValue(moveEvent));
      this._updateDOM();
    };

    const onEnd = (endEvent: PointerEvent): void => {
      if (endEvent.pointerId !== pointerId) return;
      handle.classList.remove('is-dragging');
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onEnd);
      document.removeEventListener('pointercancel', onEnd);
      this._isDragging = false;
      this._commit(idx, startValues);
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onEnd);
    document.addEventListener('pointercancel', onEnd);
  }

  private _pointerToValue(e: PointerEvent): number {
    const container = this.shadowRoot?.querySelector<HTMLElement>(
      '.csc-track-container'
    );
    if (!container) return this._globalMin;

    const rect = container.getBoundingClientRect();
    const raw = (e.clientX - rect.left) / rect.width;
    const clamped = Math.max(0, Math.min(1, raw));
    return this._globalMin + clamped * (this._globalMax - this._globalMin);
  }

  // ─── Keyboard support ─────────────────────────────────────────────────────

  private _onKeyDown(e: KeyboardEvent, idx: number): void {
    if (this._isDragging || this._isLocked(idx)) return;
    const step = this._handles[idx].step * (e.shiftKey ? 5 : 1);
    let delta = 0;

    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -step;
    else return;

    e.preventDefault();
    const startValues = this._values;
    this._move(idx, this._values[idx] + delta);
    this._commit(idx, startValues);
  }

  // ─── Moving handles ───────────────────────────────────────────────────────

  /** Handles that are locked by the override or have no known value. */
  private _isLocked(idx: number): boolean {
    return this._overrideIgnoredKeys().has(this._handles[idx].key) || isNaN(this._values[idx]);
  }

  private _move(idx: number, target: number): void {
    const locked = this._handles.map((_, i) => this._isLocked(i));
    this._values = moveHandle(this._handles, this._values, locked, idx, target, this._globalStep);
  }

  // ─── Override toggle ──────────────────────────────────────────────────────

  private _toggleOverride(): void {
    const entityId = this._config?.entities?.override_entity;
    if (!entityId) return;
    const domain = entityId.split('.')[0];
    if (domain !== 'switch' && domain !== 'input_boolean') return;
    this._hass?.callService(domain, 'toggle', { entity_id: entityId });
  }

  private _overrideIgnoredKeys(): Set<HandleKey> {
    if (!this._overrideActive) return new Set();
    const setting = this._config?.override_ignore ?? 'ideal';
    if (setting === 'ideal') return new Set<HandleKey>(['ideal']);
    if (setting === 'min') return new Set<HandleKey>(['min']);
    if (setting === 'min_ideal') return new Set<HandleKey>(['min', 'ideal']);
    return new Set();
  }

  // ─── HA Service call ──────────────────────────────────────────────────────

  /** Ends an interaction: catches up with HA, then writes what the user changed. */
  private _commit(idx: number, startValues: number[]): void {
    const movedId = this._handles[idx].entityId;
    const changed = new Map<string, number>();
    this._handles.forEach((h, i) => {
      if (this._values[i] !== startValues[i]) changed.set(h.entityId, this._values[i]);
    });

    // HA updates were skipped while dragging
    this._refresh();
    if (changed.size === 0) return;

    const haValues = this._values;
    this._values = haValues.map((value, i) =>
      this._isLocked(i) ? value : (changed.get(this._handles[i].entityId) ?? value)
    );
    // Another handle may have changed in HA meanwhile: restore the ordering
    const movedIdx = this._handles.findIndex((h) => h.entityId === movedId);
    if (movedIdx >= 0 && !this._isLocked(movedIdx)) this._move(movedIdx, this._values[movedIdx]);
    this._updateDOM();

    this._handles.forEach((h, i) => {
      if (this._isLocked(i) || Math.abs(this._values[i] - haValues[i]) < 0.001) return;
      this._setValue(h.entityId, this._values[i]);
    });
  }

  private async _setValue(entityId: string, value: number): Promise<void> {
    // Use the entity's own domain (works for both "number" and "input_number")
    const domain = entityId.split('.')[0];
    try {
      await this._hass?.callService(domain, 'set_value', { entity_id: entityId, value });
    } catch {
      // HA already shows the error; go back to the actual value
      if (!this._isDragging) this._refresh();
    }
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private _valueToPct(value: number): number {
    const range = this._globalMax - this._globalMin;
    if (range === 0) return 0;
    return ((value - this._globalMin) / range) * 100;
  }

  private _formatValue(value: number, handle: HandleDef): string {
    const entity = this._hass?.states[handle.entityId];
    return entity ? this._formatState(entity, value.toFixed(gridDecimals(handle))) : '';
  }

  /** Text of a state in the user's language and number format, with unit. */
  private _formatState(entity: EntityState, state = entity.state): string {
    const unit = entity.attributes.unit_of_measurement;
    return this._hass?.formatEntityState?.(entity, state) ?? (unit ? `${state} ${unit}` : state);
  }
}
